// PU2 T42 (BR1, BR2, BR21; AC1, AC5, AC30): the form schema and the converters of the Ganti Supplier page.
import { describe, expect, test } from "vitest";
import { RequestSupplierChangePreviewSchema, RequestSupplierChangeSchema } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import {
    SupplierChangeFormSchema,
    supplierChangeTargetChoice,
    toSupplierChangePreviewRequest,
    toSupplierChangeRequest,
    type SupplierChangeFormValues,
} from "@/features/purchase/po/supplier-change/supplier-change-form.schema";

const ALL = ["l-botol", "l-tutup", "l-label"] as const;
const valid: SupplierChangeFormValues = { supplier_slug: "sinar", line_slugs: [...ALL], target_choice: "NEW", note: "Harga lebih murah" };
const scope = { expectedVersion: 3, allLineSlugs: ALL, targets: [{ slug: "dpo-009", version: 7 }] };
const UUID = "0b0f6a52-1a4a-4a4e-9f43-2f0e8f0c2b11";

describe("SupplierChangeFormSchema", () => {
    test("accepts a supplier, lines, and a note", () => {
        expect(SupplierChangeFormSchema.safeParse(valid).success).toBe(true);
    });

    test("an empty or blank note fails on the note field (AC30)", () => {
        for (const note of ["", "   "]) {
            const result = SupplierChangeFormSchema.safeParse({ ...valid, note });
            expect(result.success).toBe(false);
            expect(result.error?.issues.find((issue) => issue.path[0] === "note")?.message).toBe("Catatan wajib diisi");
        }
    });

    test("a note over 500 characters fails with the shared message", () => {
        const result = SupplierChangeFormSchema.safeParse({ ...valid, note: "a".repeat(501) });
        expect(result.error?.issues.find((issue) => issue.path[0] === "note")?.message).toBe("Catatan maksimal 500 karakter");
    });

    test("no supplier fails on supplier_slug", () => {
        const result = SupplierChangeFormSchema.safeParse({ ...valid, supplier_slug: "" });
        expect(result.error?.issues.find((issue) => issue.path[0] === "supplier_slug")?.message).toBe("Supplier wajib diisi");
    });

    test("no checked line fails on line_slugs", () => {
        const result = SupplierChangeFormSchema.safeParse({ ...valid, line_slugs: [] });
        expect(result.error?.issues.find((issue) => issue.path[0] === "line_slugs")?.message).toBe("Pilih minimal 1 baris");
    });
});

describe("toSupplierChangeRequest", () => {
    test("every line checked sends line_slugs null and no target (BR1, AC1)", () => {
        const body = toSupplierChangeRequest(valid, scope);
        expect(body).toEqual({ expected_version: 3, supplier_slug: "sinar", line_slugs: null, note: "Harga lebih murah" });
        expect(RequestSupplierChangeSchema.safeParse({ ...body, idempotency_key: UUID }).success).toBe(true);
    });

    test("a part of the lines sends the checked slugs and the NEW target by default (BR2)", () => {
        const body = toSupplierChangeRequest({ ...valid, line_slugs: ["l-label"] }, scope);
        expect(body).toEqual({ expected_version: 3, supplier_slug: "sinar", line_slugs: ["l-label"], target: { kind: "NEW" }, note: "Harga lebih murah" });
        expect(RequestSupplierChangeSchema.safeParse({ ...body, idempotency_key: UUID }).success).toBe(true);
    });

    test("a chosen draft sends EXISTING with the version of the preview (AC5)", () => {
        const body = toSupplierChangeRequest({ ...valid, line_slugs: ["l-label"], target_choice: supplierChangeTargetChoice("dpo-009") }, scope);
        expect(body.target).toEqual({ kind: "EXISTING", slug: "dpo-009", expected_version: 7 });
    });

    test("a chosen draft that the preview no longer lists falls back to NEW", () => {
        const body = toSupplierChangeRequest({ ...valid, line_slugs: ["l-label"], target_choice: supplierChangeTargetChoice("dpo-gone") }, scope);
        expect(body.target).toEqual({ kind: "NEW" });
    });

    test("the checked lines keep the order of the draft and the note is trimmed", () => {
        const body = toSupplierChangeRequest({ ...valid, line_slugs: ["l-label", "l-botol"], note: "  Harga lebih murah  " }, scope);
        expect(body.line_slugs).toEqual(["l-botol", "l-label"]);
        expect(body.note).toBe("Harga lebih murah");
    });
});

describe("toSupplierChangePreviewRequest", () => {
    test("waits (null) without a supplier or without a checked line", () => {
        expect(toSupplierChangePreviewRequest({ ...valid, supplier_slug: "" }, scope)).toBeNull();
        expect(toSupplierChangePreviewRequest({ ...valid, line_slugs: [] }, scope)).toBeNull();
    });

    test("does not need the note", () => {
        const withoutNote: SupplierChangeFormValues = { ...valid, note: "" };
        const body = toSupplierChangePreviewRequest(withoutNote, scope);
        expect(body).toEqual({ expected_version: 3, supplier_slug: "sinar", line_slugs: null });
        expect(RequestSupplierChangePreviewSchema.safeParse(body).success).toBe(true);
    });

    test("a part of the lines carries its target", () => {
        const body = toSupplierChangePreviewRequest({ ...valid, line_slugs: ["l-label"], target_choice: supplierChangeTargetChoice("dpo-009") }, scope);
        expect(body).toEqual({ expected_version: 3, supplier_slug: "sinar", line_slugs: ["l-label"], target: { kind: "EXISTING", slug: "dpo-009", expected_version: 7 } });
    });
});
