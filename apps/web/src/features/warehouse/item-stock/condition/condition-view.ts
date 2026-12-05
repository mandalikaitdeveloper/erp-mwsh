import type { ConditionDocumentOperationDTO, StockConditionDTO } from "@erp/shared/enums";
import { ApiClientError } from "@/lib/api";
import { formatQuantity } from "@/lib/utils";
import { conditionLabel } from "./condition-moves";
import { stockInsufficientAvailable } from "../stock/stock-insufficient";

export function safeConditionDownloadUrl(url: string, pageProtocol: string): string {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && pageProtocol === "http:")) throw new ApiClientError(502, "Tautan unduhan lampiran tidak aman.");
    return parsed.href;
}

/**
 * The text of the move of a condition document. A reversal stores the direction in which the stock moves back (the BE
 * swaps the conditions of the original), so "Balik: <from> → <to>" shows that direction (ui.md, Riwayat Kondisi).
 */
export function conditionMoveText(document: { operation: ConditionDocumentOperationDTO; from_condition: StockConditionDTO; to_condition: StockConditionDTO }): string {
    const direction = `${conditionLabel(document.from_condition)} → ${conditionLabel(document.to_condition)}`;
    return document.operation === "REVERSAL" ? `Balik: ${direction}` : direction;
}

/** The refusal of a reversal whose condition has too little Sisa (S7e Messages, AC131). `drained` is the condition the reversal takes stock out of. */
export function reverseInsufficientMessage(error: unknown, drained: StockConditionDTO): string {
    return `Tidak dapat dibalik: sisa ${conditionLabel(drained)} tidak cukup (Sisa: ${formatQuantity(stockInsufficientAvailable(error, 0))})`;
}
