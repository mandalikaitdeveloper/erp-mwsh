import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { PERIOD, approve, cleanupSignOff, createRm, createSigner, createWorkOrder, setQuantity, type SignerFixture } from "../../sign-off/sign-off.fixtures.js";
import {
  actAsTokenFor, cleanupActAsPair, cleanupActivity, codeOf, createActAsPair, dataOf, endActAs, getJson, postJson, tokenFor,
} from "../../sign-off/sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);

const BASE = "/api/app/forecast/discontinue/sign-off";
const READ = ["forecast:rm:read"];
const FINALIZE = ["forecast:rm:finalize"];
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;
const UNIT = { ...PERIOD };

let planner: SignerFixture;
let other: SignerFixture;
let pair: Awaited<ReturnType<typeof createActAsPair>>;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
  await cleanupActAsPair();
}
beforeEach(async () => {
  await cleanup();
  planner = await createSigner("PlannerA", { signature: true });
  other = await createSigner("PlannerB");
  pair = await createActAsPair(FINALIZE);
});
afterEach(() => endActAs(pair.actor));
afterAll(cleanup);

async function seedUnit() {
  const rm = await createRm("D1", "FFO");
  return createWorkOrder(rm.id, 40, { source: "DISCONTINUE" });
}
const fingerprint = async () => (await loadUnitContent(prisma, { scope: "DISCONTINUE", ...PERIOD })).fingerprint;
const activeRows = () => prisma.recommendationSignOff.findMany({ where: { ended_at: null, signer_email: { endsWith: "@wosg.test" } } });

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

describe("POST /forecast/discontinue/sign-off", () => {
  test("401 without a token", async () => {
    expect((await postJson(BASE, { ...UNIT, fingerprint: "0".repeat(64) })).status).toBe(401);
  });

  test("403 without forecast:rm:finalize and no sign-off", async () => {
    await seedUnit();

    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, READ));

    expect(res.status).toBe(403);
    expect(await activeRows()).toHaveLength(0);
  });

  test("BR16: under act-as it answers 403 ACT_AS_BLOCKED and stores no sign-off", async () => {
    await seedUnit();

    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await actAsTokenFor(pair.actor, pair.target, FINALIZE));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows()).toHaveLength(0);
  });

  test("201: the signer comes from the token and the response parses with the shared schema", async () => {
    await seedUnit();

    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(201);
    expect(ResponseSignOffSchema.parse(await dataOf(res))).toMatchObject({ status: "VALID", signer_email: planner.email });
    expect((await activeRows())[0]).toMatchObject({ scope: "DISCONTINUE", planning_group: null, prodev_projection_id: null, signer_account_id: planner.accountId });
  });

  test("AB1: a forged signer is a 422 and stores nothing", async () => {
    await seedUnit();

    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint(), signer_email: other.email }, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(422);
    expect(await activeRows()).toHaveLength(0);
  });

  test("BR8: 422 SIGN_OFF_NO_WORK_ORDER for a month with no Discontinue WO", async () => {
    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(422);
    expect(await codeOf(res)).toBe("SIGN_OFF_NO_WORK_ORDER");
  });

  test("BR19: 409 SIGN_OFF_STALE for an old fingerprint", async () => {
    const wo = await seedUnit();
    const seen = await fingerprint();
    await setQuantity(wo.id, 1);

    const res = await postJson(BASE, { ...UNIT, fingerprint: seen }, await tokenFor(planner, FINALIZE));

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("SIGN_OFF_STALE");
  });

  test("a sign replay is 409 SIGN_OFF_EXISTS and keeps one row", async () => {
    await seedUnit();
    const token = await tokenFor(planner, FINALIZE);
    const body = { ...UNIT, fingerprint: await fingerprint() };
    expect((await postJson(BASE, body, token)).status).toBe(201);

    const res = await postJson(BASE, body, token);

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("SIGN_OFF_EXISTS");
    expect(await prisma.recommendationSignOff.count({ where: { signer_email: { endsWith: "@wosg.test" } } })).toBe(1);
  });

  test("BR18: sign and revoke each write an activity row naming the unit and the actor", async () => {
    await seedUnit();
    const token = await tokenFor(planner, FINALIZE);
    await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, token);
    await postJson(`${BASE}/revoke`, UNIT, token);

    const logs = await prisma.loggingActivity.findMany({ where: { email: planner.email }, orderBy: { id: "asc" } });

    expect(logs.map((log) => log.activity)).toEqual(["CREATE", "DELETE"]);
    for (const log of logs) {
      expect(log.description).toContain("Discontinue 07/2037");
      // S26: the actor is in the email field of the row (the query above), not in the message text.
      expect(log.description).not.toContain(planner.email);
    }
  });
});

describe("POST /forecast/discontinue/sign-off/revoke", () => {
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

  test("BR16: under act-as it answers 403 ACT_AS_BLOCKED and the sign-off stays", async () => {
    await seedUnit();
    await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, await tokenFor(planner, FINALIZE));

    const res = await postJson(`${BASE}/revoke`, UNIT, await actAsTokenFor(pair.actor, pair.target, FINALIZE));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows()).toHaveLength(1);
  });

  test("revoke ends the sign-off, and a replay is 404 and ends nothing twice", async () => {
    await seedUnit();
    const token = await tokenFor(planner, FINALIZE);
    await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, token);

    const revoked = await postJson(`${BASE}/revoke`, UNIT, token);
    const replay = await postJson(`${BASE}/revoke`, UNIT, token);

    expect(revoked.status).toBe(200);
    expect(ResponseSignOffSchema.parse(await dataOf(revoked)).status).toBe("UNSIGNED");
    expect(replay.status).toBe(404);
    expect(await prisma.recommendationSignOff.count({ where: { end_reason: "REVOKED" } })).toBe(1);
  });

  test("404 for a unit that was never signed", async () => {
    await seedUnit();

    expect((await postJson(`${BASE}/revoke`, UNIT, await tokenFor(planner, FINALIZE))).status).toBe(404);
  });
});
