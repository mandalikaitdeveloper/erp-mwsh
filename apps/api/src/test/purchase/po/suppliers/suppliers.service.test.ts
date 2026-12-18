import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { legacyRm } from "../../../fixtures/legacy-rows.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { findMergeDrafts, listSuppliersForItemWithClient } from "../../../../modules/application/purchase/po/suppliers/suppliers.service.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// S4-1 T10: the supplier comparison and the merge draft read `item_suppliers` and item lines (BR3, BR12).
const SLUG_PREFIX = "rm-sup-svc-";
const ACTOR = "suppliers-svc@test.local";
const fixture = poItemFixture(SLUG_PREFIX);

let item: PoItemRef;
let draftItem: PoItemRef;
const listSuppliersForRm = (itemId: string) => listSuppliersForItemWithClient(prisma, itemId);
// A PO line on an item in its item unit, as a draft save writes it (BR6, BR8).
const itemLine = (slug: string, poId: string, ref: PoItemRef) => ({
  slug, po_id: poId, item_id: ref.id, item_type: "RM" as const, unit_id: ref.unitId, item_unit_ratio_n: 1, item_unit_ratio_d: 1,
  rm_code_snapshot: ref.sku, rm_name_snapshot: "RM", ordered_qty: 1, unit_price: 1,
});

const cleanup = async (): Promise<void> => {
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: SLUG_PREFIX } } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await legacyRm.deleteMany({ where: { id: { startsWith: SLUG_PREFIX } } });
  await prisma.itemSupplier.deleteMany({ where: { supplier: { slug: { startsWith: SLUG_PREFIX } } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await fixture.cleanup();
};

beforeEach(async () => {
  await cleanup();

  item = await fixture.createItem(`${SLUG_PREFIX}001`);
  draftItem = await fixture.createItem(`${SLUG_PREFIX}draft`);
  const supplierA = await prisma.supplier.create({
    data: {
      code: "CND-SVC-A",
      slug: `${SLUG_PREFIX}supplier-a`,
      name: "Candidate Supplier A",
      source: "LOCAL",
      currency: "IDR",
      updated_by: ACTOR,
    },
  });
  const supplierB = await prisma.supplier.create({
    data: {
      code: "CND-SVC-B",
      slug: `${SLUG_PREFIX}supplier-b`,
      name: "Candidate Supplier B",
      source: "LOCAL",
      currency: "IDR",
      updated_by: ACTOR,
    },
  });

  await prisma.itemSupplier.createMany({
    data: [
      {
        supplier_id: supplierA.id,
        currency: supplierA.currency,
        item_id: item.id,
        unit_price: 1500,
        min_buy: 20,
        lead_time: 10,
        is_preferred: true,
      },
      {
        supplier_id: supplierB.id,
        currency: supplierB.currency,
        item_id: item.id,
        unit_price: 1200,
        min_buy: 5,
        lead_time: 3,
        is_preferred: false,
      },
    ],
  });
});

afterEach(cleanup);

describe("suppliers.service", () => {
  test("limits supplier comparisons to the module capacity", async () => {
    const suppliers = Array.from({ length: 501 }, (_, index) => ({
      code: `SUP-CAP-${String(index).padStart(3, "0")}`,
      slug: `${SLUG_PREFIX}cap-${index}`,
      name: `Supplier Cap ${String(index).padStart(3, "0")}`,
      source: "LOCAL" as const,
      currency: "IDR" as const,
      updated_by: ACTOR,
    }));
    await prisma.supplier.createMany({ data: suppliers });
    const created = await prisma.supplier.findMany({
      where: { slug: { startsWith: `${SLUG_PREFIX}cap-` } },
      select: { id: true },
    });
    await prisma.itemSupplier.createMany({
      data: created.map((supplier, index) => ({
        supplier_id: supplier.id,
        currency: "IDR",
        item_id: item.id,
        unit_price: index + 1,
        is_preferred: false,
      })),
    });

    expect((await listSuppliersForRm(item.id)).suppliers).toHaveLength(500);
  });

  test("listSuppliersForRm sorts suppliers by unit_price ascending and shows the item, not an RM", async () => {
    const result = await listSuppliersForRm(item.id);

    expect(result.item).toMatchObject({ id: item.id, sku: item.sku, type: "RM" });
    expect(result.item_unit?.id).toBe(item.unitId);
    for (const key of ["rm_slug", "rm_code", "rm_name", "uom"]) expect(Object.keys(result)).not.toContain(key);
    expect(result.suppliers.map((supplier) => supplier.supplier_slug)).toEqual([
      `${SLUG_PREFIX}supplier-b`,
      `${SLUG_PREFIX}supplier-a`,
    ]);
    expect(result.suppliers[0]?.unit_price).toBe(1200);
    expect(result.suppliers[1]?.is_preferred).toBe(true);
  });

  test("each supplier row names the draft Add To PO merges into, or null", async () => {
    const [supplierA, supplierB] = await Promise.all([
      prisma.supplier.findUniqueOrThrow({ where: { slug: `${SLUG_PREFIX}supplier-a` } }),
      prisma.supplier.findUniqueOrThrow({ where: { slug: `${SLUG_PREFIX}supplier-b` } }),
    ]);
    const draft = (slug: string, supplierId: number, rate: number, extra: Partial<Prisma.PurchaseOrderUncheckedCreateInput> = {}) => prisma.purchaseOrder.create({
      data: {
        slug: `${SLUG_PREFIX}${slug}`, supplier_id: supplierId, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: rate,
        po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
        created_by: ACTOR, updated_by: ACTOR, ...extra,
      },
    });
    // A holds the item in an older draft and has a newer draft with another item: the item draft wins (BR-1).
    const holding = await draft("po-a-rm", supplierA.id, 1, { created_at: new Date(Date.now() - 60_000) });
    await prisma.purchaseOrderItem.create({ data: itemLine(`${SLUG_PREFIX}poi-a`, holding.id, item) });
    const newer = await draft("po-a-other", supplierA.id, 1);
    await prisma.purchaseOrderItem.create({ data: itemLine(`${SLUG_PREFIX}poi-a2`, newer.id, draftItem) });
    // B has only a draft of another item in another currency: no merge target.
    await draft("po-b-usd", supplierB.id, 15800, { currency: "USD" });

    const result = await listSuppliersForRm(item.id);
    const bySlug = new Map(result.suppliers.map((supplier) => [supplier.supplier_slug, supplier.merge_draft]));
    expect(bySlug.get(supplierA.slug)).toEqual({ slug: holding.slug, exchange_rate: 1 });
    expect(bySlug.get(supplierB.slug)).toBeNull();

    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: holding.id } });
    await prisma.purchaseOrder.delete({ where: { id: holding.id } });
    expect((await listSuppliersForRm(item.id)).suppliers.find((supplier) => supplier.supplier_slug === supplierA.slug)?.merge_draft)
      .toEqual({ slug: newer.slug, exchange_rate: 1 });
  });

  // BR3: a draft with an old `rm_id` line is never a merge target, even when it is the newest draft of the supplier.
  test("a draft with an old rm_id line is never the merge target", async () => {
    const supplierA = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${SLUG_PREFIX}supplier-a` } });
    const itemDraft = await prisma.purchaseOrder.create({ data: {
      slug: `${SLUG_PREFIX}po-item`, supplier_id: supplierA.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
      po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
      created_by: ACTOR, updated_by: ACTOR, created_at: new Date(Date.now() - 60_000),
    } });
    const oldDraft = await prisma.purchaseOrder.create({ data: {
      slug: `${SLUG_PREFIX}po-old`, supplier_id: supplierA.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
      po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
      created_by: ACTOR, updated_by: ACTOR,
    } });
    // OLD-ROW guard (legacy-rows.ts, BR3): a draft with an old `rm_id` line is never a merge target.
    const oldRm = await legacyRm.create({ data: { id: `${SLUG_PREFIX}old-rm`, slug: `${SLUG_PREFIX}old-rm`, barcode: `${SLUG_PREFIX}old`, name: "Old RM", is_others: false, updated_by: ACTOR } });
    await prisma.purchaseOrderItem.create({ data: { slug: `${SLUG_PREFIX}poi-old`, po_id: oldDraft.id, rm_id: oldRm.id, rm_name_snapshot: "RM", ordered_qty: 1, unit_price: 1 } });

    const picked = await findMergeDrafts(prisma, item.id, [{ supplier_slug: supplierA.slug, currency: "IDR" }]);

    expect(picked.get(supplierA.slug)?.slug).toBe(itemDraft.slug);
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: oldDraft.id } });
    await legacyRm.delete({ where: { id: oldRm.id } });
  });

  test("merge draft lookup returns at most one row per supplier however many drafts exist (Codex r1 A-F2)", async () => {
    const supplierA = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${SLUG_PREFIX}supplier-a` } });
    await prisma.purchaseOrder.createMany({ data: Array.from({ length: 30 }, (_, index) => ({
      slug: `${SLUG_PREFIX}bulk-${index}`, supplier_id: supplierA.id, source: "MANUAL" as const, status: "DRAFT" as const, currency: "IDR" as const,
      exchange_rate: 1, po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
      created_by: ACTOR, updated_by: ACTOR, created_at: new Date(Date.now() - index * 1000),
    })) });
    // Count what the database returns: a load-all implementation fetches 30 draft rows, the bound one fetches 1
    // (Codex r2 A-F3). A client wrapper keeps the real query and records its row count.
    const returned: number[] = [];
    const counting = {
      ...prisma,
      $queryRaw: async <T,>(query: Prisma.Sql) => {
        const rows = await prisma.$queryRaw<T[]>(query);
        returned.push(rows.length);
        return rows;
      },
      purchaseOrder: {
        ...prisma.purchaseOrder,
        findMany: async (args: Prisma.PurchaseOrderFindManyArgs) => {
          const rows = await prisma.purchaseOrder.findMany(args);
          returned.push(rows.length);
          return rows;
        },
      },
    } as unknown as typeof prisma;
    const picked = await findMergeDrafts(counting, item.id, [
      { supplier_slug: supplierA.slug, currency: "IDR" },
      { supplier_slug: `${SLUG_PREFIX}supplier-b`, currency: "IDR" },
    ]);
    expect([...picked.keys()]).toEqual([supplierA.slug]);
    expect(picked.get(supplierA.slug)?.slug).toBe(`${SLUG_PREFIX}bulk-0`);
    expect(returned).toEqual([1]);
  });

  test("listSuppliersForRm throws NotFoundError for an unknown item id", async () => {
    await expect(listSuppliersForRm("no-such-item")).rejects.toBeInstanceOf(NotFoundError);
  });
});
