import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { addToDraft } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";

// T8 (BR4, BR5): the default PO date of Add To PO follows the WO month, and a merge only joins a draft
// whose PO date month is that same month. The clock is fixed (plan N5).

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `cpd-${RUN}-`;
const CODE = `CPD${RUN}`.slice(0, 15);
const SUPPLIER = `${PREFIX}sup`;
const ACTOR = "candidates-date@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
/** 2026-11-25 10:00 WIB: the current business month is November 2026 and the business day is the 25th. */
const NOVEMBER_25 = new Date("2026-11-25T03:00:00Z");
/** 2026-11-30 22:00Z is 2026-12-01 05:00 WIB: December is the current business month. */
const DECEMBER_FIRST_WIB = new Date("2026-11-30T22:00:00Z");

const RM = {
  oct: `${PREFIX}oct`,
  nov: `${PREFIX}nov`,
  dec: `${PREFIX}dec`,
} as const;
type MonthKey = keyof typeof RM;
const WORK_ORDER: Record<MonthKey, { month: number; year: number; id: number; version: number }> = {
  oct: { month: 10, year: 2026, id: 0, version: 0 },
  nov: { month: 11, year: 2026, id: 0, version: 0 },
  dec: { month: 12, year: 2026, id: 0, version: 0 },
};

async function cleanup(): Promise<void> {
  const poIds = (await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } })).map((po) => po.id);
  await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po_id: { in: poIds } } });
  await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
  await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
  await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
  await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
  await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
  await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { startsWith: PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
  await prisma.supplier.deleteMany({ where: { code: CODE } });
  await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeEach(async () => {
  setSystemTime(NOVEMBER_25);
  await cleanup();
  const supplier = await prisma.supplier.create({ data: { code: CODE, slug: SUPPLIER, name: `CPD ${RUN}`, source: "LOCAL", currency: "IDR" } });
  const releasedIds: number[] = [];
  for (const key of Object.keys(RM) as MonthKey[]) {
    const id = RM[key];
    await prisma.rawMaterial.create({ data: { id, slug: id, barcode: id, name: `RM ${id}`, is_others: false } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: "IDR", raw_material_id: id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    const workOrder = await prisma.rMWorkOrder.create({
      data: {
        rm_id: id, month: WORK_ORDER[key].month, year: WORK_ORDER[key].year, quantity: 100,
        status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR,
      },
    });
    WORK_ORDER[key].id = workOrder.id;
    WORK_ORDER[key].version = workOrder.version;
    releasedIds.push(workOrder.id);
  }
  // Architecture: the units are DIRILIS, so the allocations of these WOs are allowed (BR28).
  await releaseUnitsOf(releasedIds);
});

afterEach(async () => {
  await cleanupUnitFixtures();
  await cleanup();
  setSystemTime();
});
afterAll(() => { setSystemTime(); });

const addBody = (key: MonthKey, qty = 10) => ({
  supplier_slug: SUPPLIER,
  qty,
  unit_price: 1000,
  currency: "IDR" as const,
  work_order_id: WORK_ORDER[key].id,
  expected_work_order_version: WORK_ORDER[key].version,
  month: WORK_ORDER[key].month,
  year: WORK_ORDER[key].year,
  idempotency_key: crypto.randomUUID(),
});
const dayOf = (value: Date | null | undefined): string | null => (value ? value.toISOString().slice(0, 10) : null);
const dateAt = (value: string): Date => new Date(`${value}T00:00:00Z`);
/** A DRAFT of the same supplier and currency, dated `poDate`, with one manual line of `rm`. */
const manualDraftAt = (poDate: string, rm = RM.nov) => createDraft({
  supplier_slug: SUPPLIER,
  po_date: dateAt(poDate),
  items: [{ rm_slug: rm, ordered_qty: 5, manual_qty: 5, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] }],
}, system, undefined, ACTOR);

describe("T8 default PO date of Add To PO (BR4)", () => {
  test("AC8: an October WO gives 2026-10-31, the last day of a past WO month", async () => {
    const { data: draft } = await addToDraft("LOCAL", RM.oct, addBody("oct"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-10-31");
  });

  test("AC9: a November WO gives 2026-11-25, the business day of the current WO month", async () => {
    const { data: draft } = await addToDraft("LOCAL", RM.nov, addBody("nov"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-11-25");
  });

  test("AC10: a December WO gives 2026-12-01, day 1 of a later WO month", async () => {
    const { data: draft } = await addToDraft("LOCAL", RM.dec, addBody("dec"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-12-01");
  });

  test("AC11: at 2026-12-01 05:00 WIB a December WO gives 2026-12-01", async () => {
    setSystemTime(DECEMBER_FIRST_WIB);

    const { data: draft } = await addToDraft("LOCAL", RM.dec, addBody("dec"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-12-01");
  });
});

describe("T8 merge draft of Add To PO (BR5)", () => {
  test("AC12: a November draft does not take an October WO; a new 2026-10-31 draft is created", async () => {
    const november = await manualDraftAt("2026-11-20");
    const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: november.slug }, select: { id: true, version: true } });

    const { data: draft } = await addToDraft("LOCAL", RM.oct, addBody("oct"), system, ACTOR);

    expect(draft.slug).not.toBe(november.slug);
    expect(dayOf(draft.po_date)).toBe("2026-10-31");
    const after = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { slug: november.slug },
      select: { id: true, version: true, po_date: true, items: { select: { rm_id: true } } },
    });
    expect(after.id).toBe(before.id);
    expect(after.version).toBe(before.version);
    expect(dayOf(after.po_date)).toBe("2026-11-20");
    expect(after.items.map((item) => item.rm_id)).toEqual([RM.nov]);
  });

  test("AC13: a 2026-10-31 draft takes an October WO of another RM", async () => {
    const october = await manualDraftAt("2026-10-31");

    const { data: draft } = await addToDraft("LOCAL", RM.oct, addBody("oct"), system, ACTOR);

    expect(draft.slug).toBe(october.slug);
    expect(dayOf(draft.po_date)).toBe("2026-10-31");
    expect((draft.items ?? []).map((item) => item.rm.slug).sort()).toEqual([RM.nov, RM.oct].sort());
    const joined = (draft.items ?? []).find((item) => item.rm.slug === RM.oct);
    expect(joined?.allocations.map((allocation) => allocation.work_order_id)).toEqual([WORK_ORDER.oct.id]);
  });
});
