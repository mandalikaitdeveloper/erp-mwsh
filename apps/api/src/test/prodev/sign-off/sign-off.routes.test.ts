import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { approve, cleanupSignOff, createSigner, type SignerFixture } from "../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupActivity, dataOf, getJson, tokenFor } from "../../forecast/sign-off/sign-off.route-helpers.js";
import { ACTOR, PRDV, cleanupProdev, createRmItem } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection } from "../prodev.seed.js";
import { createLegacyFg } from "../../fixtures/legacy-rows.js";

// The view of the Prodev sign-off stays after the take-down (purchase-estimate BR12, BR14): a finished legacy unit shows it.
// The sign, revoke, and approver routes were removed; `forecast/sign-off/legacy-endpoints-removed.routes.test.ts` proves their 404.
spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const READ = ["prodev:read"];
const MANAGE = ["prodev:manage"];
const PERIOD = { month: LAUNCH.month, year: LAUNCH.year };
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;

let manager: SignerFixture;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
  await cleanupProdev();
}
beforeEach(async () => {
  await cleanup();
  manager = await createSigner("ManagerA", { signature: true });
});
afterAll(cleanup);

const base = (id: string) => `/api/app/prodev/projections/${id}/sign-off`;
const fingerprint = async (projectionId: string) =>
  (await loadUnitContent(prisma, { scope: "PRODEV", projectionId, ...PERIOD })).fingerprint;

async function seedUnit(suffix = "sg1") {
  const component = await createRmItem(suffix);
  const { projection } = await seedProjection(suffix.toUpperCase(), [{ key: suffix.toUpperCase(), bom: [{ component, quantity: 1 }] }]);
  const wo = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
  return { projection, wo };
}

describe("GET /prodev/projections/:id/sign-off", () => {
  test("401 without a token", async () => {
    const { projection } = await seedUnit();
    expect((await getJson(`${base(projection.id)}?${QUERY}`)).status).toBe(401);
  });

  test("403 without prodev:read, and no presigned URL leaves the server (AB4)", async () => {
    const { projection } = await seedUnit();

    const res = await getJson(`${base(projection.id)}?${QUERY}`, await tokenFor(manager, MANAGE));

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain("cdn.test");
  });

  test("200: the view parses with the shared schema and shows the approvers of the Prodev WOs", async () => {
    const { projection, wo } = await seedUnit();
    const approver = await createSigner("ApproverC", { signature: true });
    await approve(wo.id, approver);

    const res = await getJson(`${base(projection.id)}?${QUERY}`, await tokenFor(manager, READ));

    expect(res.status).toBe(200);
    const view = ResponseSignOffSchema.parse(await dataOf(res));
    expect(view.status).toBe("UNSIGNED");
    expect(view.approvers.map((a) => a.email)).toEqual([approver.email]);
    expect(view.fingerprint).toBe(await fingerprint(projection.id));
  });

  test("404 for an unknown Projection, 422 for a bad id or month", async () => {
    const token = await tokenFor(manager, READ);

    expect((await getJson(`${base(UNKNOWN_ID)}?${QUERY}`, token)).status).toBe(404);
    expect((await getJson(`${base("not-a-guid")}?${QUERY}`, token)).status).toBe(422);
    expect((await getJson(`${base(UNKNOWN_ID)}?month=13&year=2031`, token)).status).toBe(422);
  });
});

// AC28, BR1: an old Projection (members with `fg_id` only) is unknown to the Prodev sign-off view: 404.
describe("AC28: an old Projection", () => {
  test("returns 404 on the view", async () => {
    const group = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old So`, name_key: `${PRDV} OLD SO`, created_by: ACTOR } });
    const reference = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old So Ref`, name_key: `${PRDV} OLD SO REF`, created_by: ACTOR } });
    const fg = await createLegacyFg("OLDSO", { status: "NEW_LAUNCHING" });
    const old = await prisma.prodevProjection.create({
      data: {
        forecast_group_id: group.id, reference_group_id: reference.id, launch_month: LAUNCH.month, launch_year: LAUNCH.year, horizon: 3, created_by: ACTOR,
        members: { create: { fg_id: fg.id, reference_fg_id: fg.id } },
      },
    });

    expect((await getJson(`${base(old.id)}?${QUERY}`, await tokenFor(manager, READ))).status).toBe(404);
  });
});
