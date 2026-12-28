import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { approve, cleanupSignOff, createSigner, setQuantity, type SignerFixture } from "../../forecast/sign-off/sign-off.fixtures.js";
import {
  actAsTokenFor, cleanupActAsPair, cleanupActivity, codeOf, createActAsPair, dataOf, endActAs, getJson, postJson, tokenFor,
} from "../../forecast/sign-off/sign-off.route-helpers.js";
import { ACTOR, PRDV, cleanupProdev, createRmItem } from "../prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection } from "../prodev.seed.js";
import { createLegacyFg } from "../../fixtures/legacy-rows.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const READ = ["prodev:read"];
const MANAGE = ["prodev:manage"];
const PERIOD = { month: LAUNCH.month, year: LAUNCH.year };
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;

let manager: SignerFixture;
let other: SignerFixture;
let pair: Awaited<ReturnType<typeof createActAsPair>>;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
  await cleanupProdev();
  await cleanupActAsPair();
}
beforeEach(async () => {
  await cleanup();
  manager = await createSigner("ManagerA", { signature: true });
  other = await createSigner("ManagerB");
  pair = await createActAsPair(MANAGE);
});
afterEach(() => endActAs(pair.actor));
afterAll(cleanup);
// Sign, revoke, and the approver routes are writes: they need the release (L1-R2-F1, BR20, N19).
useApprovalRelease();

const base = (id: string) => `/api/app/prodev/projections/${id}/sign-off`;
const fingerprint = async (projectionId: string) =>
  (await loadUnitContent(prisma, { scope: "PRODEV", projectionId, ...PERIOD })).fingerprint;
const activeRows = () => prisma.recommendationSignOff.findMany({ where: { ended_at: null, signer_email: { endsWith: "@wosg.test" } } });

async function seedUnit(suffix = "sg1") {
  const component = await createRmItem(suffix);
  const { projection } = await seedProjection(suffix.toUpperCase(), [{ key: suffix.toUpperCase(), bom: [{ component, quantity: 1 }] }]);
  const wo = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
  // The old sign and revoke work only for an unfinished legacy unit (recommendation approval BR20, BR27).
  await markLegacyUnits([{ scope: "PRODEV", projectionId: projection.id, ...PERIOD }]);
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

// AC28, BR1: an old Projection (members with `fg_id` only) is unknown to the Prodev sign-off: 404 on every route.
describe("AC28: an old Projection", () => {
  test("returns 404 on view, sign, revoke, and the approver sign and revoke, and stores no sign-off", async () => {
    const group = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old So`, name_key: `${PRDV} OLD SO`, created_by: ACTOR } });
    const reference = await prisma.forecastGroup.create({ data: { name: `${PRDV} Old So Ref`, name_key: `${PRDV} OLD SO REF`, created_by: ACTOR } });
    const fg = await createLegacyFg("OLDSO", { status: "NEW_LAUNCHING" });
    const old = await prisma.prodevProjection.create({
      data: {
        forecast_group_id: group.id, reference_group_id: reference.id, launch_month: LAUNCH.month, launch_year: LAUNCH.year, horizon: 3, created_by: ACTOR,
        members: { create: { fg_id: fg.id, reference_fg_id: fg.id } },
      },
    });
    const body = { ...PERIOD, fingerprint: "0".repeat(64) };
    const approver = ["purchase:po:local:candidate-approve"];

    expect((await getJson(`${base(old.id)}?${QUERY}`, await tokenFor(manager, READ))).status).toBe(404);
    expect((await postJson(base(old.id), body, await tokenFor(manager, MANAGE))).status).toBe(404);
    expect((await postJson(`${base(old.id)}/revoke`, PERIOD, await tokenFor(manager, MANAGE))).status).toBe(404);
    expect((await postJson(`${base(old.id)}/approver`, body, await tokenFor(manager, approver))).status).toBe(404);
    expect((await postJson(`${base(old.id)}/approver/revoke`, PERIOD, await tokenFor(manager, approver))).status).toBe(404);
    expect(await activeRows()).toHaveLength(0);
  });
});

describe("POST /prodev/projections/:id/sign-off", () => {
  test("401 without a token", async () => {
    const { projection } = await seedUnit();
    expect((await postJson(base(projection.id), { ...PERIOD, fingerprint: "0".repeat(64) })).status).toBe(401);
  });

  test("AC6: 403 with forecast:rm:finalize but without prodev:manage, and no sign-off", async () => {
    const { projection } = await seedUnit();

    const res = await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id) }, await tokenFor(manager, ["forecast:rm:finalize", ...READ]));

    expect(res.status).toBe(403);
    expect(await activeRows()).toHaveLength(0);
  });

  test("BR16 and AB5: under act-as it answers 403 ACT_AS_BLOCKED and stores no sign-off", async () => {
    const { projection } = await seedUnit();

    const res = await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id) }, await actAsTokenFor(pair.actor, pair.target, MANAGE));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows()).toHaveLength(0);
  });

  test("201: the signer comes from the token; the response parses with the shared schema (A4: any Projection status)", async () => {
    const { projection } = await seedUnit();
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    const res = await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id) }, await tokenFor(manager, MANAGE));

    expect(res.status).toBe(201);
    expect(ResponseSignOffSchema.parse(await dataOf(res))).toMatchObject({ status: "VALID", signer_email: manager.email });
    expect((await activeRows())[0]).toMatchObject({ scope: "PRODEV", prodev_projection_id: projection.id, planning_group: null, signer_account_id: manager.accountId });
  });

  test("AC4: signing one Projection leaves the other unsigned", async () => {
    const first = await seedUnit("sg1");
    const second = await seedUnit("sg2");

    await postJson(base(first.projection.id), { ...PERIOD, fingerprint: await fingerprint(first.projection.id) }, await tokenFor(manager, MANAGE));

    const view = await dataOf<{ status: string }>(await getJson(`${base(second.projection.id)}?${QUERY}`, await tokenFor(manager, READ)));
    expect(view.status).toBe("UNSIGNED");
  });

  test("404 for an unknown Projection; nothing stored", async () => {
    const res = await postJson(base(UNKNOWN_ID), { ...PERIOD, fingerprint: "0".repeat(64) }, await tokenFor(manager, MANAGE));

    expect(res.status).toBe(404);
    expect(await activeRows()).toHaveLength(0);
  });

  test("AB1: a forged signer is a 422 and stores nothing", async () => {
    const { projection } = await seedUnit();

    const res = await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id), signer_email: other.email }, await tokenFor(manager, MANAGE));

    expect(res.status).toBe(422);
    expect(await activeRows()).toHaveLength(0);
  });

  // A unit without a WO is a finished legacy unit (recommendation approval BR27), never an unfinished one.
  test("BR8: a month with no WO of the Projection is 409 RECOMMENDATION_FLOW_UNIT without a legacy row and 409 RECOMMENDATION_LEGACY_CLOSED with one", async () => {
    const { projection } = await seedUnit();
    const token = await tokenFor(manager, MANAGE);
    const body = { month: PERIOD.month + 1, year: PERIOD.year, fingerprint: await fingerprint(projection.id) };

    const newFlow = await postJson(base(projection.id), body, token);
    expect(newFlow.status).toBe(409);
    expect(await codeOf(newFlow)).toBe("RECOMMENDATION_FLOW_UNIT");

    await markLegacyUnits([{ scope: "PRODEV", projectionId: projection.id, month: body.month, year: body.year }]);
    const res = await postJson(base(projection.id), body, token);

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("RECOMMENDATION_LEGACY_CLOSED");
    expect(await activeRows()).toHaveLength(0);
  });

  test("BR19: 409 SIGN_OFF_STALE for an old fingerprint", async () => {
    const { projection, wo } = await seedUnit();
    const seen = await fingerprint(projection.id);
    await setQuantity(wo.id, 1);

    const res = await postJson(base(projection.id), { ...PERIOD, fingerprint: seen }, await tokenFor(manager, MANAGE));

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("SIGN_OFF_STALE");
  });

  test("AB2: a sign replay is 409 SIGN_OFF_EXISTS and keeps one row", async () => {
    const { projection } = await seedUnit();
    const token = await tokenFor(manager, MANAGE);
    const body = { ...PERIOD, fingerprint: await fingerprint(projection.id) };
    expect((await postJson(base(projection.id), body, token)).status).toBe(201);

    const res = await postJson(base(projection.id), body, token);

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("SIGN_OFF_EXISTS");
    expect(await prisma.recommendationSignOff.count({ where: { signer_email: { endsWith: "@wosg.test" } } })).toBe(1);
  });

  test("BR18: sign and revoke each write an activity row naming the Projection and the actor", async () => {
    const { projection } = await seedUnit();
    const token = await tokenFor(manager, MANAGE);
    await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id) }, token);
    await postJson(`${base(projection.id)}/revoke`, PERIOD, token);

    const logs = await prisma.loggingActivity.findMany({ where: { email: manager.email }, orderBy: { id: "asc" } });

    expect(logs.map((log) => log.activity)).toEqual(["CREATE", "DELETE"]);
    for (const log of logs) {
      expect(log.description).toContain(projection.id);
      // S26: the actor is in the email field of the row (the query above), not in the message text.
      expect(log.description).not.toContain(manager.email);
    }
  });
});

describe("POST /prodev/projections/:id/sign-off/revoke", () => {
  test("401 without a token", async () => {
    const { projection } = await seedUnit();
    expect((await postJson(`${base(projection.id)}/revoke`, PERIOD)).status).toBe(401);
  });

  test("403 without prodev:manage; the sign-off stays", async () => {
    const { projection } = await seedUnit();
    await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id) }, await tokenFor(manager, MANAGE));

    const res = await postJson(`${base(projection.id)}/revoke`, PERIOD, await tokenFor(other, READ));

    expect(res.status).toBe(403);
    expect(await activeRows()).toHaveLength(1);
  });

  test("BR16: under act-as it answers 403 ACT_AS_BLOCKED and the sign-off stays", async () => {
    const { projection } = await seedUnit();
    await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id) }, await tokenFor(manager, MANAGE));

    const res = await postJson(`${base(projection.id)}/revoke`, PERIOD, await actAsTokenFor(pair.actor, pair.target, MANAGE));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows()).toHaveLength(1);
  });

  test("AB2: a revoke ends the sign-off, and its replay is 404 and ends nothing twice", async () => {
    const { projection } = await seedUnit();
    const token = await tokenFor(manager, MANAGE);
    await postJson(base(projection.id), { ...PERIOD, fingerprint: await fingerprint(projection.id) }, token);

    const revoked = await postJson(`${base(projection.id)}/revoke`, PERIOD, token);
    const replay = await postJson(`${base(projection.id)}/revoke`, PERIOD, token);

    expect(revoked.status).toBe(200);
    expect(ResponseSignOffSchema.parse(await dataOf(revoked)).status).toBe("UNSIGNED");
    expect(replay.status).toBe(404);
    expect(await prisma.recommendationSignOff.count({ where: { end_reason: "REVOKED" } })).toBe(1);
  });

  test("404 for an unknown Projection", async () => {
    expect((await postJson(`${base(UNKNOWN_ID)}/revoke`, PERIOD, await tokenFor(manager, MANAGE))).status).toBe(404);
  });
});
