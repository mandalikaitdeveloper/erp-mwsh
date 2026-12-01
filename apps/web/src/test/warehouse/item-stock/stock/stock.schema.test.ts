import { describe, expect, it } from "vitest";
import {
    ItemStockAdjustFgFormSchema,
    ItemStockAdjustRmFormSchema,
    toItemStockAdjustRequest,
    type ItemStockAdjustFormValues,
} from "@/features/warehouse/item-stock/stock/stock.schema";
import { RequestAdjustItemStockFgSchema, RequestAdjustItemStockRmSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";

const KEY = "11111111-1111-4111-8111-111111111111";
const values: ItemStockAdjustFormValues = {
    item_id: "00000000-0000-4000-8000-000000000001",
    location_slug: "gfg-sby",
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

    it("refuses a period_month: the movement time is the posting time (BR4, AC4)", () => {
        expect(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty: "3", period_month: "2026-11" }).success).toBe(false);
        expect(ItemStockAdjustRmFormSchema.safeParse({ ...values, qty: "3", period_month: "2026-11" }).success).toBe(false);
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
    it("sends exactly the six wire fields with the panel key, no stock_condition and no period_month (BR2, BR4)", () => {
        const body = toItemStockAdjustRequest({ ...values, qty: "1,5" }, KEY);
        expect(body).toStrictEqual({
            item_id: values.item_id,
            location_slug: "gfg-sby",
            mode: "IN",
            qty: 1.5,
            reason: "Hitung ulang",
            idempotency_key: KEY,
        });
        expect(body).not.toHaveProperty("stock_condition");
        expect(body).not.toHaveProperty("period_month");
    });

    it("produces a body the shared FG and RM request schemas accept", () => {
        expect(RequestAdjustItemStockFgSchema.safeParse(toItemStockAdjustRequest({ ...values, qty: "2" }, KEY)).success).toBe(true);
        expect(RequestAdjustItemStockRmSchema.safeParse(toItemStockAdjustRequest({ ...values, qty: "2,5" }, KEY)).success).toBe(true);
    });
});

describe("adjust quantity text (BR3)", () => {
    const fgMessage = (qty: string) => messageOf(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty }));
    const rmMessage = (qty: string) => messageOf(ItemStockAdjustRmFormSchema.safeParse({ ...values, qty }));

    it.each(["1.000", "1,000", "2,50"])("refuses FG text %j with a separator as not a whole number", (qty) => {
        expect(fgMessage(qty)).toBe("Qty FG harus bilangan bulat");
    });

    it.each(["0x10", "1e2", "", "abc"])("refuses FG text %j that is not a decimal", (qty) => {
        expect(fgMessage(qty)).toBe("Qty harus berupa angka");
    });

    it("reads FG text with spaces around the digits as the number", () => {
        expect(ItemStockAdjustFgFormSchema.safeParse({ ...values, qty: " 5 " }).success).toBe(true);
        expect(toItemStockAdjustRequest({ ...values, qty: " 5 " }, KEY).qty).toBe(5);
    });

    it.each(["1,500", "1.000"])("refuses RM text %j with more than 2 decimals", (qty) => {
        expect(rmMessage(qty)).toBe("Maksimal 2 angka desimal");
    });

    it.each(["0x10", "1e2", ""])("refuses RM text %j that is not a decimal", (qty) => {
        expect(rmMessage(qty)).toBe("Qty harus berupa angka");
    });

    it.each(["2.5", "2,50", " 5 "])("accepts RM text %j with at most 2 decimals", (qty) => {
        expect(ItemStockAdjustRmFormSchema.safeParse({ ...values, qty }).success).toBe(true);
    });

    it("sends RM 2,50 as 2.5 on the wire", () => {
        expect(toItemStockAdjustRequest({ ...values, qty: "2,50" }, KEY).qty).toBe(2.5);
    });
});
