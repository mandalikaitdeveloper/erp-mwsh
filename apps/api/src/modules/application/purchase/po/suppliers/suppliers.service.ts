import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
  ResponsePurchaseRmSupplierCompareSchema,
  type ResponsePurchaseRmSupplierCompareDTO,
} from "./suppliers.schema.js";

type MergeDraft = { slug: string; exchange_rate: Prisma.Decimal };
export type MergeDraftTarget = { supplier_slug: string; currency: string };

/**
 * Draft that "Add To PO" merges into, per supplier: same supplier and the link currency of the RM (BR8: one
 * PO has one currency). With `poDate` (BR5, the date that BR4 gives the new draft) only a draft whose PO date
 * sits in that month qualifies; a draft of that month that already holds the RM wins (BR-1 allows only that
 * PO), else the newest one. Without `poDate` the caller has no Work Order month: the compare list then keeps
 * the old ranking (this month first, else the newest draft of any month) and shows a hint only.
 * DISTINCT ON returns at most one row per supplier, so the compare list and the merge never load every draft.
 */
export const findMergeDrafts = async (
  client: Prisma.TransactionClient | typeof prisma,
  rmSlug: string,
  targets: readonly MergeDraftTarget[],
  poDate?: Date,
): Promise<Map<string, MergeDraft>> => {
  if (targets.length === 0) return new Map();
  const monthOf = poDate ?? new Date();
  const monthStart = new Date(Date.UTC(monthOf.getUTCFullYear(), monthOf.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(monthOf.getUTCFullYear(), monthOf.getUTCMonth() + 1, 1));
  // BR5: a merge target outside the new draft month is never taken.
  const monthFilter = poDate === undefined ? Prisma.empty : Prisma.sql`AND po.po_date >= ${monthStart} AND po.po_date < ${monthEnd}`;
  const wanted = targets.map((target) => Prisma.sql`(${target.supplier_slug}, ${target.currency})`);
  const rows = await client.$queryRaw<Array<{ supplier_slug: string; slug: string; exchange_rate: Prisma.Decimal }>>(Prisma.sql`
    SELECT DISTINCT ON (s.slug) s.slug AS supplier_slug, po.slug, po.exchange_rate
    FROM purchase_orders po
    JOIN suppliers s ON s.id = po.supplier_id
    JOIN (VALUES ${Prisma.join(wanted)}) AS wanted(supplier_slug, currency)
      ON wanted.supplier_slug = s.slug AND po.currency = CAST(wanted.currency AS "SupplierCurrency")
    WHERE po.status = 'DRAFT' ${monthFilter}
    ORDER BY s.slug,
      (po.po_date >= ${monthStart} AND po.po_date < ${monthEnd} AND EXISTS (
        SELECT 1 FROM purchase_order_items i JOIN raw_materials r ON r.id = i.rm_id
        WHERE i.po_id = po.id AND r.slug = ${rmSlug}
      )) DESC,
      po.created_at DESC, po.id ASC
  `);
  return new Map(rows.map((row) => [row.supplier_slug, { slug: row.slug, exchange_rate: row.exchange_rate }]));
};

const MAX_SUPPLIER_COMPARISONS = 500; // ponytail: fixed capacity; add pagination when an RM has more than one comparison view.

export const listSuppliersForRmWithClient = async (
  client: Prisma.TransactionClient | typeof prisma,
  rmSlug: string,
  supplierWhere: Prisma.SupplierWhereInput = {},
): Promise<ResponsePurchaseRmSupplierCompareDTO> => {
  const rm = await client.rawMaterial.findFirst({
    where: { slug: rmSlug, deleted_at: null },
    include: {
      unit: true,
      supplier_materials: {
        where: { supplier: { deleted_at: null, ...supplierWhere } },
        orderBy: { unit_price: "asc" },
        take: MAX_SUPPLIER_COMPARISONS,
        select: {
          unit_price: true,
          currency: true,
          min_buy: true,
          lead_time: true,
          is_preferred: true,
          supplier: {
            select: {
              slug: true,
              code: true,
              name: true,
            },
          },
        },
      },
    },
  });
  if (!rm) throw new NotFoundError("Raw Material tidak ditemukan");

  const mergeDrafts = await findMergeDrafts(client, rm.slug, rm.supplier_materials.map((row) => ({ supplier_slug: row.supplier.slug, currency: row.currency })));
  const suppliers = rm.supplier_materials.map((supplierMaterial) => ({
    supplier_slug: supplierMaterial.supplier.slug,
    supplier_code: supplierMaterial.supplier.code,
    supplier_name: supplierMaterial.supplier.name,
    currency: supplierMaterial.currency,
    unit_price: supplierMaterial.unit_price.toNumber(),
    min_buy: supplierMaterial.min_buy?.toNumber() ?? null,
    lead_time: supplierMaterial.lead_time,
    is_preferred: supplierMaterial.is_preferred,
    merge_draft: (() => {
      const draft = mergeDrafts.get(supplierMaterial.supplier.slug);
      return draft ? { slug: draft.slug, exchange_rate: draft.exchange_rate.toNumber() } : null;
    })(),
  }));

  return ResponsePurchaseRmSupplierCompareSchema.parse({
    rm_slug: rm.slug,
    rm_code: rm.barcode,
    rm_name: rm.name,
    uom: rm.unit?.name ?? null,
    suppliers,
  });
};
