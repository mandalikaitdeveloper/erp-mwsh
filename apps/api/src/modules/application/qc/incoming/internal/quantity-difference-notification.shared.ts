import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PURCHASE_ORDER_PERMISSIONS } from "../../../purchase/internal/purchase-order.shared.js";
import type { QCActor } from "../../internal/qc.shared.js";

/**
 * receive-quantity-difference BR5: the recipients of both QC quantity notifications (count and receive). An account
 * needs purchase:tracking:read and the read key of the PO category; tracking write is not needed. The actor never
 * receives, and in act-as neither does the person behind it.
 */
export const qcDifferenceRecipients = (category: PurchaseOrderCategoryDTO, actor: Pick<QCActor, "id" | "act">) => ({
    required_keys: [PERMISSIONS.purchase.trackingRead, PURCHASE_ORDER_PERMISSIONS[category].read],
    excluded_account_ids: actor.act === undefined ? [actor.id] : [actor.id, actor.act.id],
});
