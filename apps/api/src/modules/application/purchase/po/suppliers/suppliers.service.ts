import type { Prisma, SupplierCurrency } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
  ResponsePurchaseRmSupplierCompareSchema,
  type ResponsePurchaseRmSupplierCompareDTO,
} from "./suppliers.schema.js";

type MergeDraft = { slug: string; exchange_rate: Prisma.Decimal };

/**
 * Draft that "Add To PO" merges into, per supplier: same supplier and supplier currency; a draft of this
 * month that already holds the RM wins (BR-1 allows only that PO), else the newest draft. One query for all
 * suppliers, so the compare list and the merge pick the same draft.
 */
export const findMergeDrafts = async (
  client: Prisma.TransactionClient | typeof prisma,
  rmSlug: string,
  suppliers: ReadonlyArray<{ slug: string; currency: SupplierCurrency }>,
): Promise<Map<string, MergeDraft>> => {
  if (suppliers.length === 0) return new Map();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const drafts = await client.purchaseOrder.findMany({
    where: { status: "DRAFT", supplier: { slug: { in: suppliers.map((supplier) => supplier.slug) } } },
    orderBy: [{ created_at: "desc" }, { id: "asc" }],
    select: {
      slug: true, currency: true, exchange_rate: true, po_date: true, supplier: { select: { slug: true } },
      items: { where: { rm: { slug: rmSlug } }, select: { id: true }, take: 1 },
    },
  });
  const currencyBySupplier = new Map(suppliers.map((supplier) => [supplier.slug, supplier.currency]));
  const picked = new Map<string, MergeDraft>();
  const holdsRm = new Set<string>();
  for (const draft of drafts) {
    // Only a draft priced in the supplier currency: replaceDraft re-denominates to that currency.
    if (draft.currency !== currencyBySupplier.get(draft.supplier.slug)) continue;
    const supplierSlug = draft.supplier.slug;
    const thisMonthWithRm = draft.items.length > 0 && draft.po_date >= monthStart && draft.po_date < monthEnd;
    if (thisMonthWithRm && !holdsRm.has(supplierSlug)) {
      holdsRm.add(supplierSlug);
      picked.set(supplierSlug, { slug: draft.slug, exchange_rate: draft.exchange_rate });
    } else if (!picked.has(supplierSlug)) {
      picked.set(supplierSlug, { slug: draft.slug, exchange_rate: draft.exchange_rate });
    }
  }
  return picked;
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
          min_buy: true,
          lead_time: true,
          is_preferred: true,
          supplier: {
            select: {
              slug: true,
              code: true,
              name: true,
              currency: true,
            },
          },
        },
      },
    },
  });
  if (!rm) throw new NotFoundError("Raw Material tidak ditemukan");

  const mergeDrafts = await findMergeDrafts(client, rm.slug, rm.supplier_materials.map((row) => row.supplier));
  const suppliers = rm.supplier_materials.map((supplierMaterial) => ({
    supplier_slug: supplierMaterial.supplier.slug,
    supplier_code: supplierMaterial.supplier.code,
    supplier_name: supplierMaterial.supplier.name,
    currency: supplierMaterial.supplier.currency,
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
