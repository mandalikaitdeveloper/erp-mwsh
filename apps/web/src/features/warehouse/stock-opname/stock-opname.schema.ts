import { z } from "zod";
import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import {
    RequestAddStockOpnameItemSchema,
    RequestStockOpnameToleranceSchema,
    type RequestAddStockOpnameItemDTO,
    type RequestCreateStockOpnameDTO,
    type RequestStockOpnameToleranceDTO,
    type RequestUpdateStockOpnameDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

const hasAtMostTwoDecimals = (value: number): boolean => Number(value.toFixed(2)) === value;

function parseDecimalText(raw: string): number | null {
    const normalized = raw.trim().replace(",", ".");
    if (normalized === "") return null;
    if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
}

// Form-only extension: the user types decimal text (dot or comma), converted to a strict number before apiFetch (FF02, FF04).
export const StockOpnameToleranceFormSchema = RequestStockOpnameToleranceSchema.extend({
    opname_tolerance_pct: z.string().trim(),
}).superRefine((value, ctx) => {
    const parsed = parseDecimalText(value.opname_tolerance_pct);
    if (parsed === null) {
        ctx.addIssue({
            code: "custom",
            path: ["opname_tolerance_pct"],
            message: "Toleransi harus angka 0–100",
        });
        return;
    }
    if (parsed < 0) {
        ctx.addIssue({
            code: "custom",
            path: ["opname_tolerance_pct"],
            message: "Toleransi minimal 0",
        });
        return;
    }
    if (parsed > 100) {
        ctx.addIssue({
            code: "custom",
            path: ["opname_tolerance_pct"],
            message: "Toleransi maksimal 100",
        });
        return;
    }
    if (!hasAtMostTwoDecimals(parsed)) {
        ctx.addIssue({
            code: "custom",
            path: ["opname_tolerance_pct"],
            message: "Maksimal 2 angka desimal",
        });
    }
});

export type StockOpnameToleranceFormValues = z.input<typeof StockOpnameToleranceFormSchema>;

export function toStockOpnameToleranceRequest(
    values: StockOpnameToleranceFormValues,
): RequestStockOpnameToleranceDTO {
    const parsed = parseDecimalText(values.opname_tolerance_pct);
    return {
        opname_tolerance_pct: parsed ?? 0,
    };
}

export function toUpdateStockOpnameRequest(
    values: Pick<RequestCreateStockOpnameDTO, "scheduled_on" | "pj_account_id">,
): RequestUpdateStockOpnameDTO {
    return {
        scheduled_on: values.scheduled_on,
        pj_account_id: values.pj_account_id,
    };
}

export type StockPeriodChoice = {
    kind: "Bulan hitung" | "Bulan berikutnya";
    value: string;
    monthLabel: string;
};

export function formatYearMonthLabel(yearMonth: string): string {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(yearMonth);
    if (!match) return yearMonth;
    const year = Number(match[1]);
    const month = Number(match[2]);
    return format(new Date(year, month - 1, 1), "MMMM yyyy", { locale: idLocale });
}

export function buildStockPeriodChoices(scheduledOn: string): [StockPeriodChoice, StockPeriodChoice] {
    const match = /^(\d{4})-(0[1-9]|1[0-2])/.exec(scheduledOn);
    const now = new Date();
    const year = match ? Number(match[1]) : now.getFullYear();
    const month = match ? Number(match[2]) : now.getMonth() + 1;

    const currentValue = `${year}-${String(month).padStart(2, "0")}`;
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextValue = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;

    return [
        { kind: "Bulan hitung", value: currentValue, monthLabel: formatYearMonthLabel(currentValue) },
        { kind: "Bulan berikutnya", value: nextValue, monthLabel: formatYearMonthLabel(nextValue) },
    ];
}

const FG_MAX_QTY = 1_000_000_000;
const RM_MAX_QTY = 999_999_999_999.99;

export type CountParseResult =
    | { ok: true; value: number }
    | { ok: false; message: string };

export function parseCountInput(raw: string, entityType: "FG" | "RM"): CountParseResult {
    const parsed = parseDecimalText(raw);
    if (parsed === null) {
        return { ok: false, message: "Masukkan angka yang valid" };
    }
    if (parsed < 0) {
        return { ok: false, message: "Jumlah minimal 0" };
    }
    if (entityType === "FG") {
        if (!Number.isInteger(parsed)) {
            return { ok: false, message: "Jumlah FG harus bilangan bulat" };
        }
        if (parsed > FG_MAX_QTY) {
            return { ok: false, message: "Jumlah FG melebihi batas maksimum" };
        }
        return { ok: true, value: parsed };
    }
    if (!hasAtMostTwoDecimals(parsed)) {
        return { ok: false, message: "Maksimal 2 angka desimal" };
    }
    if (parsed > RM_MAX_QTY) {
        return { ok: false, message: "Jumlah RM melebihi batas maksimum" };
    }
    return { ok: true, value: parsed };
}

// Form-only extension of the shared add-item request (FF01): the count is text, and the item type is kept at select time
// so the FG whole and RM two-decimal rules apply to the chosen item and never to a guess (S3-F3).
export const StockOpnameAddItemFormSchema = RequestAddStockOpnameItemSchema.omit({ idempotency_key: true, item_id: true, counted_qty: true })
    .extend({
        item_id: z.string().min(1, "Pilih barang").pipe(RequestAddStockOpnameItemSchema.shape.item_id),
        item_type: z.enum(["", "FG", "RM"]),
        counted_qty: z.string().trim().min(1, "Hitungan wajib diisi"),
    })
    .superRefine((value, ctx) => {
        if (value.item_type === "" || value.counted_qty === "") return;
        const parsed = parseCountInput(value.counted_qty, value.item_type);
        if (!parsed.ok) ctx.addIssue({ code: "custom", path: ["counted_qty"], message: parsed.message });
    });
export type StockOpnameAddItemFormValues = z.input<typeof StockOpnameAddItemFormSchema>;

export function toAddStockOpnameItemRequest(values: StockOpnameAddItemFormValues): Omit<RequestAddStockOpnameItemDTO, "idempotency_key"> {
    return { item_id: values.item_id, counted_qty: parseDecimalText(values.counted_qty) ?? 0 };
}
