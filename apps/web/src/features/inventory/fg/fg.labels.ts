import type { ItemStatusEnumDTO } from "@erp/shared";

// ui.md "Wording": "Pending" and "Favorit" are removed with the FG status values (IM3).
export const FG_STATUS_LABEL: Record<ItemStatusEnumDTO, string> = {
    ACTIVE: "Aktif",
    DISCONTINUE: "Discontinue",
    NEW_LAUNCHING: "New Launching",
};
