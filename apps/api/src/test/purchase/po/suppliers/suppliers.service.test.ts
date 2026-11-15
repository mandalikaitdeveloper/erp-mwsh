import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { findMergeDrafts, listSuppliersForRmWithClient } from "../../../../modules/application/purchase/po/suppliers/suppliers.service.js";
import { rmItems } from "../../purchase-item.fixture.js";

const listSuppliersForRm = (rmSlug: string) => listSuppliersForRmWithClient(prisma, rmSlug);

const PREFIX = "RM-SUP-SVC-";
const SLUG_PREFIX = "rm-sup-svc-";
const ACTOR = "suppliers-svc@test.local";

const RM_ID = `${SLUG_PREFIX}001`;
const RM_SLUG = `${SLUG_PREFIX}001`;
const DRAFT_RM_ID = `${SLUG_PREFIX}draft`;

const cleanup = async (): Promise<void> => {
  await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: SLUG_PREFIX } } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplierMaterial.deleteMany({
    where: {
      OR: [
        { raw_material: { slug: { startsWith: SLUG_PREFIX } } },
        { supplier: { slug: { startsWith: SLUG_PREFIX } } },
      ],
    },
  });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } });
  await rmItems.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.unit.deleteMany({ where: { slug: `${SLUG_PREFIX}kg` } });
};

beforeEach(async () => {
  await cleanup();

  const unit = await prisma.unit.create({
    data: { slug: `${SLUG_PREFIX}kg`, name: "KG" },
  });
  const rm = await rmItems.create({
    data: {
      id: RM_ID,
      slug: RM_SLUG,
      barcode: `${PREFIX}001`,
      name: "RM Candidate Svc",
      unit_id: unit.id,
      is_others: false,
      updated_by: ACTOR,
    },
  });
  await rmItems.create({
    data: {
      id: DRAFT_RM_ID,
      slug: DRAFT_RM_ID,
      barcode: `${PREFIX}DRAFT`,
      name: "RM Candidate Draft",
      is_others: false,
      updated_by: ACTOR,
    },
  });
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

  await prisma.supplierMaterial.createMany({
    data: [
      {
        supplier_id: supplierA.id,
        currency: supplierA.currency,
        raw_material_id: rm.id,
        unit_price: 1500,
        min_buy: 20,
        lead_time: 10,
        is_preferred: true,
      },
      {
        supplier_id: supplierB.id,
        currency: supplierB.currency,
        raw_material_id: rm.id,
        unit_price: 1200,
        min_buy: 5,
        lead_time: 3,
        is_preferred: false,
      },
    ],
  });
  await prisma.rMWorkOrder.createMany({
    data: [
      {
        rm_id: RM_ID,
        month: 8,
        year: 2026,
        quantity: 250,
        status: "APPROVED",
        approved_by: ACTOR,
        approved_at: new Date(),
        created_by: ACTOR,
      },
      {
        rm_id: DRAFT_RM_ID,
        month: 8,
        year: 2026,
        quantity: 999,
        status: "DRAFT",
        created_by: ACTOR,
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
    await prisma.supplierMaterial.createMany({
      data: created.map((supplier, index) => ({
        supplier_id: supplier.id,
        currency: "IDR",
        raw_material_id: RM_ID,
        unit_price: index + 1,
        is_preferred: false,
      })),
    });

    expect((await listSuppliersForRm(RM_SLUG)).suppliers).toHaveLength(500);
  });

  test("listSuppliersForRm sorts suppliers by unit_price ascending", async () => {
    const result = await listSuppliersForRm(RM_SLUG);

    expect(result.rm_slug).toBe(RM_SLUG);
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
    // A holds the RM in an older draft and has a newer draft with another RM: the RM draft wins (BR-1).
    const holding = await draft("po-a-rm", supplierA.id, 1, { created_at: new Date(Date.now() - 60_000) });
    await prisma.purchaseOrderItem.create({ data: { slug: `${SLUG_PREFIX}poi-a`, po_id: holding.id, rm_id: RM_ID, rm_name_snapshot: "RM", ordered_qty: 1, unit_price: 1 } });
    const newer = await draft("po-a-other", supplierA.id, 1);
    await prisma.purchaseOrderItem.create({ data: { slug: `${SLUG_PREFIX}poi-a2`, po_id: newer.id, rm_id: DRAFT_RM_ID, rm_name_snapshot: "RM", ordered_qty: 1, unit_price: 1 } });
    // B has only a draft of another RM in another currency: no merge target.
    await draft("po-b-usd", supplierB.id, 15800, { currency: "USD" });

    const result = await listSuppliersForRm(RM_SLUG);
    const bySlug = new Map(result.suppliers.map((supplier) => [supplier.supplier_slug, supplier.merge_draft]));
    expect(bySlug.get(supplierA.slug)).toEqual({ slug: holding.slug, exchange_rate: 1 });
    expect(bySlug.get(supplierB.slug)).toBeNull();

    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: holding.id } });
    await prisma.purchaseOrder.delete({ where: { id: holding.id } });
    expect((await listSuppliersForRm(RM_SLUG)).suppliers.find((supplier) => supplier.supplier_slug === supplierA.slug)?.merge_draft)
      .toEqual({ slug: newer.slug, exchange_rate: 1 });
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
    const picked = await findMergeDrafts(counting, RM_SLUG, [
      { supplier_slug: supplierA.slug, currency: "IDR" },
      { supplier_slug: `${SLUG_PREFIX}supplier-b`, currency: "IDR" },
    ]);
    expect([...picked.keys()]).toEqual([supplierA.slug]);
    expect(picked.get(supplierA.slug)?.slug).toBe(`${SLUG_PREFIX}bulk-0`);
    expect(returned).toEqual([1]);
  });

  test("listSuppliersForRm throws NotFoundError for an unknown rm slug", async () => {
    await expect(listSuppliersForRm("no-such-rm")).rejects.toBeInstanceOf(NotFoundError);
  });
});
