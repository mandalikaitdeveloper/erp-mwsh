import prisma from "../../../../../config/prisma.js";
import type { QueryApproversDTO, ResponseApproversDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { RequestUser } from "../../../../../types/index.js";
import { assertApprovalReleased } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { resolveUnitFlows } from "../../../forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { computeRecommendationStates, unitKeyOf } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { loadApprovers, viewSignOff } from "../../../forecast/internal/sign-off/sign-off.shared.js";
import { assertPurchaseOrderPermission, supplierCategoryFilter } from "../../internal/purchase-order.shared.js";
import { readInSnapshot } from "./candidates.snapshot.shared.js";
import { findVisibleOpenWorkOrders } from "./candidates.units.shared.js";

type CandidateCategory = "FRAGRANCE" | "LOCAL" | "IMPORT";

// BR20: the "Dibuat Oleh" box of a candidates list is the sign-off of the main RM group of its category.
const MAIN_RM_GROUP = { FRAGRANCE: "FFO", LOCAL: "FP_LOCAL", IMPORT: "FP_IMPORT" } as const satisfies Record<CandidateCategory, RmPlanningGroupDTO>;

/** The two boxes of a category that holds no unfinished main RM group: no signer, no image, no time (BR27). */
const EMPTY_BOXES: Pick<ResponseApproversDTO, "sign_off" | "approver_sign_off"> = {
  sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null },
  approver_sign_off: null,
};

/**
 * Approver boxes of the candidates list of a category and month (BR15): one per approving account, from its
 * latest approval. Also the sign-off of the main RM group of the category (BR20). The Work Orders are the ones the list shows (`findVisibleOpenWorkOrders`). The read key of the
 * category is checked here, as the list does.
 * The read is a collection of the unfinished legacy units (BR27, AC27e): a unit of the new flow and a finished legacy unit give no
 * entry, no approver, and no name or image in the two boxes. It always answers 200. An empty collection means that none is left.
 * The eligibility of the units, the approvers, and both boxes are read in one read-only `RepeatableRead` transaction (L1-R1-F4): a
 * writer that closes the main group between two reads never shows the names of the approver of that group next to empty boxes.
 */
export const listApprovers = async (
  category: CandidateCategory,
  query: QueryApproversDTO,
  actor: RequestUser,
): Promise<ResponseApproversDTO> => {
  assertPurchaseOrderPermission(actor, { is_fragrance: category === "FRAGRANCE", source: category === "IMPORT" ? "IMPORT" : "LOCAL" }, "read");
  await assertApprovalReleased(prisma);
  const { is_fragrance, source } = supplierCategoryFilter(category);
  return readInSnapshot(prisma, async (db) => {
    const readStates = (units: readonly SignOffUnit[]) => computeRecommendationStates(db, units);
    // BR24, BR30: only the WOs of DIAJUKAN or DIRILIS units and legacy WOs give approvers; a DRAFT unit gives label, stage, and count.
    // BR27: the unit list holds the unfinished legacy units, so a new-flow unit and a finished legacy unit never reach it.
    const { visibleIds, units } = await findVisibleOpenWorkOrders(db, { bucket: { isFragrance: is_fragrance, source: source ?? null }, month: query.month, year: query.year }, actor, { readStates });
    const approvers = await loadApprovers(db, visibleIds);
    // The same view function as the RM Recommendation, for an unfinished legacy main group only. A STALE or UNSIGNED unit already has
    // no signer and no image.
    const mainUnit: SignOffUnit = { scope: "RM_GROUP", group: MAIN_RM_GROUP[category], month: query.month, year: query.year };
    const mainFlow = (await resolveUnitFlows(db, [mainUnit])).get(unitKeyOf(mainUnit));
    if (mainFlow?.flow !== "LEGACY" || mainFlow.finished) return { approvers, ...EMPTY_BOXES, units };
    const view = await viewSignOff(db, mainUnit);
    return { approvers, sign_off: { status: view.status, signer_name: view.signer_name, signature_url: view.signature_url, signed_at: view.signed_at }, approver_sign_off: view.approver_sign_off, units };
  });
};
