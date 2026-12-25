import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { RECOMMENDATION_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, markLegacyUnitsOf, releaseUnitsOf, submitUnitsOf,
  type SignerFixture,
} from "./sign-off.fixtures.js";
import { cleanupActivity, codeOf, getJson, postJson, tokenFor } from "./sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// L1-R2-F1, BR20, A20, N19 (basis fix 1): the four sign and revoke paths of a Recommendation unit refuse a new write with
// 503 RECOMMENDATION_NOT_RELEASED until `approval_released_at` is stored. The sign and revoke endpoints keep no stored replay
// (no idempotency key); the read-only view is their replay analog and still answers before the release.
const BASE = "/api/app/forecast/rm/sign-off";
const FINALIZE = ["forecast:rm:finalize"];
const READ = ["forecast:rm:read"];
const LOCAL = ["purchase:po:local:candidate-approve"];
const IMPORT = ["purchase:po:import:candidate-approve"];
const BODY = { group: "FP_LOCAL", ...PERIOD };
const UNIT: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };

let planner: SignerFixture;
let approver: SignerFixture;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
}
beforeEach(async () => {
  await cleanup();
  planner = await createSigner("GuardPlanner", { signature: true });
  approver = await createSigner("GuardApprover", { signature: true });
});
afterAll(cleanup);

const fingerprint = async () => (await loadUnitContent(prisma, UNIT)).fingerprint;
const activeRows = (role: "MAKER" | "APPROVER") =>
  prisma.recommendationSignOff.findMany({ where: { role, ended_at: null, scope: "RM_GROUP", planning_group: "FP_LOCAL", ...PERIOD } });

/** An APPROVED WO of the FP_LOCAL unit. The unit is a legacy unit without a sign-off row (stage DRAFT). */
async function seedUnit(stage: "DRAFT" | "DIAJUKAN" | "DIRILIS") {
  const rm = await createItemRm("RG1", "FP_LOCAL");
  const wo = await approve((await createWorkOrder(rm.id, 40)).id, planner);
  if (stage === "DIAJUKAN") await submitUnitsOf([wo.id]);
  else if (stage === "DIRILIS") await releaseUnitsOf([wo.id]);
  else await markLegacyUnitsOf([wo.id]);
  return wo;
}

type Check = { name: string; stage: "DRAFT" | "DIAJUKAN" | "DIRILIS"; perms: string[]; path: string; withFingerprint: boolean; role: "MAKER" | "APPROVER" };
const CHECKS: Check[] = [
  { name: "sign (signOff)", stage: "DRAFT", perms: FINALIZE, path: BASE, withFingerprint: true, role: "MAKER" },
  { name: "revoke (revokeSignOff)", stage: "DIAJUKAN", perms: FINALIZE, path: `${BASE}/revoke`, withFingerprint: false, role: "MAKER" },
  { name: "approver sign (approverSignOff)", stage: "DIAJUKAN", perms: LOCAL, path: `${BASE}/approver`, withFingerprint: true, role: "APPROVER" },
  { name: "approver revoke (approverRevoke)", stage: "DIRILIS", perms: LOCAL, path: `${BASE}/approver/revoke`, withFingerprint: false, role: "APPROVER" },
];

const bodyFor = async (check: Check) => (check.withFingerprint ? { ...BODY, fingerprint: await fingerprint() } : BODY);
const signerFor = (check: Check) => (check.role === "MAKER" ? planner : approver);
const activityCount = (signer: SignerFixture) => prisma.loggingActivity.count({ where: { email: signer.email } });

describe("before the release (approval_released_at is null)", () => {
  for (const check of CHECKS) {
    test(`${check.name}: a new write answers 503 RECOMMENDATION_NOT_RELEASED and stores nothing`, async () => {
      await seedUnit(check.stage);
      const before = await prisma.recommendationSignOff.findMany({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", ...PERIOD }, orderBy: { id: "asc" } });
      const activityBefore = await activityCount(signerFor(check));

      const res = await postJson(check.path, await bodyFor(check), await tokenFor(signerFor(check), check.perms));

      expect(res.status).toBe(503);
      expect(await codeOf(res)).toBe(RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_RELEASED);
      const after = await prisma.recommendationSignOff.findMany({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", ...PERIOD }, orderBy: { id: "asc" } });
      expect(after).toEqual(before);
      // A refused request writes no activity log entry (S02).
      expect(await activityCount(signerFor(check))).toBe(activityBefore);
    });
  }

  test("approver sign and approver revoke: a token with only another category approver key still answers 403 first", async () => {
    await seedUnit("DIAJUKAN");
    // The route accepts any approver key (requireAnyPerm); only `assertApproverKey` refuses an IMPORT key for an FP_LOCAL unit.
    // The release guard must stay below it: a guard above it would answer 503 here.
    const token = await tokenFor(approver, IMPORT);
    const body = { ...BODY, fingerprint: await fingerprint() };

    expect((await postJson(`${BASE}/approver`, body, token)).status).toBe(403);
    expect((await postJson(`${BASE}/approver/revoke`, BODY, token)).status).toBe(403);
  });

  test("the read-only view still answers 200 with the stored sign-off (the replay analog)", async () => {
    await seedUnit("DIRILIS");

    const res = await getJson(`${BASE}?group=FP_LOCAL&month=${PERIOD.month}&year=${PERIOD.year}`, await tokenFor(planner, READ));

    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { stage: string } }).data.stage).toBe("DIRILIS");
  });
});

describe("after the release", () => {
  useApprovalRelease();

  test("sign works as today", async () => {
    await seedUnit("DRAFT");
    const res = await postJson(BASE, { ...BODY, fingerprint: await fingerprint() }, await tokenFor(planner, FINALIZE));
    expect(res.status).toBe(201);
    expect(await activeRows("MAKER")).toHaveLength(1);
  });

  test("revoke works as today", async () => {
    await seedUnit("DIAJUKAN");
    const res = await postJson(`${BASE}/revoke`, BODY, await tokenFor(planner, FINALIZE));
    expect(res.status).toBe(200);
    expect(await activeRows("MAKER")).toHaveLength(0);
  });

  test("approver sign works as today", async () => {
    await seedUnit("DIAJUKAN");
    const res = await postJson(`${BASE}/approver`, { ...BODY, fingerprint: await fingerprint() }, await tokenFor(approver, LOCAL));
    expect(res.status).toBe(201);
    expect(await activeRows("APPROVER")).toHaveLength(1);
  });

  test("approver revoke works as today", async () => {
    await seedUnit("DIRILIS");
    const res = await postJson(`${BASE}/approver/revoke`, BODY, await tokenFor(approver, LOCAL));
    expect(res.status).toBe(200);
    expect(await activeRows("APPROVER")).toHaveLength(0);
  });
});
