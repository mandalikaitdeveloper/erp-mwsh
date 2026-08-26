import prisma from "../../../../../config/prisma.js";
import {
  ResponsePurchaseRmCandidateSchema,
  type
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateDTO,
} from "./candidates.schema.js";

const MAX_CANDIDATES = 500; // ponytail: fixed capacity; add pagination when candidates can exceed one selection view.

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
      },
    },
    include: { rm: { include: { unit: true } } },
    orderBy: { rm: { name: "asc" } },
    take: MAX_CANDIDATES,
  });

  return ResponsePurchaseRmCandidateSchema.array().parse(rows.map((row) => ({
    rm_slug: row.rm.slug,
    rm_code: row.rm.barcode,
    rm_name: row.rm.name,
    uom: row.rm.unit?.name ?? null,
    month: row.month,
    year: row.year,
    approved_qty: row.quantity.toNumber(),
  })));
};
