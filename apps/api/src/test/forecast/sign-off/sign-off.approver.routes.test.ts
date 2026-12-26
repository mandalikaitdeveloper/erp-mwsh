import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { cleanupProdev, createRmItem } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, markLegacyUnitsOf, submitUnitsOf, type SignerFixture,
} from "./sign-off.fixtures.js";
import {
  actAsTokenFor, cleanupActAsPair, cleanupActivity, codeOf, createActAsPair, dataOf, endActAs, postJson, tokenFor,
} from "./sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// BR26, BR27, AC43, AC44, AC45, AB10: the six approver routes (RM, Discontinue, Prodev; sign and revoke).
const FRAGRANCE = ["purchase:po:fragrance:candidate-approve"];
const LOCAL = ["purchase:po:local:candidate-approve"];
const IMPORT = ["purchase:po:import:candidate-approve"];
const RM_BASE = "/api/app/forecast/rm/sign-off/approver";
const DISC_BASE = "/api/app/forecast/discontinue/sign-off/approver";
const prodevBase = (id: string) => `/api/app/prodev/projections/${id}/sign-off/approver`;
const LOCAL_UNIT: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const RM_BODY = { group: "FP_LOCAL", ...PERIOD };

let approver: SignerFixture;
let planner: SignerFixture;
let pair: Awaited<ReturnType<typeof createActAsPair>>;
async function cleanup() {
  await cleanupActivity();
  await cleanupSignOff();
  await cleanupProdev();
  await cleanupActAsPair();
}
beforeEach(async () => {
  await cleanup();
  approver = await createSigner("ApproverR", { signature: true });
  planner = await createSigner("PlannerR", { signature: true });
  pair = await createActAsPair(LOCAL);
});
afterEach(async () => { await endActAs(pair.actor); });
afterAll(cleanup);
// Approver sign and revoke are writes: they need the release (L1-R2-F1, BR20, N19).
useApprovalRelease();

const activeRows = (role: "MAKER" | "APPROVER") => prisma.recommendationSignOff.findMany({ where: { role, ended_at: null, signer_email: approver.email } });
const fingerprintOf = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;

/** An RM unit with one APPROVED WO and a maker row (DIAJUKAN). */
async function seedSubmittedRm(suffix = "AR1") {
  const rm = await createItemRm(suffix, "FP_LOCAL");
  const wo = await approve((await createWorkOrder(rm.id, 40)).id, planner);
  await submitUnitsOf([wo.id]);
  return { rm, wo };
}
const signBody = async () => ({ ...RM_BODY, fingerprint: await fingerprintOf(LOCAL_UNIT) });

describe("POST /forecast/rm/sign-off/approver (AC43, AC44, AB10)", () => {
  test("401 without a token", async () => {
    await seedSubmittedRm();
    expect((await postJson(RM_BASE, await signBody())).status).toBe(401);
  });

  test("403 without any candidate-approve key", async () => {
    await seedSubmittedRm();
    const res = await postJson(RM_BASE, await signBody(), await tokenFor(approver, ["forecast:rm:finalize"]));
    expect(res.status).toBe(403);
    expect(await activeRows("APPROVER")).toHaveLength(0);
  });

  test("AC44: a key of another category gives 403 and stores nothing", async () => {
    await seedSubmittedRm();
    const res = await postJson(RM_BASE, await signBody(), await tokenFor(approver, FRAGRANCE));
    expect(res.status).toBe(403);
    expect(await activeRows("APPROVER")).toHaveLength(0);
  });

  test("AB10: under act-as it answers 403 ACT_AS_BLOCKED and stores no sign-off", async () => {
    await seedSubmittedRm();
    const res = await postJson(RM_BASE, await signBody(), await actAsTokenFor(pair.actor, pair.target, LOCAL));
    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await prisma.recommendationSignOff.count({ where: { role: "APPROVER" } })).toBe(0);
  });

  test("422 for an unknown field in the body (a forged signer is not accepted)", async () => {
    await seedSubmittedRm();
    const res = await postJson(RM_BASE, { ...(await signBody()), signer_email: "x@y.z" }, await tokenFor(approver, LOCAL));
    expect(res.status).toBe(422);
    expect(await activeRows("APPROVER")).toHaveLength(0);
  });

  test("422 RECOMMENDATION_NOT_SUBMITTED for a DRAFT unit", async () => {
    const rm = await createItemRm("AR2", "FP_LOCAL");
    const wo = await createWorkOrder(rm.id, 40);
    await approve(wo.id, planner);
    // A legacy unit without a sign-off (BR20, T10): the old stage DRAFT.
    await markLegacyUnitsOf([wo.id]);

    const res = await postJson(RM_BASE, await signBody(), await tokenFor(approver, LOCAL));

    expect(res.status).toBe(422);
    expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_SUBMITTED");
  });

  test("409 SIGN_OFF_STALE when the fingerprint differs from the maker fingerprint", async () => {
    await seedSubmittedRm();
    const res = await postJson(RM_BASE, { ...RM_BODY, fingerprint: "0".repeat(64) }, await tokenFor(approver, LOCAL));
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("SIGN_OFF_STALE");
  });

  test("422 RECOMMENDATION_NOT_ALL_APPROVED while a WO of the unit is DRAFT", async () => {
    const { rm } = await seedSubmittedRm();
    const second = await createItemRm("AR3", "FP_LOCAL");
    const draft = await createWorkOrder(second.id, 10);
    await submitUnitsOf([draft.id]);
    expect(rm.id).not.toBe(second.id);

    const res = await postJson(RM_BASE, await signBody(), await tokenFor(approver, LOCAL));

    expect(res.status).toBe(422);
    expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_ALL_APPROVED");
  });

  test("201 with exactly the mapped key: the view parses, stage is DIRILIS, the signer snapshot is stored, one activity log row", async () => {
    await seedSubmittedRm();

    const res = await postJson(RM_BASE, await signBody(), await tokenFor(approver, LOCAL));

    expect(res.status).toBe(201);
    const view = ResponseSignOffSchema.parse(await dataOf(res));
    expect(view).toMatchObject({ stage: "DIRILIS", all_approved: true });
    expect(view.approver_sign_off).toMatchObject({ signer_name: approver.name });
    const rows = await activeRows("APPROVER");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ signer_email: approver.email, fingerprint: await fingerprintOf(LOCAL_UNIT) });
    const logs = await prisma.loggingActivity.findMany({ where: { email: approver.email } });
    expect(logs.map((log) => log.activity)).toEqual(["CREATE"]);
    expect(logs[0]?.description).not.toContain(approver.email);
  });

  test("409 APPROVER_SIGN_OFF_EXISTS for a second sign", async () => {
    await seedSubmittedRm();
    const token = await tokenFor(approver, LOCAL);
    await postJson(RM_BASE, await signBody(), token);

    const res = await postJson(RM_BASE, await signBody(), token);

    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe("APPROVER_SIGN_OFF_EXISTS");
  });
});

describe("POST /forecast/rm/sign-off/approver/revoke (AC45)", () => {
  const REVOKE = `${RM_BASE}/revoke`;

  test("401 without a token", async () => {
    expect((await postJson(REVOKE, RM_BODY)).status).toBe(401);
  });

  test("403 without the mapped key", async () => {
    await seedSubmittedRm();
    await postJson(RM_BASE, await signBody(), await tokenFor(approver, LOCAL));

    const res = await postJson(REVOKE, RM_BODY, await tokenFor(approver, FRAGRANCE));

    expect(res.status).toBe(403);
    expect(await activeRows("APPROVER")).toHaveLength(1);
  });

  test("AB10: under act-as it answers 403 ACT_AS_BLOCKED and the approver row stays", async () => {
    await seedSubmittedRm();
    await postJson(RM_BASE, await signBody(), await tokenFor(approver, LOCAL));

    const res = await postJson(REVOKE, RM_BODY, await actAsTokenFor(pair.actor, pair.target, LOCAL));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows("APPROVER")).toHaveLength(1);
  });

  test("404 without an active approver row", async () => {
    await seedSubmittedRm();
    const res = await postJson(REVOKE, RM_BODY, await tokenFor(approver, LOCAL));
    expect(res.status).toBe(404);
  });

  test("200: the unit returns to DIAJUKAN, the row ends REVOKED, and the activity log has CREATE then DELETE", async () => {
    await seedSubmittedRm();
    const token = await tokenFor(approver, LOCAL);
    await postJson(RM_BASE, await signBody(), token);

    const res = await postJson(REVOKE, RM_BODY, token);

    expect(res.status).toBe(200);
    expect(ResponseSignOffSchema.parse(await dataOf(res))).toMatchObject({ stage: "DIAJUKAN", approver_sign_off: null });
    expect(await prisma.recommendationSignOff.count({ where: { role: "APPROVER", signer_email: approver.email, end_reason: "REVOKED" } })).toBe(1);
    const logs = await prisma.loggingActivity.findMany({ where: { email: approver.email }, orderBy: { id: "asc" } });
    expect(logs.map((log) => log.activity)).toEqual(["CREATE", "DELETE"]);
  });
});

describe("Discontinue approver routes (A6)", () => {
  const DISC_UNIT: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };
  async function seedSubmittedDiscontinue() {
    const item = await createItemRm("AD1", "FFO");
    const wo = await approve((await createWorkOrder(item.id, 40, { source: "DISCONTINUE" })).id, planner);
    await submitUnitsOf([wo.id]);
  }

  test("401 without a token; 403 without any of the three keys; 403 under act-as", async () => {
    await seedSubmittedDiscontinue();
    const body = { ...PERIOD, fingerprint: await fingerprintOf(DISC_UNIT) };

    expect((await postJson(DISC_BASE, body)).status).toBe(401);
    expect((await postJson(DISC_BASE, body, await tokenFor(approver, ["forecast:rm:finalize"]))).status).toBe(403);
    const blocked = await postJson(DISC_BASE, body, await actAsTokenFor(pair.actor, pair.target, LOCAL));
    expect(blocked.status).toBe(403);
    expect(await codeOf(blocked)).toBe("ACT_AS_BLOCKED");
    expect(await activeRows("APPROVER")).toHaveLength(0);
  });

  test("201 with the import key only (any of the three keys signs a Discontinue unit), then revoke 200", async () => {
    await seedSubmittedDiscontinue();
    const token = await tokenFor(approver, IMPORT);

    const signed = await postJson(DISC_BASE, { ...PERIOD, fingerprint: await fingerprintOf(DISC_UNIT) }, token);
    expect(signed.status).toBe(201);
    expect(ResponseSignOffSchema.parse(await dataOf(signed))).toMatchObject({ stage: "DIRILIS" });
    expect((await postJson(`${DISC_BASE}/revoke`, PERIOD, await tokenFor(approver, ["forecast:rm:finalize"]))).status).toBe(403);

    const revoked = await postJson(`${DISC_BASE}/revoke`, PERIOD, token);
    expect(revoked.status).toBe(200);
    expect(ResponseSignOffSchema.parse(await dataOf(revoked)).stage).toBe("DIAJUKAN");
    expect((await postJson(`${DISC_BASE}/revoke`, PERIOD, token)).status).toBe(404);
  });
});

describe("Prodev approver routes (A6)", () => {
  const PRODEV_PERIOD = { month: LAUNCH.month, year: LAUNCH.year };
  async function seedSubmittedProdev() {
    const component = await createRmItem("ap1");
    const { projection } = await seedProjection("AP1", [{ key: "AP1", bom: [{ component, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
    await approve(wo.id, planner);
    await submitUnitsOf([wo.id]);
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, ...PRODEV_PERIOD };
    return { projection, fingerprint: await fingerprintOf(unit) };
  }

  test("401, 403, act-as 403, and 404 for an unknown Projection", async () => {
    const { projection, fingerprint } = await seedSubmittedProdev();
    const body = { ...PRODEV_PERIOD, fingerprint };

    expect((await postJson(prodevBase(projection.id), body)).status).toBe(401);
    expect((await postJson(prodevBase(projection.id), body, await tokenFor(approver, ["prodev:manage"]))).status).toBe(403);
    const blocked = await postJson(prodevBase(projection.id), body, await actAsTokenFor(pair.actor, pair.target, LOCAL));
    expect(blocked.status).toBe(403);
    expect(await codeOf(blocked)).toBe("ACT_AS_BLOCKED");
    expect((await postJson(prodevBase(UNKNOWN_ID), body, await tokenFor(approver, LOCAL))).status).toBe(404);
    expect((await postJson(`${prodevBase(UNKNOWN_ID)}/revoke`, PRODEV_PERIOD, await tokenFor(approver, LOCAL))).status).toBe(404);
    expect(await activeRows("APPROVER")).toHaveLength(0);
  });

  test("201 with the fragrance key, then revoke 200 and a second revoke 404", async () => {
    const { projection, fingerprint } = await seedSubmittedProdev();
    const token = await tokenFor(approver, FRAGRANCE);

    const signed = await postJson(prodevBase(projection.id), { ...PRODEV_PERIOD, fingerprint }, token);
    expect(signed.status).toBe(201);
    expect(ResponseSignOffSchema.parse(await dataOf(signed))).toMatchObject({ stage: "DIRILIS" });

    const revoked = await postJson(`${prodevBase(projection.id)}/revoke`, PRODEV_PERIOD, token);
    expect(revoked.status).toBe(200);
    expect(ResponseSignOffSchema.parse(await dataOf(revoked)).stage).toBe("DIAJUKAN");
    expect((await postJson(`${prodevBase(projection.id)}/revoke`, PRODEV_PERIOD, token)).status).toBe(404);
  });
});
