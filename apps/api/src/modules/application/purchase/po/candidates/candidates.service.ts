import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateDTO,
} from "./candidates.schema.js";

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
