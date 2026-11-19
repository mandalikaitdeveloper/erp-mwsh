type PairedLine = { rm_slug: string; paired_fg?: { code: string; name: string } | null };
type WarehouseRef = { slug: string; name: string };
export type DestinationOption = { value: string; label: string };

/** README handover-to-fg BR2: every line has an RM with a paired FG (Kertas Tester). */
export const linesAllPaired = (lines: readonly PairedLine[]): boolean =>
    lines.length > 0 && lines.every((line) => line.rm_slug !== "" && Boolean(line.paired_fg));

/**
 * PO destination choices: RM warehouses always; FG warehouses only when every line is a paired RM
 * (README handover-to-fg BR1). A warehouse that is RM and FG is listed once, as RM.
 */
export const destinationWarehouseOptions = (
    rmWarehouses: readonly WarehouseRef[],
    fgWarehouses: readonly WarehouseRef[],
    allPaired: boolean,
): DestinationOption[] => {
    const rm = rmWarehouses.map((warehouse) => ({ value: warehouse.slug, label: warehouse.name }));
    if (!allPaired) return rm;
    const rmSlugs = new Set(rm.map((option) => option.value));
    const fg = fgWarehouses
        .filter((warehouse) => !rmSlugs.has(warehouse.slug))
        .map((warehouse) => ({ value: warehouse.slug, label: `FG · ${warehouse.name}` }));
    return [...rm, ...fg];
};

export const UNAVAILABLE_WAREHOUSE_SUFFIX = " (tidak tersedia)";

/**
 * AC27: a saved destination missing from the options stays visible and chosen, marked "(tidak tersedia)", so the buyer sees what the draft holds. The PO response cannot tell a soft-deleted warehouse from an active one the pairing rule hides, so the mark is neutral. The name comes from the PO detail, else the slug.
 */
export const withInactiveDestination = (
    options: readonly DestinationOption[],
    slug: string,
    saved: WarehouseRef | null | undefined,
    listReady: boolean,
): DestinationOption[] => {
    if (!listReady || slug === "" || options.some((option) => option.value === slug)) return [...options];
    return [{ value: slug, label: `${saved?.slug === slug ? saved.name : slug}${UNAVAILABLE_WAREHOUSE_SUFFIX}` }, ...options];
};
