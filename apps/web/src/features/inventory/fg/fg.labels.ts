import type { FGStatusEnumDTO } from "@erp/shared";

export const FG_STATUS_LABEL: Record<FGStatusEnumDTO, string> = {
    PENDING: "Pending",
    ACTIVE: "Aktif",
    FAVOURITE: "Favorit",
    DISCONTINUE: "Discontinue",
    NEW_LAUNCHING: "New Launching",
};
