import { describe, expect, it } from "vitest";
import {
    OutletSalesCancelFormSchema,
    createOutletSalesPreviewFormSchema,
    jakartaBusinessDate,
    toOutletSalesCancelCommand,
    toOutletSalesPreviewRequest,
} from "@/features/warehouse/item-stock/outlet-sales/outlet-sales-form.schema";

const TODAY = "2026-12-06";

describe("the preview form (Tanggal Penjualan)", () => {
    const schema = createOutletSalesPreviewFormSchema(TODAY);

    it("accepts today and an earlier date, and converts to the request", () => {
        for (const sales_date of [TODAY, "2026-12-05", "2025-01-01"]) {
            const values = schema.parse({ sales_date });
            expect(toOutletSalesPreviewRequest(values)).toEqual({ sales_date });
        }
    });

    it("has no default: an empty date is refused with the field message", () => {
        const result = schema.safeParse({ sales_date: "" });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Tanggal penjualan wajib diisi");
    });

    it("refuses a date after today with the S7g message", () => {
        const result = schema.safeParse({ sales_date: "2026-12-07" });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Tanggal penjualan tidak boleh setelah hari ini");
    });

    it("refuses a text that is not a calendar date", () => {
        expect(schema.safeParse({ sales_date: "2026-13-45" }).success).toBe(false);
        expect(schema.safeParse({ sales_date: "06/12/2026" }).success).toBe(false);
    });
});

describe("jakartaBusinessDate", () => {
    it("reads the Asia/Jakarta calendar day, not the UTC day", () => {
        expect(jakartaBusinessDate(new Date("2026-12-05T18:30:00.000Z"))).toBe("2026-12-06");
        expect(jakartaBusinessDate(new Date("2026-12-06T16:59:00.000Z"))).toBe("2026-12-06");
    });
});

describe("the cancel form (Alasan)", () => {
    it("requires a reason and trims it", () => {
        expect(OutletSalesCancelFormSchema.safeParse({ reason: "   " }).success).toBe(false);
        expect(OutletSalesCancelFormSchema.parse({ reason: "  Salah file  " })).toEqual({ reason: "Salah file" });
        expect(OutletSalesCancelFormSchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
    });

    it("has no key and no version field: the hook owns the key, the page owns the version", () => {
        expect(Object.keys(OutletSalesCancelFormSchema.shape)).toEqual(["reason"]);
        expect(toOutletSalesCancelCommand({ reason: "Salah file" }, 3)).toEqual({ reason: "Salah file", expected_version: 3 });
    });
});
