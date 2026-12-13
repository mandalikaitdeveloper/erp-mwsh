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

const prefix = "rm-candidates-svc-";
const actorEmail = "candidates-service@test.local";
const actorWith = (...perms: string[]): RequestUser => ({
  id: `${prefix}actor`, role: "staff", perms, email: actorEmail, is_system: false,
});
const systemActor: RequestUser = { ...actorWith(), is_system: true };

// BR24: the list shows only the WOs of DIAJUKAN or DIRILIS units. Every list call of this file first signs the units of the
// fixture WOs against their current content, one call at a time (the fixture replaces rows).
let listQueue: Promise<unknown> = Promise.resolve();
const listCandidates: typeof listCandidatesRaw = (...args) => {
  const run = listQueue.then(async () => {
    const ids = (await prisma.rMWorkOrder.findMany({ where: { rm_id: { startsWith: prefix } }, select: { id: true } })).map((row) => row.id);
    if (ids.length > 0) await releaseUnitsOf(ids);
    return listCandidatesRaw(...args);
  });
  listQueue = run.catch(() => undefined);
  return run;
};

const clean = async (): Promise<void> => {
  await cleanupUnitFixtures();
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { rm: { slug: { startsWith: prefix } } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { rm: { slug: { startsWith: prefix } } } });
  await prisma.purchaseOrder.deleteMany({ where: { supplier: { slug: { startsWith: prefix } } } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: prefix } } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: prefix } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
};

const createCandidate = async (
  key: string,
  isFragrance: boolean,
  source: "LOCAL" | "IMPORT",
  month = 8,
  year = 2026,
): Promise<void> => {
  const rm = await prisma.rawMaterial.create({
    data: { id: `${prefix}${key}`, slug: `${prefix}${key}`, name: key, is_others: false, updated_by: actorEmail },
  });
  const supplier = await prisma.supplier.create({
    data: {
      code: `CSV-${key}`.slice(0, 15), slug: `${prefix}supplier-${key}`, name: key,
      source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance, updated_by: actorEmail,
    },
  });
  await prisma.supplierMaterial.create({
    data: { raw_material_id: rm.id, supplier_id: supplier.id, currency: supplier.currency, unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true },
  });
  await prisma.rMWorkOrder.create({
    data: { rm_id: rm.id, month, year, quantity: 1, status: "APPROVED", approved_by: actorEmail, approved_at: new Date(), created_by: actorEmail },
  });
};

const candidateDraftAction = async (rmSlug: string, supplierSlug: string) => {
  const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: rmSlug } });
  const workOrder = await prisma.rMWorkOrder.findUniqueOrThrow({
    where: { rm_id_month_year: { rm_id: rm.id, month: 8, year: 2026 } },
  });
  return {
    supplier_slug: supplierSlug, qty: 1, unit_price: 1, currency: "IDR" as const,
    work_order_id: workOrder.id, expected_work_order_version: workOrder.version, month: 8, year: 2026,
    idempotency_key: randomUUID(),
  };
};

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
      listCandidates("FRAGRANCE", period, actorWith(PERMISSIONS.purchase.fragranceRead)),
      listCandidates("LOCAL", period, actorWith(PERMISSIONS.purchase.localRead)),
      listCandidates("IMPORT", period, actorWith(PERMISSIONS.purchase.importRead)),
    ]);
    const owned = (rows: Array<{ rm_slug: string }>) => rows.map((row) => row.rm_slug).filter((slug) => slug.startsWith(prefix)).sort();
    const bucketSlugs = [...owned(fragrance), ...owned(local), ...owned(imported)];

    expect(owned(fragrance)).toEqual([`${prefix}fragrance-import`, `${prefix}fragrance-local`].sort());
    expect(owned(local)).toEqual([`${prefix}general-local`]);
    expect(owned(imported)).toEqual([`${prefix}general-import`]);
    expect(bucketSlugs).toHaveLength(4);
    expect(new Set(bucketSlugs).size).toBe(bucketSlugs.length);
  });

  test("bucket rows carry the preferred supplier unit price, currency, and MOQ", async () => {
    await prisma.supplierMaterial.updateMany({
      where: { raw_material: { slug: `${prefix}general-local` } },
      data: { unit_price: 2500.75 },
    });
    const [local, imported] = await Promise.all([
      listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor),
      listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor),
    ]);
    const localRow = local.find((row) => row.rm_slug === `${prefix}general-local`);
    const importRow = imported.find((row) => row.rm_slug === `${prefix}general-import`);
    expect(localRow).toMatchObject({ unit_price: 2500.75, currency: "IDR", min_buy: 1 });
    expect(importRow).toMatchObject({ unit_price: 1, currency: "USD", min_buy: 1 });
  });

  test.each(["DRAFT", "PENDING_APPROVAL"] as const)(
  "keeps an approved Work Order candidate visible when the RM only exists on a %s MANUAL PO",
  async (status) => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}fragrance-import` } });
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-fragrance-import` } });
    await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}active-po`, supplier_id: supplier.id, source: "MANUAL", status,
        currency: "USD", exchange_rate: 1, exchange_rate_date: new Date("2026-09-01"),
        po_date: new Date("2026-09-01"), total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
        created_by: actorEmail, updated_by: actorEmail,
        items: { create: { slug: `${prefix}active-item`, rm_id: rm.id, rm_name_snapshot: rm.name, ordered_qty: 1, manual_qty: 1, unit_price: 1 } },
      },
    });

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.map((row) => row.rm_slug)).toContain(rm.slug);
  },
  );

  // Audit #6: a candidate stays while its own Work Order has quantity left, whatever other PO exist.
  const createWoPo = async (key: string, status: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" | "PARTIALLY_RECEIVED" | "CANCELLED", allocation: { workOrderId: number; qty: number } | null, poDate = "2026-08-05") => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}fragrance-import` } });
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-fragrance-import` } });
    const po = await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}${key}`, supplier_id: supplier.id, source: "FORECAST_WORK_ORDER", status,
        currency: "USD", exchange_rate: 1, exchange_rate_date: new Date(poDate),
        po_date: new Date(poDate), total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
        created_by: actorEmail, updated_by: actorEmail,
        items: { create: { slug: `${prefix}${key}-item`, rm_id: rm.id, rm_name_snapshot: rm.name, ordered_qty: allocation?.qty ?? 1, manual_qty: allocation ? 0 : 1, unit_price: 1 } },
      },
      include: { items: true },
    });
    if (allocation) {
      await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: allocation.workOrderId, po_item_id: po.items[0]!.id, allocated_qty: allocation.qty, created_by: actorEmail },
      });
    }
    return rm;
  };
  const fragranceWorkOrder = () => prisma.rMWorkOrder.findUniqueOrThrow({
    where: { rm_id_month_year: { rm_id: `${prefix}fragrance-import`, month: 8, year: 2026 } },
  });

  test("a reserving PO of another month does not hide this month's Work Order", async () => {
    const rm = await createWoPo("other-month-po", "PARTIALLY_RECEIVED", null, "2026-07-10");
    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    const row = rows.find((candidate) => candidate.rm_slug === rm.slug);
    expect(row).toBeDefined();
    expect(row!.remaining_qty).toBe(1);
  });

  test.each(["DRAFT", "PENDING_APPROVAL", "ORDERED"] as const)(
  "a %s PO that covers the whole Work Order hides the candidate; a partial one leaves the rest",
  async (status) => {
    await prisma.rMWorkOrder.update({ where: { id: (await fragranceWorkOrder()).id }, data: { quantity: 10 } });
    const workOrder = await fragranceWorkOrder();
    const rm = await createWoPo(`partial-${status}`, status, { workOrderId: workOrder.id, qty: 4 });

    const partial = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(partial.find((candidate) => candidate.rm_slug === rm.slug)?.remaining_qty).toBe(6);

    await prisma.pOWorkOrderAllocation.updateMany({ where: { work_order_id: workOrder.id }, data: { allocated_qty: 10 } });
    const covered = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(covered.map((candidate) => candidate.rm_slug)).not.toContain(rm.slug);
  },
  );

  test("audit review F1: 500 fully allocated Work Orders do not push an open one past the candidate limit", async () => {
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-fragrance-import` } });
    const ids = Array.from({ length: 500 }, (_, index) => `${prefix}aa-full-${String(index).padStart(3, "0")}`);
    await prisma.rawMaterial.createMany({ data: ids.map((id) => ({ id, slug: id, name: `aa ${id}`, is_others: false, updated_by: actorEmail })) });
    await prisma.supplierMaterial.createMany({ data: ids.map((id) => ({ raw_material_id: id, supplier_id: supplier.id, currency: supplier.currency, unit_price: 1, is_preferred: true })) });
    await prisma.rMWorkOrder.createMany({ data: ids.map((id) => ({ rm_id: id, month: 8, year: 2026, quantity: 1, status: "APPROVED" as const, created_by: actorEmail })) });
    const po = await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}full-po`, supplier_id: supplier.id, source: "FORECAST_WORK_ORDER", status: "ORDERED",
        currency: "USD", exchange_rate: 1, exchange_rate_date: new Date("2026-08-05"),
        po_date: new Date("2026-08-05"), total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
        created_by: actorEmail, updated_by: actorEmail,
      },
    });
    await prisma.purchaseOrderItem.createMany({ data: ids.map((id) => ({ slug: `${id}-item`, po_id: po.id, rm_id: id, rm_name_snapshot: id, ordered_qty: 1, manual_qty: 0, unit_price: 1 })) });
    const items = await prisma.purchaseOrderItem.findMany({ where: { po_id: po.id }, select: { id: true, rm_id: true } });
    const workOrders = await prisma.rMWorkOrder.findMany({ where: { rm_id: { in: ids } }, select: { id: true, rm_id: true } });
    const woByRm = new Map(workOrders.map((wo) => [wo.rm_id, wo.id]));
    await prisma.pOWorkOrderAllocation.createMany({ data: items.map((item) => ({ work_order_id: woByRm.get(item.rm_id)!, po_item_id: item.id, allocated_qty: 1, created_by: actorEmail })) });

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);

    expect(rows.map((row) => row.rm_slug)).toContain(`${prefix}fragrance-import`);
    expect(rows.some((row) => row.rm_slug.startsWith(`${prefix}aa-full-`))).toBe(false);
  });

  test("audit review F3: a candidate names the active PO of this month that holds its RM (BR-1)", async () => {
    await prisma.rMWorkOrder.update({ where: { id: (await fragranceWorkOrder()).id }, data: { quantity: 10 } });
    const workOrder = await fragranceWorkOrder();
    const rm = await createWoPo("active-this-month", "ORDERED", { workOrderId: workOrder.id, qty: 4 }, new Date().toISOString().slice(0, 10));

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    const row = rows.find((candidate) => candidate.rm_slug === rm.slug)!;

    expect(row.remaining_qty).toBe(6);
    expect(row.active_po).toMatchObject({ slug: `${prefix}active-this-month`, status: "ORDERED", supplier_slug: `${prefix}supplier-fragrance-import` });
  });

  test("security: an active PO of a category the actor cannot read is shown without its slug, number, or supplier", async () => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}fragrance-import` } });
    const localSupplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-general-local` } });
    await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}local-active`, supplier_id: localSupplier.id, source: "FORECAST_WORK_ORDER", status: "ORDERED",
        currency: "IDR", exchange_rate: 1, exchange_rate_date: new Date(), po_date: new Date(),
        total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
        created_by: actorEmail, updated_by: actorEmail,
        items: { create: { slug: `${prefix}local-active-item`, rm_id: rm.id, rm_name_snapshot: rm.name, ordered_qty: 1, manual_qty: 1, unit_price: 1 } },
      },
    });

    const fragranceOnly = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, actorWith(PERMISSIONS.purchase.fragranceRead));
    expect(fragranceOnly.find((row) => row.rm_slug === rm.slug)?.active_po).toEqual({ slug: null, po_number: null, status: "ORDERED", supplier_slug: null });

    const both = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, actorWith(PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.localRead));
    expect(both.find((row) => row.rm_slug === rm.slug)?.active_po).toMatchObject({ slug: `${prefix}local-active`, supplier_slug: `${prefix}supplier-general-local` });
  });

  test("a candidate without an active PO this month has active_po null", async () => {
    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((candidate) => candidate.rm_slug === `${prefix}fragrance-import`)?.active_po).toBeNull();
  });

  test("issue #359: a MANUAL PO of this month is not the active PO of a candidate (BR-1)", async () => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}fragrance-import` } });
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-fragrance-import` } });
    await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}manual-active`, supplier_id: supplier.id, source: "MANUAL", status: "DRAFT",
        currency: "USD", exchange_rate: 1, exchange_rate_date: new Date(), po_date: new Date(),
        total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1,
        created_by: actorEmail, updated_by: actorEmail,
        items: { create: { slug: `${prefix}manual-active-item`, rm_id: rm.id, rm_name_snapshot: rm.name, ordered_qty: 1, manual_qty: 1, unit_price: 1 } },
      },
    });

    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((candidate) => candidate.rm_slug === rm.slug)?.active_po).toBeNull();
  });

  test("a CANCELLED PO allocation does not count against the Work Order", async () => {
    const workOrder = await fragranceWorkOrder();
    const rm = await createWoPo("cancelled-po", "CANCELLED", { workOrderId: workOrder.id, qty: 1 });
    const rows = await listCandidates("FRAGRANCE", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((candidate) => candidate.rm_slug === rm.slug)?.remaining_qty).toBe(1);
  });

  test("listCandidates denies a non-system actor without the exact category read permission", async () => {
    await expect(listCandidates(
      "FRAGRANCE",
      { month: 8, year: 2026 },
      actorWith(PERMISSIONS.purchase.localRead),
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.fragranceRead}`,
    });
  });

  test("listCandidates preserves the system bypass", async () => {
    const rows = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
    expect(rows.map((row) => row.rm_slug)).toContain(`${prefix}general-import`);
  });

  test("includes DRAFT Work Orders as candidates but rejects adding them to PO", async () => {
    const rmSlug = `${prefix}general-local`;
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: rmSlug } });
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-general-local` } });
    await prisma.rMWorkOrder.update({
      where: { rm_id_month_year: { rm_id: rm.id, month: 8, year: 2026 } },
      data: { status: "DRAFT", approved_by: null, approved_at: null },
    });

    const rows = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
    expect(rows.find((row) => row.rm_slug === rmSlug)).toMatchObject({ work_order_status: "DRAFT", work_order_quantity: 1 });
    await expect(addToDraft(
      "LOCAL", rmSlug, await candidateDraftAction(rmSlug, supplier.slug),
      actorWith(PERMISSIONS.purchase.localWrite), actorEmail,
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(await prisma.purchaseOrder.count({ where: { supplier_id: supplier.id } })).toBe(0);
  });

  test("listSuppliers denies a non-system actor without the exact category read permission", async () => {
    await expect(listSuppliers(
      "LOCAL",
      `${prefix}general-local`,
      actorWith(PERMISSIONS.purchase.importRead),
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.localRead}`,
    });
  });

  test("listSuppliers preserves the system bypass", async () => {
    const result = await listSuppliers("LOCAL", `${prefix}general-local`, systemActor);
    expect(result.rm_slug).toBe(`${prefix}general-local`);
  });

  test("addToDraft checks exact category write permission before candidate data lookup", async () => {
    await expect(addToDraft(
      "FRAGRANCE",
      `${prefix}missing`,
      { supplier_slug: `${prefix}supplier-missing`, qty: 1, unit_price: 1, currency: "IDR", work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026, idempotency_key: randomUUID() },
      actorWith(PERMISSIONS.purchase.localWrite),
      actorEmail,
    )).rejects.toMatchObject({
      statusCode: 403,
      message: `Permission required: ${PERMISSIONS.purchase.fragranceWrite}`,
    });
  });

  test("cross-bucket candidate targeting a supplier with a legacy PAID Draft is forbidden without mutation", async () => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}general-local` } });
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${prefix}supplier-general-local` } });
    const draft = await prisma.purchaseOrder.create({
      data: {
        slug: `${prefix}paid-draft`, supplier_id: supplier.id, source: "MANUAL", status: "DRAFT",
        currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(),
        total_amount: 1, total_amount_idr: 1, supplier_payable_amount: 1, supplier_payable_amount_idr: 1, created_by: actorEmail, updated_by: actorEmail,
        items: { create: { slug: `${prefix}paid-item`, rm_id: rm.id, rm_name_snapshot: rm.name, ordered_qty: 1, manual_qty: 1, unit_price: 1 } },
        payment_terms: { create: { slug: `${prefix}paid-term`, percent_of_total: 100, due_date: new Date("2026-08-31"), amount: 1, amount_idr: 1, status: "PAID", paid_at: new Date(), paid_by: actorEmail, paid_amount: 1, paid_amount_idr: 1, sort_order: 0 } },
      },
    });
    const snapshot = () => prisma.purchaseOrder.findUniqueOrThrow({
      where: { id: draft.id },
      include: { items: { include: { allocations: true } }, charges: true, payment_terms: true, changes: true },
    });
    const before = await snapshot();

    await expect(addToDraft(
      "FRAGRANCE",
      rm.slug,
      await candidateDraftAction(rm.slug, supplier.slug),
      actorWith(PERMISSIONS.purchase.fragranceWrite),
      actorEmail,
    )).rejects.toMatchObject({ statusCode: 403, message: "Anda tidak memiliki akses ke Kebutuhan dari WO ini" });

    expect(JSON.parse(JSON.stringify(await snapshot()))).toEqual(JSON.parse(JSON.stringify(before)));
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
  const draftWorkOrder = async (rmSlug: string) => {
    const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: rmSlug } });
    const workOrder = await prisma.rMWorkOrder.update({
      where: { rm_id_month_year: { rm_id: rm.id, month: 8, year: 2026 } },
      data: { status: "DRAFT", approved_by: null, approved_at: null, exchange_rate_history_id: null },
    });
    await submitUnitsOf([workOrder.id]); // BR25: only a DIAJUKAN unit approves
    return { rm, body: { work_order_id: workOrder.id, expected_version: workOrder.version, month: 8, year: 2026 } };
  };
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
      const { body } = await draftWorkOrder(`${prefix}general-local`);
      await approveWorkOrder("LOCAL", `${prefix}general-local`, body, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(wo.exchange_rate_history_id).toBe(valid.id);
      const change = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: body.work_order_id, type: "APPROVED" }, orderBy: { created_at: "desc" } });
      expect(change.after).toMatchObject({ exchange_rate_history_id: valid.id, exchange_rate_fetched_at: "2090-05-02T01:00:00.000Z" });
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { rm_id: { startsWith: prefix } }, data: { exchange_rate_history_id: null } });
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });

  test("rate lock: approve with no valid snapshot at all leaves the lock null (isolated: rolled back)", async () => {
    const { rm, body } = await draftWorkOrder(`${prefix}general-import`);
    let locked: string | null | undefined;
    let status: string | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.rMWorkOrder.updateMany({ data: { exchange_rate_history_id: null } });
      await tx.exchangeRateHistory.deleteMany({});
      const approved = await approveWorkOrderWithClient(tx, { id: rm.id }, body, actorEmail, null);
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
      const { body } = await draftWorkOrder(`${prefix}general-local`);
      await approveWorkOrder("LOCAL", `${prefix}general-local`, body, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      const approved = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } });
      expect(approved.exchange_rate_history_id).toBe(first.id);

      // BR22: the maker revokes before the quantity changes, then signs again.
      // The save service writes item Work Orders only (BR3): the old row is demoted as the old save did (DRAFT, lock cleared, version up).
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
      await approveWorkOrder("LOCAL", `${prefix}general-local`, { ...body, expected_version: demoted.version }, actorWith(PERMISSIONS.purchase.localCandidateApprove), actorEmail);
      expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: body.work_order_id } })).exchange_rate_history_id).toBe(second.id);
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { rm_id: { startsWith: prefix } }, data: { exchange_rate_history_id: null } });
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });

  test("rate lock: bucket rows expose the locked snapshot for APPROVED Work Orders and null for DRAFT", async () => {
    const seeded: string[] = [];
    try {
      const snapshot = await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-06-01T01:00:00Z") } });
      seeded.push(snapshot.id);
      const localRm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}general-local` } });
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: localRm.id, month: 8, year: 2026 } }, data: { exchange_rate_history_id: snapshot.id } });
      const importRm = await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: `${prefix}general-import` } });
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: importRm.id, month: 8, year: 2026 } }, data: { status: "DRAFT", approved_by: null, approved_at: null, exchange_rate_history_id: null } });

      const local = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
      const imported = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
      expect(local.find((row) => row.rm_slug === `${prefix}general-local`)?.locked_rate).toEqual({
        rates: { USD: 16000, CNY: 2200, EUR: 17500, JPY: 108 }, fetched_at: new Date("2090-06-01T01:00:00Z"),
      });
      expect(imported.find((row) => row.rm_slug === `${prefix}general-import`)?.locked_rate).toBeNull();

      // A DRAFT row that still points at a snapshot (legacy data) must not expose it.
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: importRm.id, month: 8, year: 2026 } }, data: { exchange_rate_history_id: snapshot.id } });
      const draftStillNull = await listCandidates("IMPORT", { month: 8, year: 2026 }, systemActor);
      expect(draftStillNull.find((row) => row.rm_slug === `${prefix}general-import`)?.locked_rate).toBeNull();

      // An APPROVED row locked to an invalid snapshot (USD 0) maps to null instead of failing the response contract.
      const zero = await prisma.exchangeRateHistory.create({ data: { usd_sell: 0, cny_sell: 2200, eur_sell: 17500, jpy_sell: 108, fetched_at: new Date("2090-06-10T01:00:00Z") } });
      seeded.push(zero.id);
      await prisma.rMWorkOrder.update({ where: { rm_id_month_year: { rm_id: localRm.id, month: 8, year: 2026 } }, data: { exchange_rate_history_id: zero.id } });
      const localZero = await listCandidates("LOCAL", { month: 8, year: 2026 }, systemActor);
      expect(localZero.find((row) => row.rm_slug === `${prefix}general-local`)?.locked_rate).toBeNull();
    } finally {
      await prisma.rMWorkOrder.updateMany({ where: { rm_id: { startsWith: prefix } }, data: { exchange_rate_history_id: null } });
      if (seeded.length > 0) await prisma.exchangeRateHistory.deleteMany({ where: { id: { in: seeded } } });
    }
  });
});
