import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { markLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import {
  OTHER_MONTH, PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, setQuantity, submitUnitsOf, type SignerFixture,
} from "../../sign-off/sign-off.fixtures.js";
import {
  actAsTokenFor, cleanupActAsPair, cleanupActivity, codeOf, createActAsPair, dataOf, endActAs, getJson, postJson, tokenFor,
} from "../../sign-off/sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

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
// The old sign and revoke work only for an unfinished legacy unit (recommendation approval BR20, BR27): the Discontinue
// unit of PERIOD is a legacy unit.
beforeEach(async () => {
  await cleanup();
  await markLegacyUnits([{ scope: "DISCONTINUE", ...PERIOD }]);
  planner = await createSigner("PlannerA", { signature: true });
  other = await createSigner("PlannerB");
  pair = await createActAsPair(FINALIZE);
});
afterEach(() => endActAs(pair.actor));
afterAll(cleanup);
// Sign, revoke, and the approver routes are writes: they need the release (L1-R2-F1, BR20, N19).
useApprovalRelease();

// S9b: the unit holds item Work Orders (`item_id` set, `rm_id` NULL). The keys of the routes do not change.
async function seedUnit() {
  const item = await createItemRm("D1", "FFO");
  return createWorkOrder(item.id, 40, { source: "DISCONTINUE" });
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

  // A unit without a WO is a finished legacy unit (recommendation approval BR27), never an unfinished one.
  test("BR8: a month with no Discontinue WO is 409 RECOMMENDATION_LEGACY_CLOSED with a legacy row and 409 RECOMMENDATION_FLOW_UNIT without one", async () => {
    const token = await tokenFor(planner, FINALIZE);
    const res = await postJson(BASE, { ...UNIT, fingerprint: await fingerprint() }, token);

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("RECOMMENDATION_LEGACY_CLOSED");

    const newFlow = await postJson(BASE, { ...OTHER_MONTH, fingerprint: await fingerprint() }, token);
    expect(newFlow.status).toBe(409);
    expect(await codeOf(newFlow)).toBe("RECOMMENDATION_FLOW_UNIT");
    expect(await activeRows()).toHaveLength(0);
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

// AC17: the approver routes keep the three candidate-approve keys (A6) on item Work Orders.
describe("POST /forecast/discontinue/sign-off/approver and /approver/revoke", () => {
  const APPROVER_KEYS = [
    ["purchase:po:fragrance:candidate-approve"],
    ["purchase:po:local:candidate-approve"],
    ["purchase:po:import:candidate-approve"],
  ];
  // The approver signs with a stored signature, as in the RM approver tests.
  let approver: SignerFixture;
  beforeEach(async () => { approver = await createSigner("ApproverD", { signature: true }); });
  const approverRows = () => prisma.recommendationSignOff.findMany({ where: { role: "APPROVER", ended_at: null, signer_email: approver.email } });

  /** One APPROVED item WO and a maker row: the unit is DIAJUKAN, so an approver may sign. */
  async function seedSubmittedUnit() {
    const wo = await seedUnit();
    await approve(wo.id, planner);
    await submitUnitsOf([wo.id]);
  }

  test("401 without a token, on both routes", async () => {
    expect((await postJson(`${BASE}/approver`, { ...UNIT, fingerprint: "0".repeat(64) })).status).toBe(401);
    expect((await postJson(`${BASE}/approver/revoke`, UNIT)).status).toBe(401);
  });

  test("403 without any candidate-approve key, on both routes; nothing is stored", async () => {
    await seedSubmittedUnit();
    const token = await tokenFor(approver, [...READ, ...FINALIZE]);

    const sign = await postJson(`${BASE}/approver`, { ...UNIT, fingerprint: await fingerprint() }, token);
    const revoke = await postJson(`${BASE}/approver/revoke`, UNIT, token);

    expect([sign.status, revoke.status]).toEqual([403, 403]);
    expect(await approverRows()).toHaveLength(0);
  });

  for (const keys of APPROVER_KEYS) {
    test(`201 then revoke 200 with only ${keys[0]}`, async () => {
      await seedSubmittedUnit();
      const token = await tokenFor(approver, keys);

      const signed = await postJson(`${BASE}/approver`, { ...UNIT, fingerprint: await fingerprint() }, token);
      const revoked = await postJson(`${BASE}/approver/revoke`, UNIT, token);

      expect(signed.status).toBe(201);
      expect(revoked.status).toBe(200);
    });
  }

  test("BR16: under act-as both approver routes answer 403 ACT_AS_BLOCKED", async () => {
    await seedSubmittedUnit();
    // The route checks the approver key first: the acted-as account holds one key, so forbidActAs answers.
    const keys = APPROVER_KEYS[1] ?? [];
    pair = await createActAsPair(keys);
    const token = await actAsTokenFor(pair.actor, pair.target, keys);

    const sign = await postJson(`${BASE}/approver`, { ...UNIT, fingerprint: await fingerprint() }, token);
    const revoke = await postJson(`${BASE}/approver/revoke`, UNIT, token);

    expect([sign.status, revoke.status]).toEqual([403, 403]);
    expect(await codeOf(sign)).toBe("ACT_AS_BLOCKED");
    expect(await approverRows()).toHaveLength(0);
  });
});
