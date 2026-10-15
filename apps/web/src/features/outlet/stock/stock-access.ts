export type OutletStockAccessInput = {
    canInfo: boolean;
    canStock: boolean;
    /** `undefined` while the outlet info is not loaded. */
    deletedAt: Date | null | undefined;
};

// Spec §6.3: a stock-only user lets the API decide (404 for a trashed outlet).
// A user with both permissions waits for the info and skips stock for a trashed outlet.
export function shouldFetchOutletStock({ canInfo, canStock, deletedAt }: OutletStockAccessInput): boolean {
    if (!canStock) return false;
    if (!canInfo) return true;
    return deletedAt === null;
}
