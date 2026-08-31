import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
  ResponsePurchaseRmSupplierCompareSchema,
  type ResponsePurchaseRmSupplierCompareDTO,
} from "./suppliers.schema.js";

const MAX_SUPPLIER_COMPARISONS = 500; // ponytail: fixed capacity; add pagination when an RM has more than one comparison view.

export const listSuppliersForRmWithClient = async (
  client: Prisma.TransactionClient | typeof prisma,
  rmSlug: string,
): Promise<ResponsePurchaseRmSupplierCompareDTO> => {
  const rm = await client.rawMaterial.findFirst({
    where: { slug: rmSlug, deleted_at: null },
    include: {
      unit: true,
      supplier_materials: {
        where: { supplier: { deleted_at: null } },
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

  return ResponsePurchaseRmSupplierCompareSchema.parse({
    rm_slug: rm.slug,
    rm_code: rm.barcode,
    rm_name: rm.name,
    uom: rm.unit?.name ?? null,
    suppliers,
  });
};

export const listSuppliersForRm = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
  listSuppliersForRmWithClient(prisma, rmSlug);
