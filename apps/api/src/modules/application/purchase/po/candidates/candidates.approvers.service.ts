import prisma from "../../../../../config/prisma.js";
import type { QueryApproversDTO, ResponseApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { loadApprovers } from "../../../forecast/internal/sign-off/sign-off.shared.js";
import { assertPurchaseOrderPermission, supplierCategoryFilter } from "../../internal/purchase-order.shared.js";
import { findOpenWorkOrderIds } from "./candidates.open-work-orders.shared.js";

type CandidateCategory = "FRAGRANCE" | "LOCAL" | "IMPORT";

/**
 * Approver boxes of the candidates list of a category and month (BR15): one per approving account, from its
 * latest approval. The Work Orders are the ones the list shows (`findOpenWorkOrderIds`). The read key of the
 * category is checked here, as the list does.
 */
export const listApprovers = async (
  category: CandidateCategory,
  query: QueryApproversDTO,
  actor: RequestUser,
): Promise<ResponseApproversDTO> => {
  assertPurchaseOrderPermission(actor, { is_fragrance: category === "FRAGRANCE", source: category === "IMPORT" ? "IMPORT" : "LOCAL" }, "read");
  const { is_fragrance, source } = supplierCategoryFilter(category);
  const openWorkOrders = await findOpenWorkOrderIds(prisma, { isFragrance: is_fragrance, source: source ?? null }, query.month, query.year);
  return { approvers: await loadApprovers(prisma, openWorkOrders.map((row) => row.id)) };
};
