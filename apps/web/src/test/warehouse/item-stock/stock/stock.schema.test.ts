import { describe, expect, it } from "vitest";
import {
    ItemStockAdjustFgFormSchema,
    ItemStockAdjustRmFormSchema,
    toItemStockAdjustRequest,
    toItemStockReportRequest,
    toItemStockSummaryReportRequest,
    type ItemStockAdjustFormValues,
} from "@/features/warehouse/item-stock/stock/stock.schema";
import { RequestAdjustItemStockFgSchema, RequestAdjustItemStockRmSchema, RequestItemStockReportSchema, RequestItemStockSummaryReportSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";

const KEY = "11111111-1111-4111-8111-111111111111";
const values: ItemStockAdjustFormValues = {
    item_id: "00000000-0000-4000-8000-000000000001",
    location_slug: "gfg-sby",
    period_month: "2026-11",
    mode: "IN",
    qty: "1,5",
    reason: "Hitung ulang",
};

function messageOf(result: { success: boolean; error?: { issues: { message: string }[] } }): string {
    return result.success ? "" : (result.error?.issues[0]?.message ?? "");
}

describe("item stock adjust form schema (FG)", () => {
    it("accepts a whole quantity", () => {
        expect(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty: "3" }).success).toBe(true);
    });

    it("refuses a decimal quantity for FG (BR3)", () => {
        expect(messageOf(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty: "1,5" }))).toContain("bilangan bulat");
    });

    it("refuses zero and text that is not a number", () => {
        expect(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty: "0" }).success).toBe(false);
        expect(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty: "abc" }).success).toBe(false);
    });

    it("refuses an unknown field such as stock_condition (AB8)", () => {
        expect(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty: "3", stock_condition: "HOLD" }).success).toBe(false);
    });
});

describe("item stock adjust form schema (RM)", () => {
    it("accepts two decimals and refuses three", () => {
        expect(ItemStockAdjustRmFormSchema.safeParse({ ...values, qty: "1,25" }).success).toBe(true);
        expect(messageOf(ItemStockAdjustRmFormSchema.safeParse({ ...values, qty: "1,255" }))).toContain("2 angka desimal");
    });

    it("refuses an empty reason and a mode other than IN or OUT", () => {
        expect(messageOf(ItemStockAdjustRmFormSchema.safeParse({ ...values, reason: "   " }))).toBe("Alasan wajib diisi");
        expect(ItemStockAdjustRmFormSchema.safeParse({ ...values, mode: "HOLD" }).success).toBe(false);
    });
});

describe("toItemStockAdjustRequest", () => {
    it("sends exactly the seven wire fields with the panel key and no stock_condition (BR2)", () => {
        const body = toItemStockAdjustRequest({ ...values, qty: "1,5" }, KEY);
        expect(body).toStrictEqual({
            item_id: values.item_id,
            location_slug: "gfg-sby",
            period_month: "2026-11",
            mode: "IN",
            qty: 1.5,
            reason: "Hitung ulang",
            idempotency_key: KEY,
        });
        expect(body).not.toHaveProperty("stock_condition");
    });

    it("produces a body the shared FG and RM request schemas accept", () => {
        expect(RequestAdjustItemStockFgSchema.safeParse(toItemStockAdjustRequest({ ...values, qty: "2" }, KEY)).success).toBe(true);
        expect(RequestAdjustItemStockRmSchema.safeParse(toItemStockAdjustRequest({ ...values, qty: "2,5" }, KEY)).success).toBe(true);
    });
});

describe("item stock report request builders", () => {
    it("drops page, take and the window, and keeps the filters of Daftar", () => {
        const body = toItemStockReportRequest({
            page: 3,
            take: 25,
            sortBy: "total_qty",
            sortOrder: "desc",
            search: "gor",
            period_month: "2026-11",
            location_slug: undefined,
            stock_condition: "REJECT",
        });
        expect(body).toStrictEqual({
            query: { search: "gor", period_month: "2026-11", stock_condition: "REJECT", sortBy: "total_qty", sortOrder: "desc" },
        });
        expect(RequestItemStockReportSchema.safeParse(body).success).toBe(true);
    });

    it("keeps the month range of Ringkasan and drops the paging fields", () => {
        const body = toItemStockSummaryReportRequest({ page: 2, take: 10, sortBy: "sku", sortOrder: "asc", period_month: "2026-10", period_month_to: "2026-12" });
        expect(body).toStrictEqual({ query: { period_month: "2026-10", period_month_to: "2026-12", sortBy: "sku", sortOrder: "asc" } });
        expect(RequestItemStockSummaryReportSchema.safeParse(body).success).toBe(true);
    });
});
