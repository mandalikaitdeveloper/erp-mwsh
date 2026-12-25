import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { addToDraft } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";

// L1-R2-F1 (N9): a new "Tambah ke PO" request answers 503 before the release, so these tests run in the released state.
useApprovalRelease();

// T8 (BR4, BR5), on items (S4-1 T12): the default PO date of Add To PO follows the WO month, and a merge only joins a
// draft whose PO date month is that same month. The clock is fixed (plan N5).
const ACTOR = "candidates-date@test.local";
const fixture = poItemFixture("CPD-");
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
/** 2026-11-25 10:00 WIB: the current business month is November 2026 and the business day is the 25th. */
const NOVEMBER_25 = new Date("2026-11-25T03:00:00Z");
/** 2026-11-30 22:00Z is 2026-12-01 05:00 WIB: December is the current business month. */
const DECEMBER_FIRST_WIB = new Date("2026-11-30T22:00:00Z");

type MonthKey = "oct" | "nov" | "dec";
const MONTHS: Record<MonthKey, { month: number; year: number }> = { oct: { month: 10, year: 2026 }, nov: { month: 11, year: 2026 }, dec: { month: 12, year: 2026 } };
const ITEM = {} as Record<MonthKey, PoItemRef>;
const WORK_ORDER = {} as Record<MonthKey, { id: number; version: number }>;
let supplierSlug = "";

async function cleanup(): Promise<void> {
  await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po: { supplier: { code: { startsWith: "CPD-S-" } } } } });
  await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po: { supplier: { code: { startsWith: "CPD-S-" } } } } });
  await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po: { supplier: { code: { startsWith: "CPD-S-" } } } } });
  await prisma.purchaseOrderCharge.deleteMany({ where: { po: { supplier: { code: { startsWith: "CPD-S-" } } } } });
  await cleanupUnitFixtures();
  await fixture.cleanup();
}

beforeEach(async () => {
  setSystemTime(NOVEMBER_25);
  await cleanup();
  const supplier = await fixture.createSupplier("S");
  supplierSlug = supplier.slug;
  for (const key of Object.keys(MONTHS) as MonthKey[]) {
    ITEM[key] = await fixture.createItem(`CPD-${key.toUpperCase()}`);
    await fixture.linkSupplier(ITEM[key].id, supplier.id, 1000);
    // The unit of the WO is DIRILIS (`createWorkOrder` releases it), so the allocation is allowed (BR28).
    const workOrder = await fixture.createWorkOrder(ITEM[key].id, MONTHS[key].month, MONTHS[key].year, 100);
    WORK_ORDER[key] = { id: workOrder.id, version: workOrder.version };
  }
});

afterEach(async () => {
  await cleanup();
  setSystemTime();
});
afterAll(() => { setSystemTime(); });

const addBody = (key: MonthKey, qty = 10) => ({
  supplier_slug: supplierSlug,
  qty,
  unit_price: 1000,
  currency: "IDR" as const,
  work_order_id: WORK_ORDER[key].id,
  expected_work_order_version: WORK_ORDER[key].version,
  month: MONTHS[key].month,
  year: MONTHS[key].year,
  idempotency_key: crypto.randomUUID(),
});
const dayOf = (value: Date | null | undefined): string | null => (value ? value.toISOString().slice(0, 10) : null);
const dateAt = (value: string): Date => new Date(`${value}T00:00:00Z`);
/** A DRAFT of the same supplier and currency, dated `poDate`, with one manual line of the November item. */
const manualDraftAt = (poDate: string, item: PoItemRef = ITEM.nov) => createDraft({
  supplier_slug: supplierSlug,
  po_date: dateAt(poDate),
  items: [fixture.itemLine(item, { ordered_qty: 5, manual_qty: 5, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] })],
} as unknown as Parameters<typeof createDraft>[0], system, undefined, ACTOR);

describe("T8 default PO date of Add To PO (BR4)", () => {
  test("AC8: an October WO gives 2026-10-31, the last day of a past WO month", async () => {
    const { data: draft } = await addToDraft("LOCAL", ITEM.oct.id, addBody("oct"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-10-31");
  });

  test("AC9: a November WO gives 2026-11-25, the business day of the current WO month", async () => {
    const { data: draft } = await addToDraft("LOCAL", ITEM.nov.id, addBody("nov"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-11-25");
  });

  test("AC10: a December WO gives 2026-12-01, day 1 of a later WO month", async () => {
    const { data: draft } = await addToDraft("LOCAL", ITEM.dec.id, addBody("dec"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-12-01");
  });

  test("AC11: at 2026-12-01 05:00 WIB a December WO gives 2026-12-01", async () => {
    setSystemTime(DECEMBER_FIRST_WIB);

    const { data: draft } = await addToDraft("LOCAL", ITEM.dec.id, addBody("dec"), system, ACTOR);

    expect(dayOf(draft.po_date)).toBe("2026-12-01");
  });
});

describe("T8 merge draft of Add To PO (BR5)", () => {
  test("AC12: a November draft does not take an October WO; a new 2026-10-31 draft is created", async () => {
    const november = await manualDraftAt("2026-11-20");
    const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: november.slug }, select: { id: true, version: true } });

    const { data: draft } = await addToDraft("LOCAL", ITEM.oct.id, addBody("oct"), system, ACTOR);

    expect(draft.slug).not.toBe(november.slug);
    expect(dayOf(draft.po_date)).toBe("2026-10-31");
    const after = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { slug: november.slug },
      select: { id: true, version: true, po_date: true, items: { select: { item_id: true } } },
    });
    expect(after.id).toBe(before.id);
    expect(after.version).toBe(before.version);
    expect(dayOf(after.po_date)).toBe("2026-11-20");
    expect(after.items.map((item) => item.item_id)).toEqual([ITEM.nov.id]);
  });

  test("AC13: a 2026-10-31 draft takes an October WO of another item", async () => {
    const october = await manualDraftAt("2026-10-31");

    const { data: draft } = await addToDraft("LOCAL", ITEM.oct.id, addBody("oct"), system, ACTOR);

    expect(draft.slug).toBe(october.slug);
    expect(dayOf(draft.po_date)).toBe("2026-10-31");
    expect((draft.items ?? []).map((item) => item.item?.id).sort()).toEqual([ITEM.nov.id, ITEM.oct.id].sort());
    const joined = (draft.items ?? []).find((item) => item.item?.id === ITEM.oct.id);
    expect(joined?.allocations.map((allocation) => allocation.work_order_id)).toEqual([WORK_ORDER.oct.id]);
  });
});
