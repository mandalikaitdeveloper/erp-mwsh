import { describe, expect, it } from "vitest";
import { OutletReturnFormSchema, toOutletReturnRequest, type OutletReturnFormValues } from "@/features/warehouse/item-stock/outlet-return/outlet-return-form.schema";
import { outletReturnConfirmText, outletReturnTotals } from "@/features/warehouse/item-stock/outlet-return/outlet-return-view";

const line = (item_id: string, qty: string) => ({ item_id, sku: `SKU-${item_id}`, name: `Item ${item_id}`, qty });
const values = (extra: Partial<OutletReturnFormValues> = {}): OutletReturnFormValues => ({
    location_slug: "gfg-sby", outlet_slug: "out-bdg", occurred_on: "2026-12-01", reason: "Retur outlet", notes: "",
    lines: [line("a", "2"), line("b", "1")], file: null, ...extra,
});

describe("OutletReturnFormSchema", () => {
    it("accepts a full form", () => expect(OutletReturnFormSchema.safeParse(values()).success).toBe(true));
    it("asks for Gudang, Outlet, Alasan, and one line", () => {
        const result = OutletReturnFormSchema.safeParse(values({ location_slug: "", outlet_slug: "", reason: "", lines: [] }));
        expect(result.success).toBe(false);
        const messages = result.error?.issues.map((issue) => issue.message) ?? [];
        expect(messages).toEqual(expect.arrayContaining(["Pilih gudang.", "Pilih outlet.", "Alasan wajib diisi", "Isi minimal satu barang"]));
    });
    it.each([["0", "Jumlah harus lebih dari 0"], ["1.5", "Jumlah harus bilangan bulat"], ["abc", "Jumlah harus berupa angka"], ["", "Jumlah harus berupa angka"]])("refuses the quantity %j (AC133)", (qty, message) => {
        const result = OutletReturnFormSchema.safeParse(values({ lines: [line("a", qty)] }));
        expect(result.error?.issues.find((issue) => issue.path.join(".") === "lines.0.qty")?.message).toBe(message);
    });
    it("refuses a repeated item on the repeated line", () => {
        const result = OutletReturnFormSchema.safeParse(values({ lines: [line("a", "1"), line("a", "2")] }));
        expect(result.error?.issues.find((issue) => issue.path.join(".") === "lines.1.item_id")?.message).toBe("Barang tidak boleh ganda");
    });
    it("refuses a date outside the window", () => {
        expect(OutletReturnFormSchema.safeParse(values({ occurred_on: "20-12-2026" })).success).toBe(false);
    });
});

describe("toOutletReturnRequest", () => {
    it("sends the shared body without the display fields, the file, or a blank note (FF02)", () => {
        expect(toOutletReturnRequest(values())).toEqual({
            location_slug: "gfg-sby", outlet_slug: "out-bdg", occurred_on: "2026-12-01", reason: "Retur outlet",
            lines: [{ item_id: "a", qty: 2 }, { item_id: "b", qty: 1 }],
        });
        expect(toOutletReturnRequest(values({ notes: " Catatan " }))).toHaveProperty("notes", "Catatan");
    });
});

describe("outlet return totals", () => {
    it("counts the lines and sums the whole quantities (AC132)", () => {
        expect(outletReturnTotals(values().lines)).toEqual({ count: 2, qty: 3 });
        expect(outletReturnTotals([])).toEqual({ count: 0, qty: 0 });
    });
    it("writes the confirmation text", () => {
        expect(outletReturnConfirmText({ count: 2, qty: 3 }, "Gudang FG Surabaya")).toBe("Terima 2 barang (3 total) ke Gudang Return Gudang FG Surabaya?");
        expect(outletReturnConfirmText({ count: 1, qty: 1200 }, "G")).toContain("(1.200 total)");
    });
});
