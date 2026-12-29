import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, type SignerFixture,
} from "../../sign-off/sign-off.fixtures.js";
import { cleanupActivity, dataOf, getJson, tokenFor } from "../../sign-off/sign-off.route-helpers.js";

// The view of the Discontinue sign-off stays after the take-down (purchase-estimate BR12, BR14): a finished legacy unit shows it.
// The sign, revoke, and approver routes were removed; `legacy-endpoints-removed.routes.test.ts` proves their 404.
spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const BASE = "/api/app/forecast/discontinue/sign-off";
const READ = ["forecast:rm:read"];
const FINALIZE = ["forecast:rm:finalize"];
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;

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

// S9b: the unit holds item Work Orders (`item_id` set, `rm_id` NULL).
async function seedUnit() {
  const item = await createItemRm("D1", "FFO");
  return createWorkOrder(item.id, 40, { source: "DISCONTINUE" });
}
const fingerprint = async () => (await loadUnitContent(prisma, { scope: "DISCONTINUE", ...PERIOD })).fingerprint;

describe("GET /forecast/discontinue/sign-off", () => {
  test("401 without a token", async () => {
    expect((await getJson(`${BASE}?${QUERY}`)).status).toBe(401);
  });

  test("403 without the read key, and no presigned URL leaves the server (AB4)", async () => {
    await seedUnit();

    const res = await getJson(`${BASE}?${QUERY}`, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain("cdn.test");
  });

  test("200: the view parses with the shared schema and lists the approvers of the Discontinue WOs", async () => {
    const wo = await seedUnit();
    const approver = await createSigner("ApproverC", { signature: true });
    await approve(wo.id, approver);

    const res = await getJson(`${BASE}?${QUERY}`, await tokenFor(planner, READ));

    expect(res.status).toBe(200);
    const view = ResponseSignOffSchema.parse(await dataOf(res));
    expect(view.status).toBe("UNSIGNED");
    expect(view.approvers.map((a) => a.email)).toEqual([approver.email]);
    expect(view.fingerprint).toBe(await fingerprint());
  });

  test("422 for a month outside 1-12", async () => {
    expect((await getJson(`${BASE}?month=0&year=2037`, await tokenFor(planner, READ))).status).toBe(422);
  });
});
