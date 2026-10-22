import type { RmAnchorRoleDTO } from "@erp/shared/forecast/rm/anchor-group.schema";

export const RM_ANCHOR_ROLE_LABELS: Record<RmAnchorRoleDTO, string> = {
    ANCHOR: "Anchor",
    MEMBER: "Member",
};

/** Paired FG stock unit: FG pieces on a member row, anchor units (for example sheets) on an anchor row. */
export const anchorFgStockUnit = (role: RmAnchorRoleDTO, anchorUnitLabel: string): string =>
    role === "MEMBER" ? "pcs" : anchorUnitLabel;

/** A member row holds the paired FG stock only (BR8); every other row shows the physical RM stock. */
export const anchorStockLabel = (role: RmAnchorRoleDTO | undefined): string =>
    role === "MEMBER" ? "Stok FG" : "Stok fisik";

/** RM stock unit name for a quantity suffix; neutral text when the RM has no unit. */
export const stockUnitLabel = (uom: string | null | undefined): string =>
    uom?.trim() ? uom.trim() : "satuan stok RM";
