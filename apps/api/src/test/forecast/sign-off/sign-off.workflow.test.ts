import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import {
  computeUnitStage, findLegacyWorkOrderIds, lockUnits, resolveWorkOrderUnits,
} from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { approverRevoke, approverSignOff, type ApproverActor } from "../../../modules/application/forecast/internal/sign-off/sign-off.approver.shared.js";
import { revokeSignOff, signOff, viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { ResponseSignOffSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, setQuantity } from "./sign-off.fixtures.js";

// L1-R2-F1 (N9): a new "Tambah ke PO" request answers 503 before the release, so these tests run in the released state.
useApprovalRelease();

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// Workflow change (2026-11-24): stages, approver sign-off, revoke guards, lock helper, legacy helper (BR21-BR27, BR30).
const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
// A PO allocation of 40 on the WO, written through the Draft PO create (the removed "Tambah ke PO" path wrote it the same way).
const allocateTo = async (itemId: string, supplierSlug: string, workOrderId: number, actor: RequestUser) => {
  const unitId = (await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { unit_id: true } })).unit_id;
  return createDraft({
    supplier_slug: supplierSlug, po_date: new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, 15)),
    items: [{ item_id: itemId, unit_id: unitId, ordered_qty: 40, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 40 }] }],
  }, actor, undefined, actor.email);
};
const KEY = { fragrance: "purchase:po:fragrance:candidate-approve", local: "purchase:po:local:candidate-approve", import: "purchase:po:import:candidate-approve" };

// The old sign-off functions work only for an unfinished legacy unit (recommendation approval BR20, BR27): FFO and
// FP_LOCAL are legacy units, and no test allocates a WO in full.
beforeEach(async () => {
  await cleanupSignOff();
  await markLegacyUnits([FFO, LOCAL]);
});
afterAll(cleanupSignOff);

const fingerprintOf = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;
const makerSign = async (unit: SignOffUnit, signer: { actor: { id: string; email: string } }) => signOff(prisma, unit, await fingerprintOf(unit), signer.actor);
const approverActor = (signer: { actor: { id: string; email: string } }, perms: string[], is_system = false): ApproverActor => ({ ...signer.actor, perms, is_system });
const approverSign = async (unit: SignOffUnit, signer: { actor: { id: string; email: string } }, perms: string[], fingerprint?: string) =>
  approverSignOff(prisma, unit, fingerprint ?? (await fingerprintOf(unit)), approverActor(signer, perms));
const activeRows = (role: "MAKER" | "APPROVER") => prisma.recommendationSignOff.findMany({ where: { ended_at: null, role, signer_email: { endsWith: "@wosg.test" } } });

/** Two WOs in the FFO unit; `approved` of them are APPROVED. */
async function seedUnit(approver: Awaited<ReturnType<typeof createSigner>>, approved = 2, kind: "FFO" | "FP_LOCAL" = "FFO") {
  const wos = [];
  for (let i = 0; i < 2; i += 1) {
    const rm = await createItemRm(`W${kind}${i}`, kind);
    const wo = await createWorkOrder(rm.id, 10 + i);
    wos.push(i < approved ? await approve(wo.id, approver) : wo);
  }
  return wos;
}

describe("stage (BR21, A8)", () => {
  // The old stages DRAFT, DIAJUKAN, DIRILIS answer a legacy unit only (recommendation approval BR20, T10).
  beforeEach(async () => {
    await markLegacyUnits([FFO]);
  });

  test("DRAFT without a maker row, DIAJUKAN after the maker sign, DIRILIS after the approver sign", async () => {
    const maker = await createSigner("MakerA", { signature: true });
    const approver = await createSigner("ApproverC", { signature: true });
    await seedUnit(approver);

    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DRAFT");
    await makerSign(FFO, maker);
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DIAJUKAN");
    await approverSign(FFO, approver, [KEY.fragrance]);
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DIRILIS");
  });

  test("A8: a stale maker sign-off is DRAFT, and it is DIAJUKAN again when the content returns", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    const [first] = await seedUnit(approver, 0);
    await makerSign(FFO, maker);

    await setQuantity(first!.id, 99);
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DRAFT");
    await setQuantity(first!.id, Number(first!.quantity));
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DIAJUKAN");
  });

  test("the view carries stage, approver_sign_off, and all_approved, and parses with the shared schema", async () => {
    const maker = await createSigner("MakerA", { signature: true });
    const approver = await createSigner("ApproverC", { signature: true });
    const [first] = await seedUnit(approver, 1);

    expect(await viewSignOff(prisma, FFO)).toMatchObject({ stage: "DRAFT", approver_sign_off: null, all_approved: false });
    await makerSign(FFO, maker);
    await approve(first!.id, approver);
    const wos = await prisma.rMWorkOrder.findMany({ where: { item: { sku: { startsWith: "WOSG-WFFO" } } } });
    for (const wo of wos) await approve(wo.id, approver);
    expect(await viewSignOff(prisma, FFO)).toMatchObject({ stage: "DIAJUKAN", approver_sign_off: null, all_approved: true });

    await approverSign(FFO, approver, [KEY.fragrance]);
    const view = await viewSignOff(prisma, FFO);
    expect(view).toMatchObject({ stage: "DIRILIS", approver_sign_off: { signer_name: approver.name, signature_url: `https://cdn.test/${approver.signatureKey}` } });
    expect(ResponseSignOffSchema.safeParse(JSON.parse(JSON.stringify(view))).success).toBe(true);
  });
});

describe("approver sign (BR26)", () => {
  test("stores the approver snapshot and the maker fingerprint on an APPROVER row", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC", { signature: true });
    await seedUnit(approver);
    await makerSign(FFO, maker);

    await approverSign(FFO, approver, [KEY.fragrance]);

    const [row] = await activeRows("APPROVER");
    expect(row).toMatchObject({
      scope: "RM_GROUP", planning_group: "FFO", signer_account_id: approver.accountId, signer_email: approver.email,
      signer_name: approver.name, user_signature_id: approver.signatureId, fingerprint: await fingerprintOf(FFO),
    });
    expect(await activeRows("MAKER")).toHaveLength(1);
  });

  test("AC39-like: a DRAFT unit gives 422 RECOMMENDATION_NOT_SUBMITTED", async () => {
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);

    await expect(approverSign(FFO, approver, [KEY.fragrance])).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_SUBMITTED" });
    expect(await activeRows("APPROVER")).toHaveLength(0);
  });

  test("a body fingerprint that differs from the maker fingerprint gives 409 SIGN_OFF_STALE", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);
    await makerSign(FFO, maker);

    await expect(approverSign(FFO, approver, [KEY.fragrance], "0".repeat(64))).rejects.toMatchObject({ statusCode: 409, code: "SIGN_OFF_STALE" });
  });

  test("AC43: a WO that is not APPROVED gives 422 RECOMMENDATION_NOT_ALL_APPROVED, then the sign succeeds", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    const wos = await seedUnit(approver, 1);
    await makerSign(FFO, maker);

    await expect(approverSign(FFO, approver, [KEY.fragrance])).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_ALL_APPROVED" });
    await approve(wos[1]!.id, approver);
    await approverSign(FFO, approver, [KEY.fragrance]);
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DIRILIS");
  });

  test("a second approver sign gives 409 APPROVER_SIGN_OFF_EXISTS", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);
    await makerSign(FFO, maker);
    await approverSign(FFO, approver, [KEY.fragrance]);

    await expect(approverSign(FFO, approver, [KEY.fragrance])).rejects.toMatchObject({ statusCode: 409, code: "APPROVER_SIGN_OFF_EXISTS" });
    expect(await activeRows("APPROVER")).toHaveLength(1);
  });

  test("AC44: the key must match the RM group (A6): local key for FP_LOCAL, any key for Prodev and Discontinue", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);
    await makerSign(FFO, maker);

    await expect(approverSign(FFO, approver, [KEY.local])).rejects.toMatchObject({ statusCode: 403 });
    await expect(approverSign(FFO, approver, [])).rejects.toMatchObject({ statusCode: 403 });
    expect(await activeRows("APPROVER")).toHaveLength(0);

    await seedUnit(approver, 2, "FP_LOCAL");
    await makerSign(LOCAL, maker);
    await approverSign(LOCAL, approver, [KEY.local]);
    expect(await activeRows("APPROVER")).toHaveLength(1);
  });

  test("a maker re-sign after a stale content ends the approver row (no DIRILIS under a replaced maker row)", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    const wos = await seedUnit(approver);
    await makerSign(FFO, maker);
    await approverSign(FFO, approver, [KEY.fragrance]);

    await setQuantity(wos[0]!.id, 77);
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DRAFT");
    await makerSign(FFO, maker);

    expect(await activeRows("APPROVER")).toHaveLength(0);
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DIAJUKAN");
  });
});

describe("approver revoke (BR27) and maker revoke (BR23)", () => {
  test("AC42: the maker revoke gives 409 RECOMMENDATION_RELEASED while an approver row is active", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);
    await makerSign(FFO, maker);
    await approverSign(FFO, approver, [KEY.fragrance]);

    await expect(revokeSignOff(prisma, FFO, maker.actor)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_RELEASED" });
    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DIRILIS");
  });

  test("the approver revoke ends the approver row and the stage is DIAJUKAN; no active row gives 404", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);
    await makerSign(FFO, maker);
    await approverSign(FFO, approver, [KEY.fragrance]);

    await approverRevoke(prisma, FFO, approverActor(approver, [KEY.fragrance]));

    expect((await computeUnitStage(prisma, FFO)).stage).toBe("DIAJUKAN");
    const ended = await prisma.recommendationSignOff.findFirstOrThrow({ where: { role: "APPROVER", signer_email: approver.email } });
    expect(ended).toMatchObject({ end_reason: "REVOKED", ended_by: approver.email });
    await expect(approverRevoke(prisma, FFO, approverActor(approver, [KEY.fragrance]))).rejects.toMatchObject({ statusCode: 404 });
  });

  test("the approver revoke needs the key of the group (403)", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);
    await makerSign(FFO, maker);
    await approverSign(FFO, approver, [KEY.fragrance]);

    await expect(approverRevoke(prisma, FFO, approverActor(approver, [KEY.import]))).rejects.toMatchObject({ statusCode: 403 });
  });

  test("AC45: 409 RECOMMENDATION_HAS_PO while a WO of the unit has a PO allocation", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    // "Tambah ke PO" takes item Work Orders only (BR4, T12): the allocation is on an item Work Order of the FP_LOCAL unit.
    const rm = await createItemRm("HASPO", "FP_LOCAL");
    const wo = await approve((await createWorkOrder(rm.id, 100)).id, approver);
    await makerSign(LOCAL, maker);
    await approverSign(LOCAL, approver, [KEY.local]);
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } });
    const system: RequestUser = { id: "system", role: "staff", perms: [], email: "wosg.po@wosg.test", is_system: true };
    await allocateTo(rm.id, link.supplier.slug, wo.id, system);

    await expect(approverRevoke(prisma, LOCAL, approverActor(approver, [KEY.local]))).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_HAS_PO" });
    expect((await computeUnitStage(prisma, LOCAL)).stage).toBe("DIRILIS");
  });
});

describe("held-lock races (AB9, AB11 core)", () => {
  async function released() {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    await seedUnit(approver);
    await makerSign(FFO, maker);
    return { maker, approver };
  }

  test("AB9: maker revoke and approver sign on one unit: one wins, never DIRILIS without a valid maker row", async () => {
    const { maker, approver } = await released();
    const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
    const settle = <T>(promise: Promise<T>) => promise.then(() => "ok", (error: { statusCode?: number }) => `err${error.statusCode}`);
    const revoke = settle(revokeSignOff(prisma, FFO, maker.actor));
    const sign = settle(approverSign(FFO, approver, [KEY.fragrance]));
    await waitForLockWaiters(2);
    await hold.release();
    const results = [await revoke, await sign];

    const stage = (await computeUnitStage(prisma, FFO)).stage;
    if (results[0] === "ok") {
      expect(results[1]).toBe("err422");
      expect(stage).toBe("DRAFT");
      expect(await activeRows("APPROVER")).toHaveLength(0);
    } else {
      expect(results).toEqual(["err409", "ok"]);
      expect(stage).toBe("DIRILIS");
      expect(await activeRows("MAKER")).toHaveLength(1);
    }
  });

  test("a SHARED unit lock waits for an EXCLUSIVE holder and runs beside another SHARED holder", async () => {
    const exclusive = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
    let sharedDone = false;
    const waiting = prisma.$transaction(async (tx) => { await lockUnits(tx, [FFO], "SHARED"); sharedDone = true; });
    await waitForLockWaiters(1);
    expect(sharedDone).toBe(false);
    await exclusive.release();
    await waiting;
    expect(sharedDone).toBe(true);

    const first = await holdLock((tx) => lockUnits(tx, [FFO], "SHARED"));
    await prisma.$transaction((tx) => lockUnits(tx, [FFO, LOCAL], "SHARED"));
    await first.release();
  });
});

describe("unit of a Work Order", () => {
  test("a General WO resolves to the RM group of its RM, a Discontinue WO to the month", async () => {
    const approver = await createSigner("ApproverC");
    const [wo] = await seedUnit(approver, 0);
    const discontinue = await createWorkOrder((await createItemRm("DISC", "FFO")).id, 5, { source: "DISCONTINUE" });

    const units = await resolveWorkOrderUnits(prisma, [wo!, discontinue]);

    expect(units.get(wo!.id)).toEqual(FFO);
    expect(units.get(discontinue.id)).toEqual({ scope: "DISCONTINUE", ...PERIOD });
  });
});

describe("legacy Work Orders (BR30)", () => {
  const releasedAt = async () => (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;

  test("a WO approved before released_at is legacy, one approved after is not, a DRAFT WO is not", async () => {
    const approver = await createSigner("ApproverC");
    const released = await releasedAt();
    const rmOld = await createItemRm("LEGOLD", "FFO");
    const rmNew = await createItemRm("LEGNEW", "FFO");
    const rmDraft = await createItemRm("LEGDRAFT", "FFO");
    const old = await approve((await createWorkOrder(rmOld.id, 1)).id, approver);
    await prisma.rMWorkOrder.update({ where: { id: old.id }, data: { approved_at: new Date(released.getTime() - 86_400_000) } });
    const fresh = await approve((await createWorkOrder(rmNew.id, 1)).id, approver);
    const draft = await createWorkOrder(rmDraft.id, 1);

    const legacy = await findLegacyWorkOrderIds(prisma, [old.id, fresh.id, draft.id]);

    expect([...legacy]).toEqual([old.id]);
  });

  test("a WO with a PO allocation created before released_at is legacy", async () => {
    const maker = await createSigner("MakerA");
    const approver = await createSigner("ApproverC");
    const rm = await createItemRm("LEGPO", "FP_LOCAL");
    const wo = await approve((await createWorkOrder(rm.id, 100)).id, approver);
    await makerSign(LOCAL, maker);
    await approverSign(LOCAL, approver, [KEY.local]);
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } });
    const system: RequestUser = { id: "system", role: "staff", perms: [], email: "wosg.po@wosg.test", is_system: true };
    await allocateTo(rm.id, link.supplier.slug, wo.id, system);
    expect((await findLegacyWorkOrderIds(prisma, [wo.id])).size).toBe(0);

    const original = await releasedAt();
    await prisma.recommendationReleaseSetting.update({ where: { id: 1 }, data: { released_at: new Date(Date.now() + 3_600_000) } });
    try {
      expect([...(await findLegacyWorkOrderIds(prisma, [wo.id]))]).toEqual([wo.id]);
    } finally {
      await prisma.recommendationReleaseSetting.update({ where: { id: 1 }, data: { released_at: original } });
    }
  });
});
