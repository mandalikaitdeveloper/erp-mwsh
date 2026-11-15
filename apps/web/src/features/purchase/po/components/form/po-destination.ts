type FgRoleLine = { rm_slug: string; fg_role?: boolean };
type WarehouseRef = { slug: string; name: string };
export type DestinationOption = { value: string; label: string };

/** IM15, handover-to-fg BR2: every line item has the FG role (a dual-role item such as Kertas Tester). */
export const linesAllFgRole = (lines: readonly FgRoleLine[]): boolean =>
    lines.length > 0 && lines.every((line) => line.rm_slug !== "" && line.fg_role === true);

/**
 * PO destination choices: RM warehouses always; FG warehouses only when every line item has the FG role
 * (handover-to-fg BR1). A warehouse that is RM and FG is listed once, as RM.
 */
export const destinationWarehouseOptions = (
    rmWarehouses: readonly WarehouseRef[],
    fgWarehouses: readonly WarehouseRef[],
    allFgRole: boolean,
): DestinationOption[] => {
    const rm = rmWarehouses.map((warehouse) => ({ value: warehouse.slug, label: warehouse.name }));
    if (!allFgRole) return rm;
    const rmSlugs = new Set(rm.map((option) => option.value));
    const fg = fgWarehouses
        .filter((warehouse) => !rmSlugs.has(warehouse.slug))
        .map((warehouse) => ({ value: warehouse.slug, label: `FG · ${warehouse.name}` }));
    return [...rm, ...fg];
};
