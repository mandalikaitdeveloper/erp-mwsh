import { describe, expect, test } from "vitest";
import { RequestPurchaseOrderGeneralReceiptSchema } from "@erp/shared/purchase/po/po.schema";
import {
    GeneralReceiptFormSchema,
    GeneralReasonFormSchema,
    toGeneralReceiptRequest,
    type GeneralReceiptFormValues,
} from "@/features/purchase/po/receipt/general-receipt-form.schema";

const values = (qtys: string[], notes = ""): GeneralReceiptFormValues => ({
    notes,
    lines: qtys.map((qty, index) => ({ po_item_slug: `poi-${index}`, name: `Barang ${index}`, uom: "pcs", open_qty: 10, qty })),
});

describe("GeneralReceiptFormSchema", () => {
    test("accepts one filled line and ignores blank lines", () => {
        expect(GeneralReceiptFormSchema.safeParse(values(["3", ""])).success).toBe(true);
    });

    test("refuses a form with no quantity", () => {
        const result = GeneralReceiptFormSchema.safeParse(values(["", " "]));
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Isi jumlah terima minimal satu baris");
    });

    test("refuses zero, text, and more than the open quantity with Indonesian messages", () => {
        const messages = (qty: string) => GeneralReceiptFormSchema.safeParse(values([qty])).error?.issues.map((issue) => issue.message);
        expect(messages("0")).toEqual(["Jumlah minimal 0,01"]);
        expect(messages("abc")).toEqual(["Jumlah tidak valid"]);
        expect(messages("10,5")).toEqual(["Melebihi sisa pesanan (10 pcs)"]);
        expect(messages("1,234")).toEqual(["Maksimal 2 angka desimal"]);
    });

    test("puts the error on the line quantity field", () => {
        const issue = GeneralReceiptFormSchema.safeParse(values(["", "20"])).error?.issues[0];
        expect(issue?.path).toEqual(["lines", 1, "qty"]);
    });

    test("keeps the shared notes limit", () => {
        expect(GeneralReceiptFormSchema.safeParse(values(["1"], "x".repeat(2_001))).success).toBe(false);
    });
});

describe("toGeneralReceiptRequest", () => {
    test("sends only filled lines, converts the decimal comma, and trims notes", () => {
        const body = toGeneralReceiptRequest(values(["3", "", "2,5"], "  Dus baik  "));

        expect(body).toEqual({
            notes: "Dus baik",
            items: [{ po_item_slug: "poi-0", qty: 3 }, { po_item_slug: "poi-2", qty: 2.5 }],
        });
    });

    test("sends null notes when the field is empty", () => {
        expect(toGeneralReceiptRequest(values(["1"])).notes).toBeNull();
    });

    test("the body with a key passes the shared wire schema", () => {
        const body = toGeneralReceiptRequest(values(["3"], "ok"));
        const wire = RequestPurchaseOrderGeneralReceiptSchema.safeParse({ ...body, idempotency_key: crypto.randomUUID() });
        expect(wire.success).toBe(true);
    });
});

describe("GeneralReasonFormSchema", () => {
    test("needs a reason and keeps the shared limit", () => {
        expect(GeneralReasonFormSchema.safeParse({ reason: "  " }).error?.issues[0]?.message).toBe("Alasan wajib diisi");
        expect(GeneralReasonFormSchema.safeParse({ reason: "x".repeat(501) }).success).toBe(false);
        expect(GeneralReasonFormSchema.safeParse({ reason: "Salah input" }).success).toBe(true);
    });
});
