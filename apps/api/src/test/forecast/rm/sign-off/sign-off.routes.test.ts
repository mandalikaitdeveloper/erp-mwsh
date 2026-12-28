import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { markLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { PERIOD, cleanupSignOff, createItemRm, createSigner, createWorkOrder, setQuantity, type SignerFixture } from "../../sign-off/sign-off.fixtures.js";
import {
  actAsTokenFor, cleanupActAsPair, cleanupActivity, codeOf, createActAsPair, dataOf, endActAs, getJson, postJson, tokenFor,
} from "../../sign-off/sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const BASE = "/api/app/forecast/rm/sign-off";
const READ = ["forecast:rm:read"];
const FINALIZE = ["forecast:rm:finalize"];
const QUERY = `group=FFO&month=${PERIOD.month}&year=${PERIOD.year}`;
const UNIT = { group: "FFO", ...PERIOD };

let planner: SignerFixture;
let other: SignerFixture;
let pair: Awaited<ReturnType<typeof createActAsPair>>;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
  await cleanupActAsPair();
}
// The old sign and revoke work only for an unfinished legacy unit (recommendation approval BR20, BR27): the FFO unit of
// PERIOD is a legacy unit.
beforeEach(async () => {
  await cleanup();
  await markLegacyUnits([{ scope: "RM_GROUP", group: "FFO", ...PERIOD }]);
  planner = await createSigner("PlannerA", { signature: true });
  other = await createSigner("PlannerB");
  pair = await createActAsPair(FINALIZE);
});
afterEach(() => endActAs(pair.actor));
afterAll(cleanup);
// Sign and revoke are writes: they need the release (L1-R2-F1, BR20, N19).
useApprovalRelease();

async function seedUnit() {
  const rm = await createItemRm("R1", "FFO");
  return createWorkOrder(rm.id, 100);
}
const fingerprint = async () => (await loadUnitContent(prisma, { scope: "RM_GROUP", group: "FFO", ...PERIOD })).fingerprint;
const activeRows = () => prisma.recommendationSignOff.findMany({ where: { ended_at: null, signer_email: { endsWith: "@wosg.test" } } });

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

describe("POST /forecast/rm/sign-off", () => {
  test("401 without a token", async () => {
    expect((await postJson(BASE, { ...UNIT, fingerprint: "0".repeat(64) })).status).toBe(401);
  });

  test("AC5: 403 without forecast:rm:finalize and no sign-off", async () => {
    await seedUnit();

    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, READ));

    expect(res.status).toBe(403);
    expect(await activeRows()).toHaveLength(0);
  });

  test("AC26 and AB5: under act-as it answers 403 ACT_AS_BLOCKED and stores no sign-off", async () => {
    await seedUnit();
    const token = await actAsTokenFor(pair.actor, pair.target, FINALIZE);

    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, token);

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows()).toHaveLength(0);
  });

  test("a call without the key under act-as still answers 403 FORBIDDEN first", async () => {
    const keyless = await createActAsPair([]);

    const res = await postJson(BASE, {}, await actAsTokenFor(keyless.actor, keyless.target, []));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("FORBIDDEN");
  });

  test("201: the signer comes from the token, and the response parses with the shared schema", async () => {
    await seedUnit();

    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(201);
    expect(ResponseSignOffSchema.parse(await dataOf(res))).toMatchObject({ status: "VALID", signer_email: planner.email, signer_name: planner.name });
    expect((await activeRows())[0]).toMatchObject({ signer_account_id: planner.accountId, user_signature_id: planner.signatureId });
  });

  test("AB1: a forged signer or signature id is a 422 and stores nothing", async () => {
    await seedUnit();
    const token = await tokenFor(planner, FINALIZE);
    const body = { ...UNIT, fingerprint: await fingerprint() };

    expect((await postJson(BASE, { ...body, signer_email: other.email }, token)).status).toBe(422);
    expect((await postJson(BASE, { ...body, signature_id: other.signatureId }, token)).status).toBe(422);
    expect((await postJson(BASE, { ...body, fingerprint: "XYZ" }, token)).status).toBe(422);
    expect(await activeRows()).toHaveLength(0);
  });

  // A unit without a WO is a finished legacy unit (recommendation approval BR27), never an unfinished one.
  test("AC13: a unit with no WO is 409 RECOMMENDATION_LEGACY_CLOSED with a legacy row and 409 RECOMMENDATION_FLOW_UNIT without one", async () => {
    const token = await tokenFor(planner, FINALIZE);
    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, token);

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("RECOMMENDATION_LEGACY_CLOSED");

    const newFlow = await postJson(BASE, { ...UNIT, group: "FP_LOCAL", fingerprint: await fingerprint() }, token);
    expect(newFlow.status).toBe(409);
    expect(await codeOf(newFlow)).toBe("RECOMMENDATION_FLOW_UNIT");
    expect(await activeRows()).toHaveLength(0);
  });

  test("AC32: 409 SIGN_OFF_STALE for the fingerprint the user saw before a change", async () => {
    const wo = await seedUnit();
    const seen = await fingerprint();
    await setQuantity(wo.id, 5);

    const res = await postJson(BASE, { ...UNIT, fingerprint: seen }, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("SIGN_OFF_STALE");
    expect(await activeRows()).toHaveLength(0);
  });

  test("AB2: a replay of the same sign is 409 SIGN_OFF_EXISTS and keeps one row", async () => {
    await seedUnit();
    const token = await tokenFor(planner, FINALIZE);
    const body = { ...UNIT, fingerprint: await fingerprint() };
    expect((await postJson(BASE, body, token)).status).toBe(201);

    const res = await postJson(BASE, body, token);

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("SIGN_OFF_EXISTS");
    expect(await prisma.recommendationSignOff.count({ where: { signer_email: { endsWith: "@wosg.test" } } })).toBe(1);
  });

  test("AC12 and AC29: revoke without a sign-off is 404; sign and revoke write two activity rows naming the unit and the actor", async () => {
    await seedUnit();
    const token = await tokenFor(planner, FINALIZE);
    expect((await postJson(`${BASE}/revoke`, UNIT, token)).status).toBe(404);
    expect((await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, token)).status).toBe(201);

    const revoked = await postJson(`${BASE}/revoke`, UNIT, token);

    expect(revoked.status).toBe(200);
    expect(ResponseSignOffSchema.parse(await dataOf(revoked)).status).toBe("UNSIGNED");
    const logs = await prisma.loggingActivity.findMany({ where: { email: planner.email }, orderBy: { id: "asc" } });
    expect(logs.map((log) => log.activity)).toEqual(["CREATE", "DELETE"]);
    for (const log of logs) {
      expect(log.description).toContain("FFO 07/2037");
      // S26: the actor is in the email field of the row (the query above), not in the message text.
      expect(log.description).not.toContain(planner.email);
    }
  });
});

describe("POST /forecast/rm/sign-off/revoke", () => {
  test("401 without a token", async () => {
    expect((await postJson(`${BASE}/revoke`, UNIT)).status).toBe(401);
  });

  test("403 without forecast:rm:finalize; the sign-off stays", async () => {
    await seedUnit();
    await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, FINALIZE));

    const res = await postJson(`${BASE}/revoke`, UNIT, await tokenFor(other, READ));

    expect(res.status).toBe(403);
    expect(await activeRows()).toHaveLength(1);
  });

  test("AC26: under act-as it answers 403 ACT_AS_BLOCKED and the sign-off stays", async () => {
    await seedUnit();
    await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, FINALIZE));

    const res = await postJson(`${BASE}/revoke`, UNIT, await actAsTokenFor(pair.actor, pair.target, FINALIZE));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows()).toHaveLength(1);
  });

  test("AB2: a replay of the revoke is 404 and ends nothing twice; a stale unit can be revoked", async () => {
    const wo = await seedUnit();
    const token = await tokenFor(planner, FINALIZE);
    await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, token);
    await setQuantity(wo.id, 7);

    expect((await postJson(`${BASE}/revoke`, UNIT, token)).status).toBe(200);
    expect((await postJson(`${BASE}/revoke`, UNIT, token)).status).toBe(404);

    expect(await prisma.recommendationSignOff.count({ where: { end_reason: "REVOKED" } })).toBe(1);
  });

  test("422 for an unknown field", async () => {
    const res = await postJson(`${BASE}/revoke`, { ...UNIT, fingerprint: "0".repeat(64) }, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(422);
  });
});
