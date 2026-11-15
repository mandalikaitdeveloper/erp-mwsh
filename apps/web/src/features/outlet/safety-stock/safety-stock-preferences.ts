import { z } from "zod";
import { QueryOutletSafetyStockEchoSchema, SAFETY_STOCK_DEFAULT_STATUS } from "@erp/shared/outlet/safety-stock/safety-stock.schema";

// Browser-local selection only. The server validates every value again and never reads this storage.
export const SAFETY_STOCK_PREFS_KEY = "outlet.sales-safety-stock.prefs.v1";

const PrefsSchema = QueryOutletSafetyStockEchoSchema.pick({ service_level: true, status: true, category_slug: true, include_others: true });
export type SafetyStockPrefs = z.infer<typeof PrefsSchema>;

export const DEFAULT_SAFETY_STOCK_PREFS: SafetyStockPrefs = { service_level: 80, status: [...SAFETY_STOCK_DEFAULT_STATUS], include_others: true };

const browserStorage = (): Storage | undefined => {
    try {
        return typeof window === "undefined" ? undefined : window.localStorage;
    } catch {
        return undefined;
    }
};

export function readPreferences(storage: Pick<Storage, "getItem"> | undefined = browserStorage()): SafetyStockPrefs {
    try {
        const raw = storage?.getItem(SAFETY_STOCK_PREFS_KEY);
        if (!raw) return DEFAULT_SAFETY_STOCK_PREFS;
        const parsed = PrefsSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : DEFAULT_SAFETY_STOCK_PREFS;
    } catch {
        return DEFAULT_SAFETY_STOCK_PREFS;
    }
}

export function writePreferences(prefs: SafetyStockPrefs, storage: Pick<Storage, "setItem"> | undefined = browserStorage()): void {
    try {
        storage?.setItem(SAFETY_STOCK_PREFS_KEY, JSON.stringify(PrefsSchema.parse(prefs)));
    } catch {
        // Storage may be blocked; the selection keeps working in memory for this page.
    }
}
