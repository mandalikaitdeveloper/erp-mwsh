import type { ItemStockOutletReturnStatusDTO } from "@erp/shared/enums";

export const OUTLET_RETURN_STATUS_LABELS: Record<ItemStockOutletReturnStatusDTO, string> = {
    POSTED: "Terposting",
    REVERSED: "Dibalik",
};
