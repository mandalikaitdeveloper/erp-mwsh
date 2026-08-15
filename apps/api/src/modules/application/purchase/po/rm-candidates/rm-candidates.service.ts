import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateDTO,
  ResponsePurchaseRmSupplierCompareDTO,
} from "./rm-candidates.schema.js";

export const listCandidates = async (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateDTO[]> => {
  const now = new Date();
  const month = query.month ?? now.getMonth() + 1;
  const year = query.year ?? now.getFullYear();

  const rows = await prisma.rMWorkOrder.findMany({
    where: {
      status: "APPROVED",
      month,
      year,
      rm: {
        deleted_at: null,
        // Once an RM has an active (non-cancelled) PO line, it's already
        // covered by a purchase commitment — stop surfacing it as a
        // candidate to order until that PO is cancelled/deleted.
        purchase_order_items: { none: { po: { status: { not: "CANCELLED" } } } },
      },
    },
    include: { rm: { include: { unit: true } } },
    orderBy: { rm: { name: "asc" } },
  });

  return rows.map((row) => ({
    rm_slug: row.rm.slug,
    rm_code: row.rm.barcode,
    rm_name: row.rm.name,
    uom: row.rm.unit?.name ?? null,
    month: row.month,
    year: row.year,
    approved_qty: row.quantity.toNumber(),
  }));
};

export const listSuppliersForRm = async (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> => {
  const rm = await prisma.rawMaterial.findFirst({
    where: { slug: rmSlug, deleted_at: null },
    include: {
      unit: true,
      supplier_materials: {
        where: { supplier: { deleted_at: null } },
        orderBy: { unit_price: "asc" },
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

  const suppliers = rm.supplier_materials.map((supplierMaterial) => ({
    supplier_slug: supplierMaterial.supplier.slug,
    supplier_code: supplierMaterial.supplier.code,
    supplier_name: supplierMaterial.supplier.name,
    currency: supplierMaterial.supplier.currency,
    unit_price: supplierMaterial.unit_price.toNumber(),
    min_buy: supplierMaterial.min_buy?.toNumber() ?? null,
    lead_time: supplierMaterial.lead_time,
    is_preferred: supplierMaterial.is_preferred,
  }));

  return {
    rm_slug: rm.slug,
    rm_code: rm.barcode,
    rm_name: rm.name,
    uom: rm.unit?.name ?? null,
    suppliers,
  };
};
