import { z } from "zod";
import type { PurchaseOrderListTab } from "./po-list-tabs";

// Browser-local UI preference only; never sent to the API.
export const PO_VIEW_MODE_KEY = "purchase.po.view-mode.v1";

const PurchaseOrderViewModeSchema = z.enum(["po", "item"]);
export type PurchaseOrderViewMode = z.infer<typeof PurchaseOrderViewModeSchema>;

export const DEFAULT_PURCHASE_ORDER_VIEW_MODE: PurchaseOrderViewMode = "po";

/** View of a list tab. Terbuka always lists items; only Selesai and Dibatalkan follow the stored choice. */
export function purchaseOrderTabView(tab: PurchaseOrderListTab, stored: PurchaseOrderViewMode): PurchaseOrderViewMode {
    if (tab === "open") return "item";
    return tab === "received" || tab === "cancelled" ? stored : "po";
}

const browserStorage = (): Storage | undefined => {
    try {
        return typeof window === "undefined" ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
};

const storageKey = (userId: string): string => `${PO_VIEW_MODE_KEY}:${userId}`;

export function readPurchaseOrderViewMode(
    userId: string | null,
    storage: Pick<Storage, "getItem"> | undefined = browserStorage(),
): PurchaseOrderViewMode {
    if (userId === null) return DEFAULT_PURCHASE_ORDER_VIEW_MODE;
    try {
        const raw = storage?.getItem(storageKey(userId));
        if (!raw) return DEFAULT_PURCHASE_ORDER_VIEW_MODE;
        const parsed = PurchaseOrderViewModeSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : DEFAULT_PURCHASE_ORDER_VIEW_MODE;
    } catch {
        return DEFAULT_PURCHASE_ORDER_VIEW_MODE;
    }
}

export function writePurchaseOrderViewMode(
    userId: string | null,
    mode: PurchaseOrderViewMode,
    storage: Pick<Storage, "setItem"> | undefined = browserStorage(),
): void {
    if (userId === null) return;
    try {
        storage?.setItem(storageKey(userId), JSON.stringify(mode));
    } catch {
        // Storage may be blocked; the choice still applies in memory for this page.
    }
}
