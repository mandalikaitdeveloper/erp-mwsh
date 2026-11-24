import prisma from "../../../../../config/prisma.js";
import type { QueryApproversDTO, ResponseApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { loadApprovers, viewSignOff } from "../../../forecast/internal/sign-off/sign-off.shared.js";
import { assertPurchaseOrderPermission, supplierCategoryFilter } from "../../internal/purchase-order.shared.js";
import { findOpenWorkOrderIds } from "./candidates.open-work-orders.shared.js";

type CandidateCategory = "FRAGRANCE" | "LOCAL" | "IMPORT";

// BR20: the "Dibuat Oleh" box of a candidates list is the sign-off of the main RM group of its category.
const MAIN_RM_GROUP = { FRAGRANCE: "FFO", LOCAL: "FP_LOCAL", IMPORT: "FP_IMPORT" } as const satisfies Record<CandidateCategory, RmPlanningGroupDTO>;

/**
 * Approver boxes of the candidates list of a category and month (BR15): one per approving account, from its
 * latest approval. Also the sign-off of the main RM group of the category (BR20). The Work Orders are the ones the list shows (`findOpenWorkOrderIds`). The read key of the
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
  const approvers = await loadApprovers(prisma, openWorkOrders.map((row) => row.id));
  // The same view function as the RM Recommendation. A STALE or UNSIGNED unit already has no signer and no image.
  const view = await viewSignOff(prisma, { scope: "RM_GROUP", group: MAIN_RM_GROUP[category], month: query.month, year: query.year });
  return { approvers, sign_off: { status: view.status, signer_name: view.signer_name, signature_url: view.signature_url, signed_at: view.signed_at }, approver_sign_off: null, units: [] };
};
