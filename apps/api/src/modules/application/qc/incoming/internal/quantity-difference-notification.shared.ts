import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { QCActor } from "../../internal/qc.shared.js";

/**
 * The Purchase read key of each PO category. The recipients keep these keys (qc/category-scope BR9); `qc.shared.ts` checks the QC
 * category keys. A QC module never imports the Purchase feature (S1, ADR 0030), so the QC quantity notifications name the keys here.
 */
const PO_CATEGORY_READ_KEY = {
    FRAGRANCE: PERMISSIONS.purchase.fragranceRead, IMPORT: PERMISSIONS.purchase.importRead, LOCAL: PERMISSIONS.purchase.localRead,
} as const;

/**
 * receive-quantity-difference BR5: the recipients of both QC quantity notifications (count and receive). An account
 * needs purchase:tracking:read and the read key of the PO category; tracking write is not needed. The actor never
 * receives, and in act-as neither does the person behind it.
 */
export const qcDifferenceRecipients = (category: PurchaseOrderCategoryDTO, actor: Pick<QCActor, "id" | "act">) => ({
    required_keys: [PERMISSIONS.purchase.trackingRead, PO_CATEGORY_READ_KEY[category]],
    excluded_account_ids: actor.act === undefined ? [actor.id] : [actor.id, actor.act.id],
});
