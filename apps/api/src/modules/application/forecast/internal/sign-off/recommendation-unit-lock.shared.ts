import type { Prisma } from "@prisma/client";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../../lib/locks.js";
import { lockUnits } from "./recommendation-stage.shared.js";
import type { SignOffUnit } from "./sign-off-content.shared.js";

/** The first locks of a signed action. `supplierCategory` is true for submit and approve (flow.md → Lock order, table). */
export type RecommendationActionLock = {
    units: readonly SignOffUnit[];
    supplierCategory: boolean;
    /** The actor of the action: the `ended_by` of the EMPTY_ENDED recovery that runs after the locks. */
    actorEmail: string;
};

/**
 * Locks 1 and 2 of the global order (recommendation-approval flow.md → Lock order): the shared SUPPLIER_CATEGORY domain
 * lock as the first statement when the action needs it, then the EXCLUSIVE unit locks of every unit in one set-based query
 * over the ascending keys (PD2). Supplier, PO, item, and WO row locks come after, in the action.
 */
export const lockRecommendationActionUnits = async (tx: Prisma.TransactionClient, lock: Pick<RecommendationActionLock, "units" | "supplierCategory">): Promise<void> => {
    if (lock.supplierCategory) await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    await lockUnits(tx, lock.units, "EXCLUSIVE");
};
