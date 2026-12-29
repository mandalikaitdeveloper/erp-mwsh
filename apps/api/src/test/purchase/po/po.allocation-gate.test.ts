import { afterAll, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import * as s3Lib from "../../../lib/s3.js";
import { approverRevoke } from "../../../modules/application/forecast/internal/sign-off/sign-off.approver.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { createDraft, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, markLegacyUnitsOf, releaseUnitsOf, submitUnitsOf, withdrawUnitsOf,
} from "../../forecast/sign-off/sign-off.fixtures.js";
import { unitShape } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { itemPlanningFixture } from "../../forecast/rm/fixtures/item-planning.fixture.js";

// L1-R2-F1 (N9): a new "Tambah ke PO" request answers 503 before the release, so these tests run in the released state.
useApprovalRelease();

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

// BR28, BR30, AB7, AB11: every PO allocation writer (draft create, draft replace) needs a DIRILIS
// unit or a legacy WO; else 422 RECOMMENDATION_NOT_RELEASED and no allocation row. These cases hold legacy units
// (recommendation approval BR20): a unit without a legacy row is a new-flow unit (T14 block below).
const EMAIL = "wosg.alloc@wosg.test";
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const system: RequestUser = { id: "system", role: "staff", perms: [], email: EMAIL, is_system: true };
let writeToken = "";

beforeAll(async () => {
  writeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:write"], is_system: false, email: EMAIL });
});
beforeEach(cleanupSignOff);
afterAll(cleanupSignOff);

/** An APPROVED WO of an RM with a preferred local supplier. */
async function approvedWorkOrder(suffix: string, period: { month: number; year: number } = PERIOD) {
  const approver = await createSigner(`Alloc${suffix}`, { signature: true });
  const rm = await createItemRm(suffix, "FP_LOCAL");
  const wo = await approve((await createWorkOrder(rm.id, 100, { period })).id, approver);
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } });
  return { rm, wo, supplierSlug: link.supplier.slug };
}

const allocations = (woId: number) => prisma.pOWorkOrderAllocation.count({ where: { work_order_id: woId } });

// BR2 (T7): a Work Order-backed PO keeps the WO month, and these fixtures work in PERIOD.
const periodDate = (day: number) => new Date(Date.UTC(PERIOD.year, PERIOD.month - 1, day));
// The line unit is the item unit (T9): `unit_id` of the item row.
const unitOf = async (itemId: string): Promise<number> => (await prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { unit_id: true } })).unit_id;
const draftBody = (supplierSlug: string, rm: { id: string }, unitId: number, woId: number) => ({
  supplier_slug: supplierSlug, po_date: periodDate(15),
  items: [{ item_id: rm.id, unit_id: unitId, ordered_qty: 30, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: woId, allocated_qty: 30 }] }],
});

// The Draft PO create is the allocation writer that the removed "Tambah ke PO" route used (BR14); these cases keep its gate proofs.
describe("draft create through the allocation gate (AC46)", () => {
  /** A create of 30 allocated to the WO, as the removed add-to-draft path wrote it. */
  const allocate = async (rm: { id: string }, wo: { id: number }, supplierSlug: string) =>
    createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, undefined, EMAIL);

  test("a DRAFT unit gives 422 RECOMMENDATION_NOT_RELEASED and writes no allocation", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL1");
    await markLegacyUnitsOf([wo.id]);

    await expect(allocate(rm, wo, supplierSlug)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_RELEASED" });

    expect(await allocations(wo.id)).toBe(0);
  });

  test("a DIAJUKAN unit gives 422; a DIRILIS unit allocates", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL2");
    await submitUnitsOf([wo.id]);
    await expect(allocate(rm, wo, supplierSlug)).rejects.toMatchObject({ code: "RECOMMENDATION_NOT_RELEASED" });

    await releaseUnitsOf([wo.id]);
    const data = await allocate(rm, wo, supplierSlug);

    expect(data.slug).toBeTruthy();
    expect(await allocations(wo.id)).toBe(1);
  });

  test("AB7 by route: a draft create of a non-released WO returns 422 and no allocation row is written", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL3");
    await markLegacyUnitsOf([wo.id]);

    const res = await app.request("/api/app/purchase/po", {
      method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${writeToken}` },
      body: JSON.stringify({ ...draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), idempotency_key: randomUUID() }),
    });

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_NOT_RELEASED" });
    expect(await allocations(wo.id)).toBe(0);
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);
  });

  test("AC48 (BR30): a legacy WO allocates in a DRAFT unit", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL4");
    await markLegacyUnitsOf([wo.id]);
    const released = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { approved_at: new Date(released.getTime() - 86_400_000) } });

    await allocate(rm, wo, supplierSlug);

    expect(await allocations(wo.id)).toBe(1);
  });

  // Moved from candidates.allocation-gate.test.ts (P4-R4-F1): the replace is the merge of the removed add-to-draft.
  test("P4-R4-F1: a draft that holds the allocation of a finished legacy WO A takes the allocation of an unfinished legacy WO B", async () => {
    const approver = await createSigner("AllocGateA", { signature: true });
    const rm = await createItemRm("AL9", "FP_LOCAL");
    const supplierSlug = (await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { slug: true } } } })).supplier.slug;
    const unitId = await unitOf(rm.id);
    // A: a Discontinue WO of 30 (its own legacy unit). B: a General WO of 100 of the same item (the FP_LOCAL legacy unit).
    const a = await approve((await createWorkOrder(rm.id, 30, { source: "DISCONTINUE" })).id, approver);
    const b = await approve((await createWorkOrder(rm.id, 100)).id, approver);
    await releaseUnitsOf([a.id, b.id]);
    // The draft allocates the whole of A: the Discontinue legacy unit is finished (BR27).
    const first = await createDraft(draftBody(supplierSlug, rm, unitId, a.id), system, undefined, EMAIL);
    const body = {
      supplier_slug: supplierSlug, po_date: periodDate(15), expected_version: first.version,
      items: [{ item_id: rm.id, unit_id: unitId, ordered_qty: 70, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: a.id, allocated_qty: 30 }, { work_order_id: b.id, allocated_qty: 40 }] }],
    };

    const second = await replaceDraft(first.slug, body, system, undefined, EMAIL);

    expect(second.slug).toBe(first.slug);
    expect((await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: a.id } })).map((row) => Number(row.allocated_qty))).toEqual([30]);
    expect((await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: b.id } })).map((row) => Number(row.allocated_qty))).toEqual([40]);
  });
});

describe("draft create and replace (AC46, AB7)", () => {
  test("draft create with a non-released WO gives 422 and no PO row; DIRILIS creates it", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL5");
    await markLegacyUnitsOf([wo.id]);

    await expect(createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, undefined, EMAIL)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_RELEASED" });
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);

    await releaseUnitsOf([wo.id]);
    const draft = await createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, undefined, EMAIL);
    expect(draft.slug).toBeTruthy();
    expect(await allocations(wo.id)).toBe(1);
  });

  test("draft replace that adds a WO of a DRAFT unit gives 422 and the draft keeps its allocation", async () => {
    const first = await approvedWorkOrder("AL6");
    await releaseUnitsOf([first.wo.id]);
    const draft = await createDraft(draftBody(first.supplierSlug, first.rm, await unitOf(first.rm.id), first.wo.id), system, undefined, EMAIL);
    const second = await prisma.rMWorkOrder.create({ data: { item_id: first.rm.id, item_type: "RM", month: 9, year: PERIOD.year, quantity: 50, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL } });
    await markLegacyUnitsOf([second.id]);
    const body = {
      supplier_slug: first.supplierSlug, po_date: periodDate(15), expected_version: draft.version,
      items: [{ item_id: first.rm.id, unit_id: await unitOf(first.rm.id), ordered_qty: 80, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: first.wo.id, allocated_qty: 30 }, { work_order_id: second.id, allocated_qty: 50 }] }],
    };

    await expect(replaceDraft(draft.slug, body, system, undefined, EMAIL)).rejects.toMatchObject({ statusCode: 422, code: "RECOMMENDATION_NOT_RELEASED" });

    expect(await allocations(first.wo.id)).toBe(1);
    expect(await allocations(second.id)).toBe(0);
  });
});

describe("AB11: allocation against approver revoke", () => {
  // The revoke is a write: it needs the release, which the file-level `useApprovalRelease()` holds (L1-R2-F1, BR20, N19).
  test("an allocation that waits for a running revoke sees the unit DIAJUKAN and fails with 422", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("AL7");
    await releaseUnitsOf([wo.id]);
    const hold = await holdLock(async (tx) => {
      await lockUnits(tx, [LOCAL], "EXCLUSIVE");
      await tx.recommendationSignOff.updateMany({ where: { scope: "RM_GROUP", planning_group: "FP_LOCAL", ...PERIOD, role: "APPROVER", ended_at: null }, data: { ended_at: new Date(), ended_by: EMAIL, end_reason: "REVOKED" } });
    });
    const outcome = createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, undefined, EMAIL).then(() => "ok", (error: { code?: string }) => error.code);
    await waitForLockWaiters(1);

    await hold.release();

    expect(await outcome).toBe("RECOMMENDATION_NOT_RELEASED");
    expect(await allocations(wo.id)).toBe(0);
  });

  test("a revoke waits for a running allocation (SHARED unit lock) and then ends the approver row", async () => {
    const { wo } = await approvedWorkOrder("AL8");
    await releaseUnitsOf([wo.id]);
    const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "SHARED"));
    const revoker = { id: TEST_STAFF_ID, email: EMAIL, perms: ["purchase:po:local:candidate-approve"], is_system: false };
    const outcome = approverRevoke(prisma, LOCAL, revoker).then(() => "ok", (error: { code?: string }) => error.code ?? "error");
    await waitForLockWaiters(1);

    await hold.release();

    expect(await outcome).toBe("ok");
    await withdrawUnitsOf([wo.id]);
  });
});

// T14 (recommendation approval be-basis): the allocation gate seam (README BR20, BR27, BR28, AC45; api.md → Changed
// behavior). The gate gets the request allocations and the stored allocations of the draft. Its target set is each new
// or raised allocation, keyed by line (item and unit) and WO, plus every allocation of a WO whose request total is above
// its stored total. Only the targets meet the closure guard (T13) and the stage check; a kept allocation passes.
describe("T14: the allocation gate seam", () => {
  const FLOW_UNIT = { statusCode: 409, code: "RECOMMENDATION_FLOW_UNIT" };
  // The same prefix as the sign-off item fixture, so `cleanupSignOff` removes the conversion and its units.
  const conversions = itemPlanningFixture("WOSG-");
  type Line = { unitId: number; orderedQty: number; allocations: Array<{ workOrderId: number; qty: number }> };
  const draftOf = (supplierSlug: string, itemId: string, lines: Line[]) => ({
    supplier_slug: supplierSlug, po_date: periodDate(15),
    items: lines.map((line) => ({
      item_id: itemId, unit_id: line.unitId, ordered_qty: line.orderedQty, manual_qty: 0, unit_price: 1000,
      allocations: line.allocations.map((allocation) => ({ work_order_id: allocation.workOrderId, allocated_qty: allocation.qty })),
    })),
  });
  const replaceOf = (supplierSlug: string, itemId: string, version: number, lines: Line[]) => ({ ...draftOf(supplierSlug, itemId, lines), expected_version: version });
  /** The stored allocations of a draft, by line unit and WO, in a stable order. */
  const storedRows = async (slug: string) => (await prisma.pOWorkOrderAllocation.findMany({
    where: { po_item: { po: { slug } } },
    select: { work_order_id: true, allocated_qty: true, po_item: { select: { unit_id: true } } },
    orderBy: [{ po_item: { unit_id: "asc" } }, { work_order_id: "asc" }],
  })).map((row) => [row.po_item.unit_id, row.work_order_id, Number(row.allocated_qty)]);
  /** A candidate hook that records whether it ran. */
  const recordingHooks = () => {
    const calls: string[] = [];
    return { calls, hooks: { assert: async () => { calls.push("assert"); }, afterWrite: async () => { calls.push("afterWrite"); } } };
  };
  /** Drops the legacy row of the FP_LOCAL unit of PERIOD: from now on it is a new-flow unit (README BR20). */
  const toNewFlow = () => prisma.recommendationLegacyUnit.deleteMany({ where: unitShape(LOCAL) });
  /** 1 BOX = 5 KG on the item of the WO (KG is the item unit), so the item can sit on two lines of different units. */
  async function withBox(itemId: string) {
    const conversion = await conversions.createConversion(`BOX${itemId.slice(0, 6)}`, "KG", [["KG", 5, "BOX", 1]]);
    await prisma.item.update({ where: { id: itemId }, data: { unit_conversion_id: conversion.conversionId } });
    return { kg: conversion.units.KG!, box: conversion.units.BOX! };
  }

  test("create: a new allocation of a new-flow WO answers 409 RECOMMENDATION_FLOW_UNIT before the candidate hook runs, and writes nothing", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("TG1");
    const { calls, hooks } = recordingHooks();

    await expect(createDraft(draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), system, hooks, EMAIL)).rejects.toMatchObject(FLOW_UNIT);

    expect(calls).toEqual([]);
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);
  });

  test("replace: an added allocation of a new-flow WO answers 409 RECOMMENDATION_FLOW_UNIT before the candidate hook runs; the draft keeps its rows", async () => {
    const first = await approvedWorkOrder("TG2");
    await releaseUnitsOf([first.wo.id]);
    const unitId = await unitOf(first.rm.id);
    const draft = await createDraft(draftBody(first.supplierSlug, first.rm, unitId, first.wo.id), system, undefined, EMAIL);
    // A WO of another month: its unit has no legacy row, so it is a new-flow unit.
    const second = await prisma.rMWorkOrder.create({ data: { item_id: first.rm.id, item_type: "RM", month: 9, year: PERIOD.year, quantity: 50, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL } });
    const before = await storedRows(draft.slug);
    const { calls, hooks } = recordingHooks();
    const body = replaceOf(first.supplierSlug, first.rm.id, draft.version, [{ unitId, orderedQty: 80, allocations: [{ workOrderId: first.wo.id, qty: 30 }, { workOrderId: second.id, qty: 50 }] }]);

    await expect(replaceDraft(draft.slug, body, system, hooks, EMAIL)).rejects.toMatchObject(FLOW_UNIT);

    expect(calls).toEqual([]);
    expect(await storedRows(draft.slug)).toEqual(before);
  });

  test("replace: keeping a new-flow allocation unchanged passes the gate; raising it answers 409 RECOMMENDATION_FLOW_UNIT", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("TG3");
    await releaseUnitsOf([wo.id]);
    const unitId = await unitOf(rm.id);
    const draft = await createDraft(draftBody(supplierSlug, rm, unitId, wo.id), system, undefined, EMAIL);
    await toNewFlow();

    const kept = await replaceDraft(draft.slug, replaceOf(supplierSlug, rm.id, draft.version, [{ unitId, orderedQty: 30, allocations: [{ workOrderId: wo.id, qty: 30 }] }]), system, undefined, EMAIL);
    expect(await storedRows(draft.slug)).toEqual([[unitId, wo.id, 30]]);

    const raise = replaceOf(supplierSlug, rm.id, kept.version, [{ unitId, orderedQty: 40, allocations: [{ workOrderId: wo.id, qty: 40 }] }]);
    await expect(replaceDraft(draft.slug, raise, system, undefined, EMAIL)).rejects.toMatchObject(FLOW_UNIT);
    expect(await storedRows(draft.slug)).toEqual([[unitId, wo.id, 30]]);
  });

  test("PI1: keeping 30 KG of new-flow WO A on line L1 and adding 30 KG of WO A on a new BOX line L2 answers 409; the draft rows stay", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("TG4");
    const units = await withBox(rm.id);
    await releaseUnitsOf([wo.id]);
    const draft = await createDraft(draftOf(supplierSlug, rm.id, [{ unitId: units.kg, orderedQty: 30, allocations: [{ workOrderId: wo.id, qty: 30 }] }]), system, undefined, EMAIL);
    await toNewFlow();
    const before = await storedRows(draft.slug);

    const body = replaceOf(supplierSlug, rm.id, draft.version, [
      { unitId: units.kg, orderedQty: 30, allocations: [{ workOrderId: wo.id, qty: 30 }] },
      { unitId: units.box, orderedQty: 6, allocations: [{ workOrderId: wo.id, qty: 30 }] },
    ]);

    await expect(replaceDraft(draft.slug, body, system, undefined, EMAIL)).rejects.toMatchObject(FLOW_UNIT);
    expect(before).toEqual([[units.kg, wo.id, 30]]);
    expect(await storedRows(draft.slug)).toEqual(before);
  });

  test("PI1: moving quantity between two lines of new-flow WO A (10 + 5 → 6 + 9, the same total) answers 409; the draft rows stay", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("TG5");
    const units = await withBox(rm.id);
    await releaseUnitsOf([wo.id]);
    const draft = await createDraft(draftOf(supplierSlug, rm.id, [
      { unitId: units.kg, orderedQty: 10, allocations: [{ workOrderId: wo.id, qty: 10 }] },
      { unitId: units.box, orderedQty: 1, allocations: [{ workOrderId: wo.id, qty: 5 }] },
    ]), system, undefined, EMAIL);
    await toNewFlow();
    const before = await storedRows(draft.slug);

    const body = replaceOf(supplierSlug, rm.id, draft.version, [
      { unitId: units.kg, orderedQty: 6, allocations: [{ workOrderId: wo.id, qty: 6 }] },
      { unitId: units.box, orderedQty: 1.8, allocations: [{ workOrderId: wo.id, qty: 9 }] },
    ]);

    await expect(replaceDraft(draft.slug, body, system, undefined, EMAIL)).rejects.toMatchObject(FLOW_UNIT);
    expect(before).toHaveLength(2);
    expect(before).toEqual(expect.arrayContaining([[units.kg, wo.id, 10], [units.box, wo.id, 5]]));
    expect(await storedRows(draft.slug)).toEqual(before);
  });

  test("S05: a token with only the write key of another category gets 403 on a create with a new-flow allocation, and the body names no unit, stage, or flow", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("TG6");
    const importToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:write"], is_system: false, email: EMAIL });

    const res = await app.request("/api/app/purchase/po", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${importToken}` },
      body: JSON.stringify({ ...draftBody(supplierSlug, rm, await unitOf(rm.id), wo.id), idempotency_key: randomUUID() }),
    });

    expect(res.status).toBe(403);
    const text = JSON.stringify(await res.json());
    for (const word of ["RECOMMENDATION", "FP_LOCAL", "stage", "flow", "Rekomendasi"]) expect(text).not.toContain(word);
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);
  });

  test("D14: the gate runs after the unit lock: a create that waits while another writer allocates the rest of a legacy WO answers 409 RECOMMENDATION_LEGACY_CLOSED", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("TG7");
    await releaseUnitsOf([wo.id]);
    const unitId = await unitOf(rm.id);
    const first = await createDraft(draftBody(supplierSlug, rm, unitId, wo.id), system, undefined, EMAIL);
    const hold = await holdLock(async (tx) => {
      await lockUnits(tx, [LOCAL], "EXCLUSIVE");
      // Another writer raises the stored allocation to the whole WO quantity (100): the legacy unit is then finished.
      await tx.pOWorkOrderAllocation.updateMany({ where: { work_order_id: wo.id, po_item: { po: { slug: first.slug } } }, data: { allocated_qty: 100 } });
    });
    const outcome = createDraft(draftBody(supplierSlug, rm, unitId, wo.id), system, undefined, EMAIL).then(() => "ok", (error: { code?: string }) => error.code ?? "error");
    await waitForLockWaiters(1);

    await hold.release();

    expect(await outcome).toBe("RECOMMENDATION_LEGACY_CLOSED");
    expect(await allocations(wo.id)).toBe(1);
  });

  test("B3-R1-F1: a WO that becomes visible after the unit read and before the row lock answers 409 STALE_RM_WORK_ORDER, and nothing is written", async () => {
    const { rm, supplierSlug } = await approvedWorkOrder("TG8");
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: supplierSlug }, select: { id: true } });
    const unitId = await unitOf(rm.id);
    let lateWorkOrderId = 0;
    // The holder inserts an APPROVED WO (not visible to others yet) and holds the supplier row: the create reads the units
    // (it sees no WO), then waits on the supplier row. The commit makes the WO visible before the create locks it.
    const hold = await holdLock(async (tx) => {
      await tx.$queryRaw`SELECT id FROM suppliers WHERE id = ${supplier.id} FOR UPDATE`;
      const late = await tx.rMWorkOrder.create({ data: { item_id: rm.id, item_type: "RM", month: 9, year: PERIOD.year, quantity: 100, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL } });
      lateWorkOrderId = late.id;
    });
    const outcome = createDraft(draftBody(supplierSlug, rm, unitId, lateWorkOrderId), system, undefined, EMAIL).then(() => "ok", (error: { code?: string }) => error.code ?? "error");
    try {
      await waitForLockWaiters(1);
    } finally {
      await hold.release();
    }

    expect(await outcome).toBe("STALE_RM_WORK_ORDER");
    expect(await allocations(lateWorkOrderId)).toBe(0);
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: supplierSlug } } })).toBe(0);
  });

  test("B3-R1-F2 (S05): a line of item A that names a WO of item B answers the pairing refusal, not a unit code (create)", async () => {
    const a = await approvedWorkOrder("TG9A");
    const b = await approvedWorkOrder("TG9B");

    // The unit of WO B is a new-flow unit: before the fix this answered 409 RECOMMENDATION_FLOW_UNIT for unit B.
    const error = await createDraft(draftBody(a.supplierSlug, a.rm, await unitOf(a.rm.id), b.wo.id), system, undefined, EMAIL).then(() => null, (thrown: Error & { code?: string }) => thrown);

    expect(error?.message).toContain(`Work Order ${b.wo.id} bukan untuk item`);
    expect(error?.code).not.toBe("RECOMMENDATION_FLOW_UNIT");
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: a.supplierSlug } } })).toBe(0);
  });

  test("B3-R1-F2 (S05): the same pairing refusal comes before the new-flow unit code of another month (replace)", async () => {
    const a = await approvedWorkOrder("TG10A");
    // WO B is of another item and another month: its unit has no legacy row (a new-flow unit).
    const b = await approvedWorkOrder("TG10B", { month: 9, year: PERIOD.year });
    await releaseUnitsOf([a.wo.id]);
    const unitId = await unitOf(a.rm.id);
    const draft = await createDraft(draftBody(a.supplierSlug, a.rm, unitId, a.wo.id), system, undefined, EMAIL);
    const before = await storedRows(draft.slug);
    const body = replaceOf(a.supplierSlug, a.rm.id, draft.version, [{ unitId, orderedQty: 30, allocations: [{ workOrderId: b.wo.id, qty: 30 }] }]);

    const error = await replaceDraft(draft.slug, body, system, undefined, EMAIL).then(() => null, (thrown: Error & { code?: string }) => thrown);

    expect(error?.message).toContain(`Work Order ${b.wo.id} bukan untuk item`);
    expect(error?.code).not.toBe("RECOMMENDATION_FLOW_UNIT");
    expect(await storedRows(draft.slug)).toEqual(before);
  });

  test("B3-R1-F6 (PI1): lowering a full legacy allocation on the same line (30 → 20 PCS) succeeds and stores 20", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("TG11");
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { quantity: 30 } });
    await releaseUnitsOf([wo.id]);
    const unitId = await unitOf(rm.id);
    const draft = await createDraft(draftBody(supplierSlug, rm, unitId, wo.id), system, undefined, EMAIL);
    // 30 of 30 are allocated: the legacy unit is finished (BR27), so a new allocation would answer 409.
    expect(await storedRows(draft.slug)).toEqual([[unitId, wo.id, 30]]);

    await replaceDraft(draft.slug, replaceOf(supplierSlug, rm.id, draft.version, [{ unitId, orderedQty: 20, allocations: [{ workOrderId: wo.id, qty: 20 }] }]), system, undefined, EMAIL);

    expect(await storedRows(draft.slug)).toEqual([[unitId, wo.id, 20]]);
  });

  // B1-R2-F1 with B3-R3-F1: the completeness check of the locked set runs inside the gate. A request WO that the row lock did not
  // see, and that is still uncommitted at the check, answers 404 there: the call stops before the candidate hook (the hook counter
  // stays 0) and the write never collects the WO. The holder commits only in `finally`, after the call has ended.
  test("B1-R2-F1: replace: a WO of another item that is not visible at the row lock answers 404, stops before the hook, and the draft keeps its rows", async () => {
    const a = await approvedWorkOrder("TG12A");
    const itemB = await createItemRm("TG12B", "FP_LOCAL");
    await releaseUnitsOf([a.wo.id]);
    const unitId = await unitOf(a.rm.id);
    const draft = await createDraft(draftBody(a.supplierSlug, a.rm, unitId, a.wo.id), system, undefined, EMAIL);
    const before = await storedRows(draft.slug);
    // The holder inserts an APPROVED WO of item B and keeps it uncommitted: the unit read, the row lock, and the gate do not see it.
    let lateWorkOrderId = 0;
    const hold = await holdLock(async (tx) => {
      const late = await tx.rMWorkOrder.create({ data: { item_id: itemB.id, item_type: "RM", ...PERIOD, quantity: 100, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL } });
      lateWorkOrderId = late.id;
    });
    let hookCalls = 0;
    const hooks = { assert: async () => { hookCalls += 1; }, afterWrite: async () => {} };
    const body = replaceOf(a.supplierSlug, a.rm.id, draft.version, [{ unitId, orderedQty: 60, allocations: [{ workOrderId: a.wo.id, qty: 30 }, { workOrderId: lateWorkOrderId, qty: 30 }] }]);

    let outcome: { code: string; statusCode?: number };
    try {
      outcome = await replaceDraft(draft.slug, body, system, hooks, EMAIL).then(
        () => ({ code: "ok", statusCode: 200 }),
        (error: { code?: string; statusCode?: number }) => ({ code: error.code ?? "error", statusCode: error.statusCode }),
      );
    } finally {
      await hold.release();
    }

    expect(outcome).toEqual({ code: "NOT_FOUND", statusCode: 404 });
    expect(hookCalls).toBe(0);
    expect(await storedRows(draft.slug)).toEqual(before);
    expect(await allocations(lateWorkOrderId)).toBe(0);
  });

  // B3-R3-F1: the completeness of the locked WO set is checked right after the item checks, before the stage gate and the
  // closed-unit check. No spy and no production seam (T04): the holder locks WO `second` and inserts the late WO, both uncommitted.
  // The replace blocks on the row lock of `second` (the SELECT ... FOR UPDATE of `lockAllocatedWorkOrders`). The holder then
  // commits. That statement keeps the snapshot of its start, so it locks `second` but never sees the late WO, while the next
  // statement (the completeness check) does. WO `second` is of a new-flow unit: the gate alone would answer
  // RECOMMENDATION_FLOW_UNIT for it, but the request holds a WO that the lock did not cover.
  test("B3-R3-F1: replace: a late-visible WO answers STALE_RM_WORK_ORDER even when another WO of the request gets a unit code", async () => {
    const a = await approvedWorkOrder("TG15A");
    const itemB = await createItemRm("TG15B", "FP_LOCAL");
    await releaseUnitsOf([a.wo.id]);
    const unitId = await unitOf(a.rm.id);
    const draft = await createDraft(draftBody(a.supplierSlug, a.rm, unitId, a.wo.id), system, undefined, EMAIL);
    const second = await prisma.rMWorkOrder.create({ data: { item_id: a.rm.id, item_type: "RM", month: 9, year: PERIOD.year, quantity: 50, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL } });
    const before = await storedRows(draft.slug);
    let lateWorkOrderId = 0;
    const hold = await holdLock(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rm_work_orders WHERE id = ${second.id} FOR UPDATE`;
      const late = await tx.rMWorkOrder.create({ data: { item_id: itemB.id, item_type: "RM", ...PERIOD, quantity: 100, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL } });
      lateWorkOrderId = late.id;
    });
    const body = replaceOf(a.supplierSlug, a.rm.id, draft.version, [{ unitId, orderedQty: 80, allocations: [{ workOrderId: a.wo.id, qty: 30 }, { workOrderId: second.id, qty: 20 }, { workOrderId: lateWorkOrderId, qty: 30 }] }]);

    const running = replaceDraft(draft.slug, body, system, undefined, EMAIL).then(
      () => ({ code: "ok", statusCode: 200 }),
      (error: { code?: string; statusCode?: number }) => ({ code: error.code ?? "error", statusCode: error.statusCode }),
    );
    try {
      await waitForLockWaiters(1);
    } finally {
      await hold.release();
    }
    const outcome = await running;

    expect(outcome).toEqual({ code: "STALE_RM_WORK_ORDER", statusCode: 409 });
    expect(await storedRows(draft.slug)).toEqual(before);
    expect(await allocations(lateWorkOrderId)).toBe(0);
  });

  test("B3-R2-F2 (S05): a line whose item is missing or in Trash and that names a WO of another item answers the item refusal, not a unit code", async () => {
    const a = await approvedWorkOrder("TG14A");
    const b = await approvedWorkOrder("TG14B");
    const unitId = await unitOf(a.rm.id);
    const refusal = (itemId: string) => createDraft(
      { supplier_slug: a.supplierSlug, po_date: periodDate(15), items: [{ item_id: itemId, unit_id: unitId, ordered_qty: 30, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: b.wo.id, allocated_qty: 30 }] }] },
      system, undefined, EMAIL,
    ).then(() => null, (thrown: Error & { code?: string }) => thrown);

    const missing = await refusal(randomUUID());
    await prisma.item.update({ where: { id: a.rm.id }, data: { deleted_at: new Date() } });
    const trashed = await refusal(a.rm.id);

    for (const error of [missing, trashed]) {
      expect(error?.message).toBe("Item tidak ditemukan atau tidak dapat dibeli");
      expect(error?.code).not.toBe("RECOMMENDATION_FLOW_UNIT");
    }
    expect(await prisma.purchaseOrder.count({ where: { supplier: { slug: a.supplierSlug } } })).toBe(0);
  });

  // B3-R2-F3: a write skew over two legacy units. Item A holds WO A (unit U, 90 of 100) and WO D (unit V, 100 of 100); item B holds
  // WO B (U, 100 of 100) and WO C (V, 90 of 100). Replace 1 raises A to 100 (closes U) and moves D to a BOX line (a target in V).
  // Replace 2 raises C to 100 (closes V) and moves B to a BOX line (a target in U). Each serial order refuses one of them. Under
  // SHARED unit locks both read "open" and pass. The legacy units need EXCLUSIVE locks, so the second replace waits and then answers 409.
  test("B3-R2-F3 (D14, BR27): two replaces on two legacy units, each closing one and raising a WO in the other: the second is refused with 409 RECOMMENDATION_LEGACY_CLOSED", async () => {
    const a = await approvedWorkOrder("TG13A");
    const b = await approvedWorkOrder("TG13B");
    const discontinueWorkOrder = (itemId: string) => prisma.rMWorkOrder.create({
      data: { item_id: itemId, item_type: "RM", ...PERIOD, source: "DISCONTINUE", quantity: 100, status: "APPROVED", approved_by: EMAIL, approved_at: new Date(), created_by: EMAIL },
    });
    const d = await discontinueWorkOrder(a.rm.id);
    const c = await discontinueWorkOrder(b.rm.id);
    await releaseUnitsOf([a.wo.id, b.wo.id, c.id, d.id]);
    const boxA = await withBox(a.rm.id);
    const boxB = await withBox(b.rm.id);
    const draftA = await createDraft(draftOf(a.supplierSlug, a.rm.id, [{ unitId: boxA.kg, orderedQty: 190, allocations: [{ workOrderId: a.wo.id, qty: 90 }, { workOrderId: d.id, qty: 100 }] }]), system, undefined, EMAIL);
    const draftB = await createDraft(draftOf(b.supplierSlug, b.rm.id, [{ unitId: boxB.kg, orderedQty: 190, allocations: [{ workOrderId: b.wo.id, qty: 100 }, { workOrderId: c.id, qty: 90 }] }]), system, undefined, EMAIL);
    // The "other unit" write is a move: the allocation of a full WO goes from the KG line to a new BOX line (1 BOX = 5 KG), a new allocation key (PI1).
    const replace1 = replaceOf(a.supplierSlug, a.rm.id, draftA.version, [
      { unitId: boxA.kg, orderedQty: 100, allocations: [{ workOrderId: a.wo.id, qty: 100 }] },
      { unitId: boxA.box, orderedQty: 20, allocations: [{ workOrderId: d.id, qty: 100 }] },
    ]);
    const replace2 = replaceOf(b.supplierSlug, b.rm.id, draftB.version, [
      { unitId: boxB.kg, orderedQty: 100, allocations: [{ workOrderId: c.id, qty: 100 }] },
      { unitId: boxB.box, orderedQty: 20, allocations: [{ workOrderId: b.wo.id, qty: 100 }] },
    ]);
    // Replace 1 passes its gate, then waits in the candidate hook while it holds its locks.
    let paused!: () => void;
    const pausedInHook = new Promise<void>((resolve) => { paused = resolve; });
    let resume!: () => void;
    const resumed = new Promise<void>((resolve) => { resume = resolve; });
    let hookReached = false;
    const hooks = { assert: async () => { hookReached = true; paused(); await resumed; }, afterWrite: async () => {} };
    const outcomeOf = (run: Promise<unknown>) => run.then(() => "ok", (error: { code?: string }) => error.code ?? "error");

    const first = outcomeOf(replaceDraft(draftA.slug, replace1, system, hooks, EMAIL));
    // B3-R3-F2: when replace 1 ends before its hook, report its code at once instead of waiting for the hook.
    const firstEndedEarly = first.then((code) => {
      if (!hookReached) throw new Error(`replace 1 ended before its hook with ${code}`);
      return code;
    });
    let second: Promise<string> = Promise.resolve("not started");
    try {
      await Promise.race([pausedInHook, firstEndedEarly]);
      second = outcomeOf(replaceDraft(draftB.slug, replace2, system, undefined, EMAIL));
      // Under the fix the second waits on the unit locks; under SHARED locks it finishes by itself.
      await Promise.race([waitForLockWaiters(1), second]);
    } finally {
      resume();
    }

    expect(await first).toBe("ok");
    expect(await second).toBe("RECOMMENDATION_LEGACY_CLOSED");
    expect(await storedRows(draftB.slug)).toEqual([[boxB.kg, b.wo.id, 100], [boxB.kg, c.id, 90]].sort((x, y) => Number(x[1]) - Number(y[1])));
  });
});

describe("BB74: a draft replace keeps an unchanged allocation of a WO in revision (BR15, AC21)", () => {
  /** One line whose ordered quantity equals its single allocation. */
  const bb74Body = (supplierSlug: string, itemId: string, unitId: number, woId: number, qty: number, price: number) => ({
    supplier_slug: supplierSlug, po_date: periodDate(15),
    items: [{ item_id: itemId, unit_id: unitId, ordered_qty: qty, manual_qty: 0, unit_price: price, allocations: [{ work_order_id: woId, allocated_qty: qty }] }],
  });
  const stored = async (slug: string) => (await prisma.pOWorkOrderAllocation.findMany({ where: { po_item: { po: { slug } } }, select: { work_order_id: true, allocated_qty: true } })).map((row) => [row.work_order_id, Number(row.allocated_qty)]);
  /** A draft with a 100 allocation of an APPROVED WO of 100, then a revise that sets the WO to DRAFT with quantity 80. */
  async function draftWithWorkOrderInRevision(suffix: string) {
    const { rm, wo, supplierSlug } = await approvedWorkOrder(suffix);
    await releaseUnitsOf([wo.id]);
    const unitId = await unitOf(rm.id);
    const body = bb74Body(supplierSlug, rm.id, unitId, wo.id, 100, 1000);
    const draft = await createDraft(body, system, undefined, EMAIL);
    await prisma.rMWorkOrder.update({ where: { id: wo.id }, data: { status: "DRAFT", quantity: 80, approved_signature_id: null, approved_by_name: null } });
    return { rm, wo, unitId, supplierSlug, draft, body };
  }

  test("BB74-1: a price change with the kept allocation of the WO in revision answers 200 and the allocation stays 100", async () => {
    const { rm, wo, unitId, draft, body } = await draftWithWorkOrderInRevision("BB1");
    const next = await replaceDraft(draft.slug, { ...body, expected_version: draft.version, items: bb74Body(body.supplier_slug, rm.id, unitId, wo.id, 100, 1200).items }, system, undefined, EMAIL);
    expect(next.version).toBe(draft.version + 1);
    expect(await stored(draft.slug)).toEqual([[wo.id, 100]]);
  });

  test("BB74-2: a raised allocation of the WO in revision is refused and the draft keeps its rows", async () => {
    const { rm, wo, unitId, draft, body } = await draftWithWorkOrderInRevision("BB2");
    const raise = { ...body, expected_version: draft.version, items: bb74Body(body.supplier_slug, rm.id, unitId, wo.id, 110, 1000).items };
    await expect(replaceDraft(draft.slug, raise, system, undefined, EMAIL)).rejects.toBeInstanceOf(Error);
    expect(await stored(draft.slug)).toEqual([[wo.id, 100]]);
  });

  test("BB74-3: an allocation above the quantity of an APPROVED WO still answers 409 WORK_ORDER_ALLOCATION_OVERFLOW", async () => {
    const { rm, wo, supplierSlug } = await approvedWorkOrder("BB3");
    await releaseUnitsOf([wo.id]);
    const unitId = await unitOf(rm.id);
    const body = bb74Body(supplierSlug, rm.id, unitId, wo.id, 30, 1000);
    const draft = await createDraft(body, system, undefined, EMAIL);
    const over = { ...body, expected_version: draft.version, items: bb74Body(supplierSlug, rm.id, unitId, wo.id, 101, 1000).items };
    await expect(replaceDraft(draft.slug, over, system, undefined, EMAIL)).rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
  });
});
