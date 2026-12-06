import type { ItemStockOutletReturnStatusDTO } from "@erp/shared/enums";

/** The Alert above the S7e list: a new receipt is refused from S7f (BR83, ui.md S7f Messages). */
export const OUTLET_RETURN_MOVED_MESSAGE = "Retur dari outlet sekarang memakai transfer retur dari Stok Item Outlet.";

export const OUTLET_RETURN_STATUS_LABELS: Record<ItemStockOutletReturnStatusDTO, string> = {
    POSTED: "Terposting",
    REVERSED: "Dibalik",
};
