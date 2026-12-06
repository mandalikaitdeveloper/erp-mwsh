import { conditionDateBounds } from "@erp/shared/warehouse/item-stock/condition/condition-date";
import { BadRequestError } from "../../../../../lib/errors.js";
import { jakartaToday } from "../../../../../lib/outlet-safety-stock.js";

// Date helpers of the item-stock document types (README BR15, AC98; flow.md → Document number, SOP 36). Each document module uses them.

// The window of the document date (README BR15, AC98): one code, two messages (api.md → Error cases).
export function assertDateWindow(occurredOn: string, now: Date): void {
    const bounds = conditionDateBounds(jakartaToday(now));
    if (occurredOn > bounds.max) {
        throw new BadRequestError("Tanggal tidak boleh melewati hari ini", "STOCK_DATE_INVALID");
    }
    if (occurredOn < bounds.min) {
        throw new BadRequestError("Tanggal kejadian maksimal 6 bulan ke belakang", "STOCK_DATE_INVALID");
    }
}

// The month key of the document number: the Asia/Jakarta month, `YYYYMM` (flow.md → Document number, SOP 36).
export const jakartaMonthKey = (now: Date): string => jakartaToday(now).slice(0, 7).replace("-", "");
