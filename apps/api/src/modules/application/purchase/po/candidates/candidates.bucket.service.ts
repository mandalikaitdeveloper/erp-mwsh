import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import {
  ResponsePurchaseRmCandidateBucketSchema,
  type QueryPurchaseRmCandidateDTO,
  type ResponsePurchaseRmCandidateBucketDTO,
} from "@erp/shared/purchase/po/candidates/bucket.schema";

const MAX_CANDIDATES = 500; // ponytail: fixed capacity, mirrors candidates.service.ts; add pagination when a single bucket can exceed one selection view.

/**
 * Shared query for every candidates bucket: approved RM Work Orders for the
 * period, minus RMs that already sit on an active PO in that period, joined to
 * the RM's preferred supplier. The ONLY thing a bucket varies is
 * `supplierWhere` — the predicate applied to that preferred supplier.
 *
 * Callers pass e.g. `{ is_fragrance: true }` or
 * `{ is_fragrance: false, source: "IMPORT" }`.
 */
export const listCandidatesForSupplierWhere = async (
  query: QueryPurchaseRmCandidateDTO,
  supplierWhere: Prisma.SupplierWhereInput,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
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
        purchase_order_items: {
          none: {
            po: {
              status: { in: ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED"] },
              po_date: {
                gte: new Date(Date.UTC(year, month - 1, 1)),
                lt: new Date(Date.UTC(year, month, 1)),
              },
            },
          },
        },
        supplier_materials: {
          some: { is_preferred: true, supplier: { deleted_at: null, ...supplierWhere } },
        },
      },
    },
    include: {
      rm: {
        include: {
          unit: true,
          supplier_materials: {
            where: {
              is_preferred: true,
              supplier: { ...supplierWhere, deleted_at: null },
            },
            orderBy: { id: "asc" },
            take: 1,
            select: { supplier: { select: { slug: true, name: true, source: true } } },
          },
        },
      },
    },
    orderBy: [{ rm: { name: "asc" } }, { rm: { slug: "asc" } }, { id: "asc" }],
    take: MAX_CANDIDATES,
  });

  return ResponsePurchaseRmCandidateBucketSchema.array().parse(
    rows.flatMap((row) => {
      // `where` already guarantees a preferred supplier exists, but the nested
      // `include` filter is evaluated separately — keep the row-level guard so a
      // future divergence drops the row instead of throwing on undefined.
      const preferred = row.rm.supplier_materials[0];
      if (!preferred) return [];
      return [{
        rm_slug: row.rm.slug,
        rm_code: row.rm.barcode,
        rm_name: row.rm.name,
        uom: row.rm.unit?.name ?? null,
        month: row.month,
        year: row.year,
        approved_qty: row.quantity.toNumber(),
        supplier_slug: preferred.supplier.slug,
        supplier_name: preferred.supplier.name,
        source: preferred.supplier.source,
      }];
    }),
  );
};
