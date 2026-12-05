import { formatQuantity } from "@/lib/utils";
import { stockInsufficientAvailable } from "../stock/stock-insufficient";

/** The refusal of a posting that would take an outlet balance below 0 (BR82). The Saldo comes from the server details (FD09). */
export function outletInsufficientMessage(error: unknown, fallback: number): string {
    return `Stok outlet tidak boleh minus (Saldo: ${formatQuantity(stockInsufficientAvailable(error, fallback), 0)})`;
}

/** The text of the toast after a saved adjust (ui.md S7f, Messages). */
export const OUTLET_ADJUST_SAVED = "Stok outlet disesuaikan";
/** The text of the toast after a saved move Good → Return. */
export const OUTLET_CONDITION_SAVED = "Barang dipindah ke Penyimpanan Return";
/** The text of the toast after a saved reversal (the S7e text). */
export const OUTLET_CONDITION_REVERSED = "Dokumen kondisi dibalik";

/** The fixed move of an outlet condition document (BR80). */
export const OUTLET_MOVE_TEXT = "Good → Return";
