import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";

/** The Forecast keys that read the purchase totals of the new flow (README BR21). */
export const WO_TAB_FORECAST_KEYS = [PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve] as const satisfies readonly PermissionKey[];

/** Order of the category picker and of the first-category choice, as in the purchase guard. */
export const WO_TAB_CATEGORY_ORDER = ["FRAGRANCE", "IMPORT", "LOCAL"] as const satisfies readonly PurchaseOrderCategoryDTO[];

const KEYS = {
    FRAGRANCE: { read: PERMISSIONS.purchase.fragranceRead, candidate: [PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.fragranceCandidateCorrection] },
    IMPORT: { read: PERMISSIONS.purchase.importRead, candidate: [PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.importCandidateCorrection] },
    LOCAL: { read: PERMISSIONS.purchase.localRead, candidate: [PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localCandidateCorrection] },
} as const satisfies Record<PurchaseOrderCategoryDTO, { read: PermissionKey; candidate: readonly PermissionKey[] }>;

/** The six old candidate keys. A holder of any of them sees the sidebar item "Kandidat WO Lama" (UX only). */
export const LEGACY_CANDIDATE_KEYS: PermissionKey[] = WO_TAB_CATEGORY_ORDER.flatMap((category) => KEYS[category].candidate);

const holdsCandidateAndRead = (category: PurchaseOrderCategoryDTO, has: (key: PermissionKey) => boolean): boolean =>
    has(KEYS[category].read) && KEYS[category].candidate.some((key) => has(key));

/**
 * The categories of the page "Kandidat WO Lama" (BR17, ui.md → Kandidat WO Lama): a candidate key AND the read key of the
 * category. A Forecast key adds none: that page serves the old purchase keys only. UX only: the API answers the truth.
 */
export function legacyCandidateCategories(has: (key: PermissionKey) => boolean): PurchaseOrderCategoryDTO[] {
    return WO_TAB_CATEGORY_ORDER.filter((category) => holdsCandidateAndRead(category, has));
}

export const holdsWoTabForecastKey = (has: (key: PermissionKey) => boolean): boolean => WO_TAB_FORECAST_KEYS.some((key) => has(key));

/**
 * The categories of the picker of the tab "Kebutuhan WO" (ui.md → Route guard of the tab, R25, AC56). UX only: the
 * backend answers the truth (403 on the read).
 * - A holder of a Forecast key reads the totals of every category: all three, whatever the purchase keys are.
 * - A holder of old candidate keys gets a category only with a candidate key of it (approve or correction) AND its read
 *   key: the list answers 403 without the candidate key, and the supplier lookup of "Tambah ke PO" needs the read key.
 * - A read key alone gives no category.
 */
export function woTabCategories(has: (key: PermissionKey) => boolean): PurchaseOrderCategoryDTO[] {
    if (holdsWoTabForecastKey(has)) return [...WO_TAB_CATEGORY_ORDER];
    return legacyCandidateCategories(has);
}
