import { PoActionBlockedDetailsSchema, type PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

export const STALE_DRAFT_TEXT = "Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.";

/** What a draft action page shows for a refused request (ui.md → Messages). `reload`: the alert offers "Muat Ulang". */
export interface DraftActionAlert {
    kind: "message" | "blockers";
    text: string | null;
    reload: boolean;
    blockers: PoActionBlockerDTO[];
}

/**
 * 403 → page `Alert` with the category; 409 stale → page `Alert` with "Muat Ulang"; other 409 → its message; 422
 * `PO_ACTION_BLOCKED` → the blocker strip from `details.blockers`. Any other error is `null`: the caller maps a 400 to a field
 * or lets the outcome layer show it.
 */
export function draftActionAlertOf(error: unknown, context: { category?: string }): DraftActionAlert | null {
    if (!(error instanceof ApiClientError)) return null;
    if (error.status === 403) {
        const text = context.category === undefined
            ? "Anda tidak memiliki akses untuk mengubah draft ini"
            : `Anda tidak memiliki akses ke kategori ${context.category}`;
        return { kind: "message", text, reload: false, blockers: [] };
    }
    if (error.status === 409) {
        if (apiErrorCode(error) === "STALE_PURCHASE_ORDER_VERSION") return { kind: "message", text: STALE_DRAFT_TEXT, reload: true, blockers: [] };
        return { kind: "message", text: error.message, reload: false, blockers: [] };
    }
    if (error.status === 422 && apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.PO_ACTION_BLOCKED) {
        const body = error.body;
        const details = typeof body === "object" && body !== null && "details" in body ? body.details : undefined;
        const parsed = PoActionBlockedDetailsSchema.safeParse(details);
        if (parsed.success) return { kind: "blockers", text: null, reload: false, blockers: parsed.data.blockers };
    }
    return null;
}
