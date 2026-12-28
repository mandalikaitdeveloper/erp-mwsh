import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { loadApprovers, revokeSignOff, signOff, viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { cleanupProdev, createRmItem } from "../../prodev/prodev.fixtures.js";
import { holdLock } from "../../fixtures/race.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import {
  OTHER_MONTH, PERIOD, approve, cleanupSignOff, createExcludedItem, createItemRm, deleteRm, createSigner, createWorkOrder, deleteSignature, setQuantity, uploadSignature,
} from "./sign-off.fixtures.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const DISCONTINUE: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };
const IMPORT: SignOffUnit = { scope: "RM_GROUP", group: "FP_IMPORT", ...PERIOD };

async function cleanup() {
  await cleanupSignOff();
  await cleanupProdev();
}
// The old sign-off functions work only for an unfinished legacy unit (recommendation approval BR20, BR27): the units of
// this file are legacy units. A Prodev unit gets its legacy row after its Projection exists.
beforeEach(async () => {
  await cleanup();
  await markLegacyUnits([FFO, LOCAL, DISCONTINUE, IMPORT]);
});
afterAll(cleanup);
// Sign and revoke are writes: they need the release (L1-R2-F1, BR20, N19).
useApprovalRelease();

const currentFingerprint = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;
const sign = async (unit: SignOffUnit, signer: { actor: { id: string; email: string } }, fingerprint?: string) =>
  signOff(prisma, unit, fingerprint ?? (await currentFingerprint(unit)), signer.actor);
const activeRows = (where: object = {}) => prisma.recommendationSignOff.findMany({ where: { ended_at: null, signer_email: { endsWith: "@wosg.test" }, ...where } });

async function seedFfoUnit(count = 3) {
  const ids: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const rm = await createItemRm(`F${i}`, "FFO");
    ids.push((await createWorkOrder(rm.id, 10 + i)).id);
  }
  return ids;
}

describe("sign (BR1, BR4)", () => {
  test("AC1: stores the signer, the time, and the id of the active signature", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    await seedFfoUnit();

    const view = await sign(FFO, a);

    const [row] = await activeRows();
    expect(row).toMatchObject({
      scope: "RM_GROUP", planning_group: "FFO", ...PERIOD, signer_account_id: a.accountId, signer_email: a.email, signer_name: a.name, user_signature_id: a.signatureId,
    });
    expect(view).toMatchObject({ status: "VALID", signer_name: a.name, signer_email: a.email, signature_url: `https://cdn.test/${a.signatureKey}` });
    expect(ResponseSignOffSchema.safeParse(JSON.parse(JSON.stringify(view))).success).toBe(true);
  });

  test("AC2: a signer without a signature signs with no signature id and no image", async () => {
    const b = await createSigner("PlannerB");
    await seedFfoUnit();

    const view = await sign(FFO, b);

    expect((await activeRows())[0]?.user_signature_id).toBeNull();
    expect(view).toMatchObject({ status: "VALID", signer_name: b.name, signature_url: null });
  });

  test("N5: the signer name falls back to the email when the account has no user row", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { slug: "staff" } });
    const account = await prisma.account.create({ data: { email: "nouser@wosg.test", password: "x", status: "ACTIVE", role_id: role.id } });
    await seedFfoUnit();

    const view = await signOff(prisma, FFO, await currentFingerprint(FFO), { id: account.id, email: account.email });

    expect(view.signer_name).toBe("nouser@wosg.test");
  });

  test("AC3: two groups of one month keep their own sign-off", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    await seedFfoUnit(1);
    const local = await createItemRm("L0", "FP_LOCAL");
    await createWorkOrder(local.id, 5);

    await sign(FFO, a);
    await sign(LOCAL, a);

    expect((await activeRows()).map((row) => row.planning_group).sort()).toEqual(["FFO", "FP_LOCAL"]);
  });

  test("AC4: a Prodev sign-off of one Projection leaves the other Projection unsigned", async () => {
    const manager = await createSigner("Manager", { signature: true });
    const component1 = await createRmItem("sg1");
    const component2 = await createRmItem("sg2");
    const { projection: p1 } = await seedProjection("Sg1", [{ key: "SG1", bom: [{ component: component1, quantity: 1 }] }]);
    const { projection: p2 } = await seedProjection("Sg2", [{ key: "SG2", bom: [{ component: component2, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: component1.id, projectionId: p1.id, quantity: 10 });
    await createProdevWorkOrder({ itemId: component2.id, projectionId: p2.id, quantity: 10 });
    const unit1: SignOffUnit = { scope: "PRODEV", projectionId: p1.id, month: LAUNCH.month, year: LAUNCH.year };
    const unit2: SignOffUnit = { scope: "PRODEV", projectionId: p2.id, month: LAUNCH.month, year: LAUNCH.year };
    await markLegacyUnits([unit1, unit2]);

    await sign(unit1, manager);

    expect((await viewSignOff(prisma, unit1)).status).toBe("VALID");
    expect((await viewSignOff(prisma, unit2)).status).toBe("UNSIGNED");
    expect((await activeRows())[0]).toMatchObject({ scope: "PRODEV", prodev_projection_id: p1.id, planning_group: null });
  });

  test("a Discontinue unit signs with neither a group nor a Projection", async () => {
    const a = await createSigner("PlannerA");
    const item = await createItemRm("D0", "FFO");
    await createWorkOrder(item.id, 5, { source: "DISCONTINUE" });

    await sign(DISCONTINUE, a);

    expect((await activeRows())[0]).toMatchObject({ scope: "DISCONTINUE", planning_group: null, prodev_projection_id: null });
  });

  // A unit without a WO is a finished legacy unit (recommendation approval BR27), never an unfinished one.
  test("AC13: a unit with no WO returns 409 RECOMMENDATION_LEGACY_CLOSED with a legacy row, 409 RECOMMENDATION_FLOW_UNIT without one, and stores nothing", async () => {
    const a = await createSigner("PlannerA");
    const newFlow: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...OTHER_MONTH };

    await expect(sign(FFO, a)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });
    await expect(sign(newFlow, a)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_FLOW_UNIT" });

    expect(await activeRows()).toHaveLength(0);
  });

  test("F2: a legacy unit whose only WO is of an excluded or deleted RM has no WO: 409 RECOMMENDATION_LEGACY_CLOSED, and it stores nothing", async () => {
    const a = await createSigner("PlannerA");
    const excluded = await createExcludedItem();
    await createWorkOrder(excluded.id, 10);
    const gone = await createItemRm("GONE2", "FP_LOCAL");
    await createWorkOrder(gone.id, 10);
    await deleteRm(gone.id);

    await expect(sign(IMPORT, a)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });
    await expect(sign(LOCAL, a)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });

    expect(await activeRows()).toHaveLength(0);
  });

  test("AC9: a sign on a valid sign-off returns 409 and the first signer stays", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const b = await createSigner("PlannerB");
    await seedFfoUnit();
    await sign(FFO, a);

    await expect(sign(FFO, b)).rejects.toMatchObject({ statusCode: 409, code: "SIGN_OFF_EXISTS" });

    expect((await activeRows()).map((row) => row.signer_email)).toEqual([a.email]);
  });

  test("AC10: two parallel signs of an unsigned unit give one sign-off and one 409", async () => {
    const a = await createSigner("PlannerA");
    const b = await createSigner("PlannerB");
    await seedFfoUnit();
    const fingerprint = await currentFingerprint(FFO);

    const results = await Promise.allSettled([signOff(prisma, FFO, fingerprint, a.actor), signOff(prisma, FFO, fingerprint, b.actor)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ statusCode: 409, code: "SIGN_OFF_EXISTS" });
    expect(await activeRows()).toHaveLength(1);
  });

  test("AC32: a sign with the fingerprint the user saw before a change returns 409 SIGN_OFF_STALE and stores nothing", async () => {
    const b = await createSigner("PlannerB");
    const [woId] = await seedFfoUnit();
    const seen = await currentFingerprint(FFO);
    await setQuantity(woId!, 999);

    await expect(sign(FFO, b, seen)).rejects.toMatchObject({ statusCode: 409, code: "SIGN_OFF_STALE" });

    expect(await prisma.recommendationSignOff.count({ where: { signer_email: b.email } })).toBe(0);
  });

  test("AC31: a sign on a stale sign-off ends the old row as REPLACED_STALE and stores the new one", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const b = await createSigner("PlannerB");
    const [woId] = await seedFfoUnit();
    await sign(FFO, a);
    await setQuantity(woId!, 999);

    const view = await sign(FFO, b);

    expect(view).toMatchObject({ status: "VALID", signer_email: b.email });
    const ended = await prisma.recommendationSignOff.findMany({ where: { signer_email: a.email } });
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ end_reason: "REPLACED_STALE", ended_by: b.email });
    expect(ended[0]?.ended_at).not.toBeNull();
    expect((await activeRows()).map((row) => row.signer_email)).toEqual([b.email]);
  });

  test("AB2: two parallel signs of a stale unit give one new sign-off and one 409", async () => {
    const a = await createSigner("PlannerA");
    const b = await createSigner("PlannerB");
    const c = await createSigner("PlannerC");
    const [woId] = await seedFfoUnit();
    await sign(FFO, a);
    await setQuantity(woId!, 999);
    const fingerprint = await currentFingerprint(FFO);

    const results = await Promise.allSettled([signOff(prisma, FFO, fingerprint, b.actor), signOff(prisma, FFO, fingerprint, c.actor)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ statusCode: 409, code: "SIGN_OFF_EXISTS" });
    expect(await activeRows()).toHaveLength(1);
    expect(await prisma.recommendationSignOff.count({ where: { end_reason: "REPLACED_STALE" } })).toBe(1);
  });
});

describe("AB3: a WO edit that commits while a sign runs", () => {
  test("the sign takes no WO lock and succeeds with the old fingerprint; after the commit the sign-off reads STALE", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const [woId] = await seedFfoUnit();
    const seen = await currentFingerprint(FFO);
    // Transaction A changes the quantity of a WO of the unit and stays open: it holds the row lock.
    const editor = await holdLock(async (tx) => {
      await tx.rMWorkOrder.update({ where: { id: woId! }, data: { quantity: new Prisma.Decimal(999), version: { increment: 1 } } });
    });

    let released = false;
    try {
      // A plain read does not wait for the row lock, so the sign finishes while A is still open.
      const view = await signOff(prisma, FFO, seen, a.actor);
      expect(view.status).toBe("VALID");
      expect(await activeRows()).toHaveLength(1);
      await editor.release();
      released = true;
    } finally {
      if (!released) await editor.release();
    }

    const after = await viewSignOff(prisma, FFO);
    expect(after).toMatchObject({ status: "STALE", signer_name: null, signature_url: null });
    expect(after.fingerprint).not.toBe(seen);
    expect(await activeRows()).toHaveLength(1);
  });
});

describe("revoke (BR7)", () => {
  test("AC11: another user revokes, the unit is unsigned, and the row stays as history", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const b = await createSigner("PlannerB");
    await seedFfoUnit();
    await sign(FFO, a);

    const view = await revokeSignOff(prisma, FFO, b.actor);

    expect(view).toMatchObject({ status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null });
    const [row] = await prisma.recommendationSignOff.findMany({ where: { signer_email: a.email } });
    expect(row).toMatchObject({ end_reason: "REVOKED", ended_by: b.email });
    expect(await activeRows()).toHaveLength(0);
    expect((await sign(FFO, b)).status).toBe("VALID");
  });

  test("revokes a stale sign-off too", async () => {
    const a = await createSigner("PlannerA");
    const [woId] = await seedFfoUnit();
    await sign(FFO, a);
    await setQuantity(woId!, 999);

    await revokeSignOff(prisma, FFO, a.actor);

    expect((await viewSignOff(prisma, FFO)).status).toBe("UNSIGNED");
  });

  test("AC12 and AB2: a revoke of an unsigned unit, and its replay, return 404 and end nothing twice", async () => {
    const a = await createSigner("PlannerA");
    await seedFfoUnit();
    await expect(revokeSignOff(prisma, FFO, a.actor)).rejects.toMatchObject({ statusCode: 404 });
    await sign(FFO, a);
    await revokeSignOff(prisma, FFO, a.actor);

    await expect(revokeSignOff(prisma, FFO, a.actor)).rejects.toMatchObject({ statusCode: 404 });

    expect(await prisma.recommendationSignOff.count({ where: { end_reason: "REVOKED" } })).toBe(1);
  });
});

describe("view (BR5, BR9, BR10)", () => {
  test("an unsigned unit shows UNSIGNED with the current fingerprint (AC18)", async () => {
    await seedFfoUnit();

    const view = await viewSignOff(prisma, FFO);

    expect(view).toMatchObject({ status: "UNSIGNED", signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [] });
    expect(view.fingerprint).toBe(await currentFingerprint(FFO));
  });

  test("AC14: a WO change makes the sign-off STALE with no signer; the old quantity makes it VALID again", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const [woId] = await seedFfoUnit();
    await sign(FFO, a);
    const signed = (await viewSignOff(prisma, FFO)).fingerprint;
    const original = (await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woId! } })).quantity.toNumber();

    await setQuantity(woId!, 999);
    const stale = await viewSignOff(prisma, FFO);
    await setQuantity(woId!, original);
    const restored = await viewSignOff(prisma, FFO);

    expect(stale).toMatchObject({ status: "STALE", signer_name: null, signer_email: null, signature_url: null, signed_at: null });
    expect(stale.fingerprint).not.toBe(signed);
    expect(restored).toMatchObject({ status: "VALID", signer_email: a.email });
  });

  test("AC16: an approval keeps the sign-off VALID and shows the approver", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const c = await createSigner("ApproverC", { signature: true });
    const [woId] = await seedFfoUnit();
    await sign(FFO, a);

    await approve(woId!, c);
    const view = await viewSignOff(prisma, FFO);

    expect(view.status).toBe("VALID");
    expect(view.approvers.map((approver) => approver.email)).toEqual([c.email]);
  });

  test("AC7: a later upload of the signer does not change the stored image", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    await seedFfoUnit();
    await sign(FFO, a);

    await uploadSignature(a, "signatures/new-s2.webp");

    expect((await viewSignOff(prisma, FFO)).signature_url).toBe(`https://cdn.test/${a.signatureKey}`);
  });

  test("BR5: deleting the signature of the signer keeps the stored image", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    await seedFfoUnit();
    await sign(FFO, a);

    await deleteSignature(a);

    expect((await viewSignOff(prisma, FFO)).signature_url).toBe(`https://cdn.test/${a.signatureKey}`);
  });
});

describe("approvers (BR10, BR14, BR15)", () => {
  test("AC24 and AC33: one approver per account, the latest approval each, with name, image, and time", async () => {
    const c = await createSigner("ApproverC", { signature: true });
    const d = await createSigner("ApproverD");
    const ids = await seedFfoUnit(4);
    const first = await approve(ids[0]!, c);
    await Bun.sleep(5);
    const latest = await approve(ids[1]!, c);
    await approve(ids[2]!, c);
    const dApproval = await approve(ids[3]!, d);
    await prisma.rMWorkOrder.update({ where: { id: ids[2]! }, data: { approved_at: first.approved_at } });
    await prisma.rMWorkOrder.update({ where: { id: ids[1]! }, data: { approved_at: new Date(latest.approved_at!.getTime() + 60_000) } });

    const approvers = await loadApprovers(prisma, ids);

    expect(approvers).toHaveLength(2);
    const forC = approvers.find((approver) => approver.email === c.email)!;
    expect(forC).toMatchObject({ name: c.name, signature_url: `https://cdn.test/${c.signatureKey}` });
    expect(forC.approved_at.getTime()).toBe(latest.approved_at!.getTime() + 60_000);
    expect(approvers.find((approver) => approver.email === d.email)).toMatchObject({ name: d.name, signature_url: null });
    expect(approvers.find((approver) => approver.email === d.email)?.approved_at.getTime()).toBe(dApproval.approved_at!.getTime());
  });

  test("AC25: DRAFT WOs give no approver", async () => {
    const ids = await seedFfoUnit(2);

    expect(await loadApprovers(prisma, ids)).toEqual([]);
  });

  test("AC23 and BR14: a WO approved before the release has no snapshot; the name comes from the user, then the email", async () => {
    const c = await createSigner("ApproverC", { signature: true });
    const ids = await seedFfoUnit(2);
    await prisma.rMWorkOrder.update({ where: { id: ids[0]! }, data: { status: "APPROVED", approved_by: c.email, approved_at: new Date() } });
    await prisma.rMWorkOrder.update({ where: { id: ids[1]! }, data: { status: "APPROVED", approved_by: "gone@wosg.test", approved_at: new Date() } });

    const approvers = await loadApprovers(prisma, ids);

    expect(approvers.find((approver) => approver.email === c.email)).toMatchObject({ name: c.name, signature_url: null });
    expect(approvers.find((approver) => approver.email === "gone@wosg.test")).toMatchObject({ name: "gone@wosg.test", signature_url: null });
  });

  test("AC8: a deleted signature of the approver still shows the stored image", async () => {
    const c = await createSigner("ApproverC", { signature: true });
    const ids = await seedFfoUnit(1);
    await approve(ids[0]!, c);

    await deleteSignature(c);

    expect((await loadApprovers(prisma, ids))[0]?.signature_url).toBe(`https://cdn.test/${c.signatureKey}`);
  });

  test("an empty id list gives no approver and no query error", async () => {
    expect(await loadApprovers(prisma, [])).toEqual([]);
  });
});
