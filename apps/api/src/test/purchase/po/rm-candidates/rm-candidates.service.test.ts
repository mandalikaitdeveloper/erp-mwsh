import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import {
  listCandidates,
  listSuppliersForRm,
} from "../../../../modules/application/purchase/po/rm-candidates/rm-candidates.service.js";

const PREFIX = "RM-CAND-SVC-";
const SLUG_PREFIX = "rm-cand-svc-";
const ACTOR = "rm-candidates-svc@test.local";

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
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.unit.deleteMany({ where: { slug: `${SLUG_PREFIX}kg` } });
};

beforeEach(async () => {
  await cleanup();

  const unit = await prisma.unit.create({
    data: { slug: `${SLUG_PREFIX}kg`, name: "KG" },
  });
  const rm = await prisma.rawMaterial.create({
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
  await prisma.rawMaterial.create({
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
        raw_material_id: rm.id,
        unit_price: 1500,
        min_buy: 20,
        lead_time: 10,
        is_preferred: true,
      },
      {
        supplier_id: supplierB.id,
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

describe("rm-candidates.service", () => {
  test("listCandidates returns approved work orders for the given month/year", async () => {
    const rows = await listCandidates({ month: 8, year: 2026 });
    const row = rows.find((candidate) => candidate.rm_slug === RM_SLUG);

    expect(row).toBeDefined();
    expect(row).toMatchObject({
      rm_slug: RM_SLUG,
      rm_code: `${PREFIX}001`,
      rm_name: "RM Candidate Svc",
      uom: "KG",
      month: 8,
      year: 2026,
      approved_qty: 250,
    });
    expect(rows.find((candidate) => candidate.rm_slug === DRAFT_RM_ID)).toBeUndefined();
  });

  test("listCandidates excludes a different month/year", async () => {
    const rows = await listCandidates({ month: 1, year: 2026 });

    expect(rows.find((candidate) => candidate.rm_slug === RM_SLUG)).toBeUndefined();
  });

  test("listCandidates excludes an RM that already has an active PO line", async () => {
    const supplier = await prisma.supplier.findFirstOrThrow({ where: { slug: `${SLUG_PREFIX}supplier-a` } });
    const po = await prisma.purchaseOrder.create({
      data: {
        slug: `${SLUG_PREFIX}po-active`,
        supplier_id: supplier.id,
        source: "MANUAL",
        status: "DRAFT",
        currency: "IDR",
        exchange_rate: 1,
        version: 1,
        po_date: new Date(),
        total_amount: 250 * 1500,
        total_amount_idr: 250 * 1500,
        created_by: ACTOR,
        updated_by: ACTOR,
        items: {
          create: [{
            slug: `${SLUG_PREFIX}po-item-active`,
            rm_id: RM_ID,
            rm_code_snapshot: `${PREFIX}001`,
            rm_name_snapshot: "RM Candidate Svc",
            rm_uom_snapshot: "KG",
            ordered_qty: 250,
            manual_qty: 250,
            unit_price: 1500,
          }],
        },
      },
    });

    const rows = await listCandidates({ month: 8, year: 2026 });
    expect(rows.find((candidate) => candidate.rm_slug === RM_SLUG)).toBeUndefined();

    await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "CANCELLED" } });
    const rowsAfterCancel = await listCandidates({ month: 8, year: 2026 });
    expect(rowsAfterCancel.find((candidate) => candidate.rm_slug === RM_SLUG)).toBeDefined();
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

  test("listSuppliersForRm throws NotFoundError for an unknown rm slug", async () => {
    await expect(listSuppliersForRm("no-such-rm")).rejects.toBeInstanceOf(NotFoundError);
  });
});
