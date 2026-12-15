import { describe, expect, it } from "vitest";
import { ResponseItemStockRmDisposalDocumentSchema } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { DisposalFormSchema, RmDisposalFormSchema, disposalFormFromDocument, toDisposalRequest, toDisposalUpdateRequest, type DisposalFormValues } from "@/features/warehouse/stock/disposal/disposal-form.schema";
import { disposalDocument } from "./disposal-fixtures";

const rm: DisposalFormValues = {
    location_slug: "gqc", occurred_on: "2026-12-15", reason: "Rusak", notes: "",
    lines: [{ item_id: "rm-1", sku: "KA-0.6MM", name: "KABEL 0.6MM", qty: "2,5", sisa: 10 }],
};

describe("RmDisposalFormSchema (AC61: 2 decimals in the item unit)", () => {
    it("accepts 2 decimals with a comma or a dot and sends a number", () => {
        expect(RmDisposalFormSchema.safeParse(rm).success).toBe(true);
        expect(RmDisposalFormSchema.safeParse({ ...rm, lines: [{ ...rm.lines[0], qty: "2.55" }] }).success).toBe(true);
        expect(toDisposalRequest(rm)).toEqual({ location_slug: "gqc", occurred_on: "2026-12-15", reason: "Rusak", lines: [{ item_id: "rm-1", qty: 2.5 }] });
        expect(toDisposalUpdateRequest(rm, 4)).toMatchObject({ expected_version: 4, lines: [{ item_id: "rm-1", qty: 2.5 }] });
    });

    it("refuses 3 decimals, zero, and text on the line", () => {
        const line = (qty: string) => ({ ...rm, lines: [{ ...rm.lines[0], qty }] });
        expect(RmDisposalFormSchema.safeParse(line("2.555")).error?.issues[0]).toMatchObject({ path: ["lines", 0, "qty"] });
        expect(RmDisposalFormSchema.safeParse(line("0")).error?.issues[0]?.message).toBe("Jumlah harus lebih dari 0");
        expect(RmDisposalFormSchema.safeParse(line("abc")).error?.issues[0]?.message).toBe("Jumlah harus berupa angka");
    });

    it("refuses a quantity above the decimal Sisa on the line", () => {
        const result = RmDisposalFormSchema.safeParse({ ...rm, lines: [{ ...rm.lines[0], qty: "10,5" }] });
        expect(result.error?.issues[0]).toMatchObject({ path: ["lines", 0, "qty"], message: "Melebihi sisa Reject (Sisa: 10)" });
        expect(RmDisposalFormSchema.safeParse({ ...rm, lines: [{ ...rm.lines[0], qty: "10" }] }).success).toBe(true);
    });
});

describe("DisposalFormSchema stays whole numbers for FG (BR47)", () => {
    it("refuses 2,5 for an FG line", () => {
        const result = DisposalFormSchema.safeParse({ ...rm, lines: [{ ...rm.lines[0], qty: "2,5" }] });
        expect(result.error?.issues[0]?.message).toBe("Jumlah harus bilangan bulat");
    });

    it("builds the RM form from a document with a decimal Sisa", () => {
        const document = ResponseItemStockRmDisposalDocumentSchema.parse({ ...disposalDocument(), total_qty: 2.5, lines: [{ item: { id: "rm-1", sku: "KA-0.6MM", name: "KABEL" }, qty: 2.5, reserved_qty: 2.5, reject_qty: 4, reject_reserved_qty: 2.5 }] });
        expect(disposalFormFromDocument(document).lines[0]).toMatchObject({ qty: "2.5", sisa: 4 });
    });
});
