import type { GENERAL_ITEM_STATUS } from "@erp/shared/purchase/general-item/general-item.schema";

type GeneralItemStatus = (typeof GENERAL_ITEM_STATUS)[number];

// IM27: a general item is Aktif or Discontinue.
export const GENERAL_ITEM_STATUS_LABEL: Record<GeneralItemStatus, string> = {
    ACTIVE: "Aktif",
    DISCONTINUE: "Discontinue",
};
