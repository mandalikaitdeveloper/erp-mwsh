import { describe, expect, it } from "vitest";
import { DisposalFormSchema, disposalFormFromDocument, toDisposalRequest, toDisposalUpdateRequest, type DisposalFormValues } from "@/features/warehouse/item-stock/disposal/disposal-form.schema";
import { disposalDocument } from "./disposal-fixtures";

const base: DisposalFormValues = {
    location_slug: "gfg-sby", occurred_on: "2026-12-01", reason: "Rusak", notes: "",
    lines: [{ item_id: "item-1", sku: "GOR-30", name: "GORGEOUS 30ML", qty: "4", sisa: 5 }],
};

describe("DisposalFormSchema", () => {
    it("accepts a valid form and converts it to the wire body without the labels and Sisa", () => {
        expect(DisposalFormSchema.safeParse(base).success).toBe(true);
        expect(toDisposalRequest(base)).toEqual({ location_slug: "gfg-sby", occurred_on: "2026-12-01", reason: "Rusak", lines: [{ item_id: "item-1", qty: 4 }] });
        expect(toDisposalRequest({ ...base, notes: " Catatan " })).toHaveProperty("notes", "Catatan");
    });

    it("refuses an empty list, a bad quantity, and a repeated item", () => {
        expect(DisposalFormSchema.safeParse({ ...base, lines: [] }).error?.issues[0]?.message).toBe("Isi minimal satu barang");
        expect(DisposalFormSchema.safeParse({ ...base, lines: [{ ...base.lines[0], qty: "0" }] }).error?.issues[0]?.message).toBe("Jumlah harus lebih dari 0");
        expect(DisposalFormSchema.safeParse({ ...base, lines: [{ ...base.lines[0], qty: "1,5" }] }).error?.issues[0]?.message).toBe("Jumlah harus bilangan bulat");
        expect(DisposalFormSchema.safeParse({ ...base, lines: [base.lines[0], base.lines[0]] }).error?.issues.some((issue) => issue.message === "Barang tidak boleh ganda")).toBe(true);
    });

    it("refuses a quantity above Sisa on the line (AC135)", () => {
        const result = DisposalFormSchema.safeParse({ ...base, lines: [{ ...base.lines[0], qty: "6" }] });
        expect(result.error?.issues[0]).toMatchObject({ path: ["lines", 0, "qty"], message: "Melebihi sisa Reject (Sisa: 5)" });
    });

    it("builds the edit body with the loaded version and the form from a document (Sisa adds the own reservation)", () => {
        const document = disposalDocument();
        const values = disposalFormFromDocument(document);
        expect(values).toMatchObject({ location_slug: "gfg-sby", occurred_on: "2026-12-01", reason: "Rusak", lines: [{ item_id: "item-1", sku: "GOR-30", qty: "4", sisa: 5 }] });
        expect(toDisposalUpdateRequest(values, 3)).toEqual({ expected_version: 3, occurred_on: "2026-12-01", reason: "Rusak", lines: [{ item_id: "item-1", qty: 4 }] });
    });
});
