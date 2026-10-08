import { REPORT_MAX_ROWS } from "@erp/shared/report/report.schema";
import { BadRequestError, ConflictError } from "./errors.js";

export const assertReportSize = (count: number): void => {
    if (!Number.isInteger(count) || count < 0 || count > REPORT_MAX_ROWS) {
        throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    }
};

export const assertSelectedMembership = <Id extends string | number>(
    selected: readonly Id[], found: readonly Id[],
): void => {
    const matched = new Set(found);
    if (selected.some((id) => !matched.has(id))) {
        throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
    }
};
