import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import {
  addToDraft,
  approveWorkOrder,
  listCandidates as listCandidatesRaw,
  listSuppliers,
} from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { approveWorkOrderWithClient } from "../../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupUnitFixtures, releaseUnitsOf, submitUnitsOf, withdrawUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { poItemFixture } from "../po-item.fixture.js";

// S4-1 (T12): the candidate service on item Work Orders (BR4, BR5, BR18). The fixture prefix "CSV-" marks the items; the
// supplier slug and code start with "csv-supplier-" and "CSV-S-".
const PREFIX = "CSV-";
const fixture = poItemFixture(PREFIX);
const actorEmail = "candidates-service@test.local";
const actorWith = (...perms: string[]): RequestUser => ({
  id: "item-candidates-svc-actor", role: "staff", perms, email: actorEmail, is_system: false,
});
const systemActor: RequestUser = { ...actorWith(), is_system: true };

type CandidateItem = { id: string; sku: string; name: string; unitId: number };
const ITEMS = new Map<string, CandidateItem>();
const supplierSlugOf = (key: string): string => `csv-supplier-${key}`;
const itemOf = (key: string): CandidateItem => ITEMS.get(key)!;

// BR24: the list shows only the WOs of DIAJUKAN or DIRILIS units. Every list call of this file first signs the units of the
// fixture WOs against their current content, one call at a time (the fixture replaces rows).
let listQueue: Promise<unknown> = Promise.resolve();
const listCandidates: typeof listCandidatesRaw = (...args) => {
  const run = listQueue.then(async () => {
    const ids = (await prisma.rMWorkOrder.findMany({ where: { item: { sku: { startsWith: PREFIX } } }, select: { id: true } })).map((row) => row.id);
    if (ids.length > 0) await releaseUnitsOf(ids);
    return listCandidatesRaw(...args);
  });
  listQueue = run.catch(() => undefined);
  return run;
};

const clean = async (): Promise<void> => {
  await cleanupUnitFixtures();
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: { supplier: { slug: { startsWith: "csv-supplier-" } } } } } });
  await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po: { supplier: { slug: { startsWith: "csv-supplier-" } } } } });
  await prisma.purchaseTrackingPoEta.deleteMany({ where: { po: { supplier: { slug: { startsWith: "csv-supplier-" } } } } });
  await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier: { slug: { startsWith: "csv-supplier-" } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { supplier: { slug: { startsWith: "csv-supplier-" } } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: { startsWith: "csv-supplier-" } } } });
  await fixture.cleanup();
  ITEMS.clear();
};

const createCandidate = async (
  key: string,
  isFragrance: boolean,
  source: "LOCAL" | "IMPORT",
  month = 8,
  year = 2026,
): Promise<void> => {
  const item = await fixture.createItem(`${PREFIX}${key}`);
  ITEMS.set(key, { ...item, name: (await prisma.item.findUniqueOrThrow({ where: { id: item.id }, select: { name: true } })).name });
  const supplier = await prisma.supplier.create({
    data: {
      code: `CSV-S-${ITEMS.size}`, slug: supplierSlugOf(key), name: key,
      source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance, updated_by: actorEmail,
    },
  });
  await prisma.itemSupplier.create({
    data: { item_id: item.id, supplier_id: supplier.id, currency: supplier.currency, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true },
  });
  await prisma.rMWorkOrder.create({
    data: { item_id: item.id, item_type: "RM", month, year, quantity: 1, status: "APPROVED", approved_by: actorEmail, approved_at: new Date(), created_by: actorEmail },
  });
};

const workOrderOf = (key: string, month = 8, year = 2026) =>
  prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: itemOf(key).id, month, year } });

const candidateDraftAction = async (key: string, supplierSlug: string) => {
  const workOrder = await workOrderOf(key);
  return {
    supplier_slug: supplierSlug, qty: 1, unit_price: 1, currency: "IDR" as const,
    work_order_id: workOrder.id, expected_work_order_version: workOrder.version, month: 8, year: 2026,
    idempotency_key: randomUUID(),
  };
};

/** A PO line on an item: the item form of the old `rm_id` line (S4-1). */
const poLine = (slug: string, key: string, orderedQty: number, manualQty: number) => {
  const item = itemOf(key);
  return {
    slug, item_id: item.id, item_type: "RM" as const, unit_id: item.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
    rm_name_snapshot: item.name, ordered_qty: orderedQty, manual_qty: manualQty, unit_price: 1,
  };
};
const poBase = (slug: string, supplierId: number, source: "MANUAL" | "FORECAST_WORK_ORDER", status: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "PARTIALLY_RECEIVED" | "CANCELLED", currency: "USD" | "IDR", poDate: Date) => ({
  slug, supplier_id: supplierId, source, status, currency, exchange_rate: 1, exchange_rate_date: poDate,
  po_date: poDate, total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
  created_by: actorEmail, updated_by: actorEmail,
});
const supplierBySlug = (key: string) => prisma.supplier.findUniqueOrThrow({ where: { slug: supplierSlugOf(key) } });
const ownedIds = (rows: Array<{ item?: { id: string } }>): string[] => rows.flatMap((row) => (row.item ? [row.item.id] : []));

// T48: the totals read answers 503 before the release (N9).
useApprovalRelease();
beforeEach(async () => {
  await clean();
  await createCandidate("fragrance-local", true, "LOCAL");
  await createCandidate("fragrance-import", true, "IMPORT");
  await createCandidate("general-local", false, "LOCAL");
  await createCandidate("general-import", false, "IMPORT");
  await createCandidate("wrong-period", false, "LOCAL", 7, 2026);
});
afterEach(clean);

describe("purchase PO candidate service", () => {
  test("category buckets are mutually exclusive, complete, and period-scoped", async () => {
    const period = { month: 8, year: 2026 };
    const [fragrance, local, imported] = await Promise.all([
      // T48 (AC28b, R36): the candidate key of the category reads the unfinished legacy rows; the read key alone is 403.
      listCandidates("FRAGRANCE", period, actorWith(PERMISSIONS.purchase.fragranceCandidateApprove)),
      listCandidates("LOCAL", period, actorWith(PERMISSIONS.purchase.localCandidateApprove)),
      listCandidates("IMPORT", period, actorWith(PERMISSIONS.purchase.importCandidateApprove)),
    ]);
    const mine = new Set([...ITEMS.values()].map((item) => item.id));
    const owned = (rows: Array<{ item?: { id: string } }>) => ownedIds(rows).filter((id) => mine.has(id)).sort();
    const bucketIds = [...owned(fragrance), ...owned(local), ...owned(imported)];

    expect(owned(fragrance)).toEqual([itemOf("fragrance-import").id, itemOf("fragrance-local").id].sort());
    expect(owned(local)).toEqual([itemOf("general-local").id]);
    expect(owned(imported)).toEqual([itemOf("general-import").id]);
    expect(bucketIds).toHaveLength(4);
    expect(new Set(bucketIds).size).toBe(bucketIds.length);
  });

  test("bucket rows carry the preferred supplier unit price, currency, and MOQ", async () => {
    await prisma.itemSupplier.updateMany({ where: { item_id: itemOf("general-local").id }, data: { unit_price: 2500.75 } });
    const [local, imported] = await Promise.all([
      listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor),
      listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor),
    ]);
    const localRow = local.find((row) => row.item?.id === itemOf("general-local").id);
    const importRow = imported.find((row) => row.item?.id === itemOf("general-import").id);
    expect(localRow).toMatchObject({ unit_price: 2500.75, currency: "IDR", min_buy: 1 });
    expect(importRow).toMatchObject({ unit_price: 1, currency: "USD", min_buy: 1 });
  });

  test.each(["DRAFT", "PENDING_APPROVAL"] as const)(
  "keeps an approved Work Order candidate visible when the item only exists on a %s MANUAL PO",
  async (status) => {
    const supplier = await supplierBySlug("fragrance-import");
    await prisma.purchaseOrder.create({
      data: {
        ...poBase("csv-supplier-active-po", supplier.id, "MANUAL", status, "USD", new Date("2026-09-01")),
        items: { create: poLine("csv-active-item", "fragrance-import", 1, 1) },
      },
    });

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(ownedIds(rows)).toContain(itemOf("fragrance-import").id);
  },
  );

  // Audit #6: a candidate stays while its own Work Order has quantity left, whatever other PO exist.
  const createWoPo = async (key: string, status: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "PARTIALLY_RECEIVED" | "CANCELLED", allocation: { workOrderId: number; qty: number } | null, poDate = "2026-08-05") => {
    const supplier = await supplierBySlug("fragrance-import");
    const po = await prisma.purchaseOrder.create({
      data: {
        ...poBase(`csv-supplier-${key}`, supplier.id, "FORECAST_WORK_ORDER", status, "USD", new Date(poDate)),
        items: { create: poLine(`csv-${key}-item`, "fragrance-import", allocation?.qty ?? 1, allocation ? 0 : 1) },
      },
      include: { items: true },
    });
    if (allocation) {
      await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: allocation.workOrderId, po_item_id: po.items[0]!.id, allocated_qty: allocation.qty, created_by: actorEmail },
      });
    }
    return itemOf("fragrance-import");
  };
  const fragranceWorkOrder = () => workOrderOf("fragrance-import");

  test("a reserving PO of another month does not hide this month's Work Order", async () => {
    const item = await createWoPo("other-month-po", "PARTIALLY_RECEIVED", null, "2026-07-10");
    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    const row = rows.find((candidate) => candidate.item?.id === item.id);
    expect(row).toBeDefined();
    expect(row!.remaining_qty).toBe(1);
  });

  test.each(["DRAFT", "PENDING_APPROVAL", "ORDERED"] as const)(
  "a %s PO that covers the whole Work Order hides the candidate; a partial one leaves the rest",
  async (status) => {
    await prisma.rMWorkOrder.update({ where: { id: (await fragranceWorkOrder()).id }, data: { quantity: 10 } });
    const workOrder = await fragranceWorkOrder();
    const item = await createWoPo(`partial-${status}`, status, { workOrderId: workOrder.id, qty: 4 });

    const partial = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(partial.find((candidate) => candidate.item?.id === item.id)?.remaining_qty).toBe(6);

    await prisma.pOWorkOrderAllocation.updateMany({ where: { work_order_id: workOrder.id }, data: { allocated_qty: 10 } });
    const covered = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(ownedIds(covered)).not.toContain(item.id);
  },
  );

  test("audit review F1: 500 fully allocated Work Orders do not push an open one past the candidate limit", async () => {
    const supplier = await supplierBySlug("fragrance-import");
    const base = await prisma.item.findUniqueOrThrow({ where: { id: itemOf("fragrance-import").id }, select: { category_id: true, unit_id: true } });
    const skus = Array.from({ length: 500 }, (_, index) => `${PREFIX}aa-full-${String(index).padStart(3, "0")}`);
    await prisma.item.createMany({ data: skus.map((sku) => ({ sku, type: "RM" as const, name: `aa ${sku}`, category_id: base.category_id, unit_id: base.unit_id, updated_by: actorEmail })) });
    const created = await prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true, sku: true } });
    await prisma.itemSupplier.createMany({ data: created.map((row) => ({ item_id: row.id, supplier_id: supplier.id, currency: supplier.currency, unit_price: 1, is_preferred: true })) });
    await prisma.rMWorkOrder.createMany({ data: created.map((row) => ({ item_id: row.id, item_type: "RM" as const, month: 8, year: 2026, quantity: 1, status: "APPROVED" as const, created_by: actorEmail })) });
    const po = await prisma.purchaseOrder.create({ data: poBase("csv-supplier-full-po", supplier.id, "FORECAST_WORK_ORDER", "ORDERED", "USD", new Date("2026-08-05")) });
    await prisma.purchaseOrderItem.createMany({
      data: created.map((row) => ({
        slug: `${row.sku.toLowerCase()}-item`, po_id: po.id, item_id: row.id, item_type: "RM" as const, unit_id: base.unit_id, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
        rm_name_snapshot: row.sku, ordered_qty: 1, manual_qty: 0, unit_price: 1,
      })),
    });
    const items = await prisma.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { id: true, item_id: true } });
    const workOrders = await prisma.rMWorkOrder.findMany({ where: { item_id: { in: created.map((row) => row.id) } }, select: { id: true, item_id: true } });
    const woByItem = new Map(workOrders.map((wo) => [wo.item_id, wo.id]));
    await prisma.pOWorkOrderAllocation.createMany({ data: items.map((item) => ({ work_order_id: woByItem.get(item.item_id)!, po_item_id: item.id, allocated_qty: 1, created_by: actorEmail })) });

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);

    expect(ownedIds(rows)).toContain(itemOf("fragrance-import").id);
    const full = new Set(created.map((row) => row.id));
    expect(ownedIds(rows).some((id) => full.has(id))).toBe(false);
  });

  // BE1-b3-F1 (BR4): the month is the Work Order month of the candidate (8/2026 here), the month add-to-draft dates the PO in.
  test("audit review F3: a candidate names the active PO of its Work Order month that holds its item (BR-1)", async () => {
    await prisma.rMWorkOrder.update({ where: { id: (await fragranceWorkOrder()).id }, data: { quantity: 10 } });
    const workOrder = await fragranceWorkOrder();
    const item = await createWoPo("active-this-month", "ORDERED", { workOrderId: workOrder.id, qty: 4 }, "2026-08-05");

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    const row = rows.find((candidate) => candidate.item?.id === item.id)!;

    expect(row.remaining_qty).toBe(6);
    expect(row.active_po).toMatchObject({ slug: "csv-supplier-active-this-month", status: "ORDERED", supplier_slug: supplierSlugOf("fragrance-import") });
  });

  test("security: an active PO of a category the actor cannot read is shown without its slug, number, or supplier", async () => {
    const localSupplier = await supplierBySlug("general-local");
    await prisma.purchaseOrder.create({
      data: {
        ...poBase("csv-supplier-local-active", localSupplier.id, "FORECAST_WORK_ORDER", "ORDERED", "IDR", new Date("2026-08-05")),
        items: { create: poLine("csv-local-active-item", "fragrance-import", 1, 1) },
      },
    });
    const id = itemOf("fragrance-import").id;

    const fragranceOnly = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, actorWith(PERMISSIONS.purchase.fragranceCandidateApprove));
    expect(fragranceOnly.find((row) => row.item?.id === id)?.active_po).toEqual({ slug: null, po_number: null, status: "ORDERED", supplier_slug: null });

    const both = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, actorWith(PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.localRead));
    expect(both.find((row) => row.item?.id === id)?.active_po).toMatchObject({ slug: "csv-supplier-local-active", supplier_slug: supplierSlugOf("general-local") });
  });

  test("a candidate without an active PO this month has active_po null", async () => {
    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((candidate) => candidate.item?.id === itemOf("fragrance-import").id)?.active_po).toBeNull();
  });

  test("issue #359: a MANUAL PO of this month is not the active PO of a candidate (BR-1)", async () => {
    const supplier = await supplierBySlug("fragrance-import");
    await prisma.purchaseOrder.create({
      data: {
        ...poBase("csv-supplier-manual-active", supplier.id, "MANUAL", "DRAFT", "USD", new Date("2026-08-05")),
        items: { create: poLine("csv-manual-active-item", "fragrance-import", 1, 1) },
      },
    });

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((candidate) => candidate.item?.id === itemOf("fragrance-import").id)?.active_po).toBeNull();
  });

  test("a CANCELLED PO allocation does not count against the Work Order", async () => {
    const workOrder = await fragranceWorkOrder();
    const item = await createWoPo("cancelled-po", "CANCELLED", { workOrderId: workOrder.id, qty: 1 });
    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((candidate) => candidate.item?.id === item.id)?.remaining_qty).toBe(1);
  });

  test("listCandidates denies a non-system actor without a forecast key or a candidate key of the category (AC28b)", async () => {
    const forecastKeys = `${PERMISSIONS.forecastRm.submit}, ${PERMISSIONS.forecastRm.approve}`;
    const denied = { statusCode: 403, message: `One permission required: ${forecastKeys}` };
    // The read key of the category alone, and the candidate key of another category, never open the list.
    await expect(listCandidates("FRAGRANCE", { month: 8, year: 2026 }, actorWith(PERMISSIONS.purchase.fragranceRead))).rejects.toMatchObject(denied);
    await expect(listCandidates("FRAGRANCE", { month: 8, year: 2026 }, actorWith(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove))).rejects.toMatchObject(denied);
  });

  test("listCandidates preserves the system bypass", async () => {
    const rows = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
    expect(ownedIds(rows)).toContain(itemOf("general-import").id);
  });

  test("includes DRAFT Work Orders as candidates but rejects adding them to PO", async () => {
    const supplier = await supplierBySlug("general-local");
    const workOrder = await workOrderOf("general-local");
    await prisma.rMWorkOrder.update({ where: { id: workOrder.id }, data: { status: "DRAFT", approved_by: null, approved_at: null } });

    const rows = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((row) => row.item?.id === itemOf("general-local").id)).toMatchObject({ work_order_status: "DRAFT", work_order_quantity: 1 });
    await expect(addToDraft(
      "LOCAL", itemOf("general-local").id, await candidateDraftAction("general-local", supplier.slug),
      actorWith(PERMISSIONS.purchase.localWrite), actorEmail,
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } })).toBe(0);
  });

  test("listSuppliers denies a non-system actor without the exact category read permission", async () => {
    await expect(listSuppliers(
      "LOCAL",
      itemOf("general-local").id,
      actorWith(PERMISSIONS.purchase.importRead),
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.localRead}`,
    });
  });

  test("listSuppliers preserves the system bypass", async () => {
    const result = await listSuppliers("LOCAL", itemOf("general-local").id, systemActor);
    expect(result.item?.id).toBe(itemOf("general-local").id);
  });

  test("addToDraft checks exact category write permission before candidate data lookup", async () => {
    await expect(addToDraft(
      "FRAGRANCE",
      randomUUID(),
      { supplier_slug: "csv-supplier-missing", qty: 1, unit_price: 1, currency: "IDR", work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: randomUUID() },
      actorWith(PERMISSIONS.purchase.localWrite),
      actorEmail,
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.fragranceWrite}`,
    });
  });

  test("cross-bucket candidate targeting a supplier with a legacy PAID Draft is forbidden without mutation", async () => {
    const supplier = await supplierBySlug("general-local");
    const draft = await prisma.purchaseOrder.create({
      data: {
        ...poBase("csv-supplier-paid-draft", supplier.id, "MANUAL", "DRAFT", "IDR", new Date()), version: 1,
        items: { create: poLine("csv-paid-item", "general-local", 1, 1) },
        payment_terms: { create: { slug: "csv-paid-term", percent_of_total: 100, due_date: new Date("2026-08-31"), amount: 1, amount_idr: 1, status: "PAID", paid_at: new Date(), paid_by: actorEmail, paid_amount: 1, paid_amount_idr: 1, sort_order: 0 } },
      },
    });
    const snapshot = () => prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: draft.id },
      include: { items: { include: { allocations: true } }, charges: true, payment_terms: true, changes: true },
    });
    const before = await snapshot();

    await expect(addToDraft(
      "FRAGRANCE",
      itemOf("general-local").id,
      await candidateDraftAction("general-local", supplier.slug),
      actorWith(PERMISSIONS.purchase.fragranceWrite),
      actorEmail,
    )).rejects.toMatchObject({ statusCode: 403, message: "Anda tidak memiliki akses ke Kebutuhan dari WO ini" });

    expect(JSON.parse(JSON.stringify(await snapshot()))).toEqual(JSON.parse(JSON.stringify(before)));
  });

  test("an unknown or trashed item id is the candidate access denial (403) on the read path, and 404 on approve (lockWritableItem)", async () => {
    await expect(listSuppliers("LOCAL", randomUUID(), systemActor)).rejects.toMatchObject({ statusCode: 403 });
    await expect(approveWorkOrder("LOCAL", randomUUID(), { work_order_id: 1, expected_version: 1, month: 8, year: 2026 }, systemActor, actorEmail)).rejects.toMatchObject({ statusCode: 404 });
    await prisma.item.update({ where: { id: itemOf("general-local").id }, data: { deleted_at: new Date() } });
    await expect(listSuppliers("LOCAL", itemOf("general-local").id, systemActor)).rejects.toMatchObject({ statusCode: 403 });
  });

  test("installed Prisma reports deterministic interactive transaction expiry metadata", async () => {
    const startedAt = Date.now();
    let caught: unknown;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ slept: string }>>`SELECT pg_sleep(0.1)::text AS slept`;
      }, { timeout: 50 });
    } catch (error) {
      caught = error;
    }

    expect(Date.now() - startedAt).toBeLessThan(2_000);
    expect(caught).toMatchObject({
      code: "P2028",
      meta: { operation: "commit", timeout: 50, timeTaken: expect.any(Number) },
    });
  });

  const ROLLBACK_SENTINEL = new Error("rollback");
  const draftWorkOrder = async (key: string) => {
    const item = itemOf(key);
    const current = await workOrderOf(key);
    const workOrder = await prisma.rMWorkOrder.update({
      where: { id: current.id },
      data: { status: "DRAFT", approved_by: null, approved_at: null, exchange_rate_history_id: null },
    });
    await submitUnitsOf([workOrder.id]); // BR25: only a DIAJUKAN unit approves
    return { item, body: { work_order_id: workOrder.id, expected_version: workOrder.version, month: 8, year: 2026 } };
  };
  const clearLocks = () => prisma.rMWorkOrder.updateMany({ where: { item: { sku: { startsWith: PREFIX } } }, data: { exchange_rate_history_id: null } });
  const seedSnapshot = (data: { usd: number; cny: number; eur: number; jpy: number | null; at: string }) =>
    prisma.exchangeRateHistory.create({ data: { usd_sell: data.usd, cny_sell: data.cny, eur_sell: data.eur, jpy_sell: data.jpy, fetched_at: new Date(data.at) } });

  test("rate lock: approve locks the latest VALID snapshot (skipping zero/incomplete rows) and logs its date", async () => {
    const seeded: string[] = [];
    try {
      await seedSnapshot({ usd: 15000, cny: 2100, eur: 17000, jpy: 100, at: "2090-05-01T01:00:00Z" }).then((r) => seeded.push(r.id));
      const valid = await seedSnapshot({ usd: 16000, cny: 2200, eur: 17500, jpy: 108, at: "2090-05-02T01:00:00Z" });
      seeded.push(valid.id);
      await seedSnapshot({ usd: 0, cny: 2210, eur: 17510, jpy: 109, at: "2090-05-03T01:00:00Z" }).then((r) => seeded.push(r.id));
      await seedSnapshot({ usd: 16100, cny: 2210, eur: 17510, jpy: null, at: "2090-05-04T01:00:00Z" }).then((r) => seeded.push(r.id));
      const { item, body } = await draftWorkOrder("general-local");
      await approveWorkOrder("LOCAL", item.id, body, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(wo.exchange_rate_history_id).toBe(valid.id);
      const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: body.work_order_id, type: "APPROVED" }, orderBy: { created_at: "desc" } });
      expect(change.after).toMatchObject({ exchange_rate_history_id: valid.id, exchange_rate_fetched_at: "2090-05-02T01:00:00.000Z" });
    } finally {
      await clearLocks();
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });

  test("rate lock: approve with no valid snapshot at all leaves the lock null (isolated: rolled back)", async () => {
    const { item, body } = await draftWorkOrder("general-import");
    let locked: string | null | undefined;
    let status: string | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.rMWorkOrder.updateMany({ data: { exchange_rate_history_id: null } });
      await tx.exchangeRateHistory.deleteMany({});
      const approved = await approveWorkOrderWithClient(tx, { id: item.id, itemType: "RM" }, body, actorEmail, null);
      const wo = await tx.rMWorkOrder.findUniqueOrThrow({ where: { id: approved.id ?? body.work_order_id } });
      locked = wo.exchange_rate_history_id; status = wo.status;
      throw ROLLBACK_SENTINEL;
    }).catch((error: unknown) => { if (error !== ROLLBACK_SENTINEL) throw error; });
    expect(status).toBe("APPROVED");
    expect(locked).toBeNull();
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } })).status).toBe("DRAFT");
  });

  test("rate lock: editing the quantity of an APPROVED Work Order demotes it to DRAFT and clears the lock; re-approval locks afresh", async () => {
    const seeded: string[] = [];
    try {
      const first = await seedSnapshot({ usd: 16000, cny: 2200, eur: 17500, jpy: 108, at: "2090-06-01T01:00:00Z" });
      seeded.push(first.id);
      const { item, body } = await draftWorkOrder("general-local");
      await approveWorkOrder("LOCAL", item.id, body, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      const approved = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(approved.exchange_rate_history_id).toBe(first.id);

      // BR22: the maker revokes before the quantity changes, then signs again.
      // The row is demoted as the save of the item Work Order does (DRAFT, lock cleared, version up).
      await withdrawUnitsOf([approved.id]);
      await prisma.rMWorkOrder.update({
        where: { id: approved.id },
        data: { quantity: 2, status: "DRAFT", approved_by: null, approved_at: null, approved_by_name: null, approved_signature_id: null, exchange_rate_history_id: null, version: { increment: 1 } },
      });
      await submitUnitsOf([approved.id]);
      const demoted = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(demoted).toMatchObject({ status: "DRAFT", exchange_rate_history_id: null });

      const second = await seedSnapshot({ usd: 16500, cny: 2300, eur: 18000, jpy: 110, at: "2090-06-02T01:00:00Z" });
      seeded.push(second.id);
      await approveWorkOrder("LOCAL", item.id, { ...body, expected_version: demoted.version }, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } })).exchange_rate_history_id).toBe(second.id);
    } finally {
      await clearLocks();
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });

  test("rate lock: bucket rows expose the locked snapshot for APPROVED Work Orders and null for DRAFT", async () => {
    const seeded: string[] = [];
    try {
      const snapshot = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-06-01T01:00:00Z") } });
      seeded.push(snapshot.id);
      const localWo = await workOrderOf("general-local");
      await prisma.rMWorkOrder.update({ where: { id: localWo.id }, data: { exchange_rate_history_id: snapshot.id } });
      const importWo = await workOrderOf("general-import");
      await prisma.rMWorkOrder.update({ where: { id: importWo.id }, data: { status: "DRAFT", approved_by: null, approved_at: null, exchange_rate_history_id: null } });

      const local = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
      const imported = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
      expect(local.find((row) => row.item?.id === itemOf("general-local").id)?.locked_rate).toEqual({
        rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date("2090-06-01T01:00:00Z"),
      });
      expect(imported.find((row) => row.item?.id === itemOf("general-import").id)?.locked_rate).toBeNull();

      // A DRAFT row that still points at a snapshot (legacy data) must not expose it.
      await prisma.rMWorkOrder.update({ where: { id: importWo.id }, data: { exchange_rate_history_id: snapshot.id } });
      const draftStillNull = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
      expect(draftStillNull.find((row) => row.item?.id === itemOf("general-import").id)?.locked_rate).toBeNull();

      // An APPROVED row locked to an invalid snapshot (USD 0) maps to null instead of failing the response contract.
      const zero = await prisma.exchangeRateHistory.create({ data: { usd_sell: 0, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-06-10T01:00:00Z") } });
      seeded.push(zero.id);
      await prisma.rMWorkOrder.update({ where: { id: localWo.id }, data: { exchange_rate_history_id: zero.id } });
      const localZero = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
      expect(localZero.find((row) => row.item?.id === itemOf("general-local").id)?.locked_rate).toBeNull();
    } finally {
      await clearLocks();
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });
});
