import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { PERIOD, cleanupSignOff, createItemRm, createSigner, createWorkOrder, type SignerFixture } from "../../sign-off/sign-off.fixtures.js";
import { cleanupActivity, dataOf, getJson, tokenFor } from "../../sign-off/sign-off.route-helpers.js";

// The view of the RM sign-off stays after the take-down (purchase-estimate BR12, BR14): a finished legacy unit shows it.
// The sign, revoke, and approver routes were removed; `legacy-endpoints-removed.routes.test.ts` proves their 404.
spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const BASE = "/api/app/forecast/rm/sign-off";
const READ = ["forecast:rm:read"];
const FINALIZE = ["forecast:rm:finalize"];
const QUERY = `group=FFO&month=${PERIOD.month}&year=${PERIOD.year}`;

let planner: SignerFixture;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
}
beforeEach(async () => {
  await cleanup();
  planner = await createSigner("PlannerA", { signature: true });
});
afterAll(cleanup);

async function seedUnit() {
  const rm = await createItemRm("R1", "FFO");
  return createWorkOrder(rm.id, 100);
}
const fingerprint = async () => (await loadUnitContent(prisma, { scope: "RM_GROUP", group: "FFO", ...PERIOD })).fingerprint;

describe("GET /forecast/rm/sign-off", () => {
  test("401 without a token", async () => {
    expect((await getJson(`${BASE}?${QUERY}`)).status).toBe(401);
  });

  test("403 without the read key, and no presigned URL leaves the server (AB4)", async () => {
    await seedUnit();
    const res = await getJson(`${BASE}?${QUERY}`, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain("cdn.test");
  });

  test("200 for the read key: UNSIGNED view with the fingerprint, parsed with the shared schema", async () => {
    await seedUnit();

    const res = await getJson(`${BASE}?${QUERY}`, await tokenFor(planner, READ));

    expect(res.status).toBe(200);
    const view = ResponseSignOffSchema.parse(await dataOf(res));
    expect(view).toMatchObject({ status: "UNSIGNED", approvers: [] });
    expect(view.fingerprint).toBe(await fingerprint());
  });

  test("422 for an unknown group or a month outside 1-12", async () => {
    const token = await tokenFor(planner, READ);

    expect((await getJson(`${BASE}?group=NOPE&month=7&year=2037`, token)).status).toBe(422);
    expect((await getJson(`${BASE}?group=FFO&month=13&year=2037`, token)).status).toBe(422);
    expect((await getJson(`${BASE}?group=FFO&year=2037`, token)).status).toBe(422);
  });
});
