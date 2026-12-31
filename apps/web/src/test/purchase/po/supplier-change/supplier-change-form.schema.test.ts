// draft-move-panel T14 (BR4, BR5, BR6, BR8, BR11; AC4, AC5, AC6, AC11, AC14): the form schema and the converters of the panel "Ubah Supplier".
import { describe, expect, test } from "vitest";
import { RequestSupplierChangePreviewSchema, RequestSupplierChangeSchema } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import {
    SUPPLIER_CHANGE_TARGET_EXISTING,
    SUPPLIER_CHANGE_TARGET_NEW,
    alignMoveRows,
    checkedLineSlugs,
    isWholeDraftChange,
    moveFieldPath,
    startMoveRows,
    supplierChangeFormSchema,
    supplierChangeTargetChoice,
    toSupplierChangePreviewRequest,
    toSupplierChangeRequest,
    type SupplierChangeFormValues,
    type SupplierChangeScope,
} from "@/features/purchase/po/supplier-change/supplier-change-form.schema";

const LINES = [{ slug: "l-botol", ordered_qty: 7000 }, { slug: "l-tutup", ordered_qty: 2000 }, { slug: "l-label", ordered_qty: 1000.5 }];
const scope: SupplierChangeScope = { expectedVersion: 3, currentSupplierSlug: "heliconia", lines: LINES, targets: [{ slug: "dpo-009", version: 7 }] };
const row = (line_slug: string, checked: boolean, quantity: number | null) => ({ line_slug, checked, quantity });
const full = startMoveRows(LINES, undefined);
/** 3,000 of the first line only. */
const part = [row("l-botol", true, 3000), row("l-tutup", false, 2000), row("l-label", false, 1000.5)];
const valid: SupplierChangeFormValues = { supplier_slug: "sinar", lines: full, target_choice: SUPPLIER_CHANGE_TARGET_NEW, note: "Harga lebih murah" };
const UUID = "0b0f6a52-1a4a-4a4e-9f43-2f0e8f0c2b11";
const schema = supplierChangeFormSchema(scope);
const messageAt = (values: SupplierChangeFormValues, path: string): string | undefined =>
    schema.safeParse(values).error?.issues.find((issue) => issue.path.join(".") === path)?.message;

describe("start values (U5)", () => {
    test("from a menu every line is checked with its full quantity", () => {
        expect(full).toEqual([row("l-botol", true, 7000), row("l-tutup", true, 2000), row("l-label", true, 1000.5)]);
    });

    test("from an item row only that line is checked; a line that left the draft checks no other line", () => {
        expect(startMoveRows(LINES, ["l-tutup"]).map((entry) => entry.checked)).toEqual([false, true, false]);
        expect(startMoveRows(LINES, ["l-gone"]).some((entry) => entry.checked)).toBe(false);
        expect(startMoveRows(LINES, []).some((entry) => entry.checked)).toBe(false);
    });

    test("a reloaded draft keeps the input of each line, follows a full quantity, and adds a new line unchecked", () => {
        const next = [{ slug: "l-botol", ordered_qty: 6000 }, { slug: "l-tutup", ordered_qty: 2500 }, { slug: "l-new", ordered_qty: 10 }];
        const rows = [row("l-botol", true, 3000), row("l-tutup", true, 2000), row("l-label", true, 1000.5)];
        expect(alignMoveRows(rows, LINES, next)).toEqual([row("l-botol", true, 3000), row("l-tutup", true, 2500), row("l-new", false, 10)]);
    });
});

describe("supplierChangeFormSchema", () => {
    test("accepts a supplier, quantities, and a note", () => {
        expect(schema.safeParse(valid).success).toBe(true);
        expect(schema.safeParse({ ...valid, lines: part }).success).toBe(true);
    });

    test("BR11, AC14: with another supplier an empty or blank note fails on the note field", () => {
        for (const note of ["", "   "]) expect(messageAt({ ...valid, note }, "note")).toBe("Catatan wajib diisi");
    });

    test("BR11, AC7: with the current supplier the note is optional", () => {
        expect(schema.safeParse({ ...valid, supplier_slug: "heliconia", lines: part, note: "" }).success).toBe(true);
    });

    test("a note over 500 characters fails with the shared message for either supplier", () => {
        expect(messageAt({ ...valid, note: "a".repeat(501) }, "note")).toBe("Catatan maksimal 500 karakter");
        expect(messageAt({ ...valid, supplier_slug: "heliconia", note: "a".repeat(501) }, "note")).toBe("Catatan maksimal 500 karakter");
    });

    test("no supplier fails on supplier_slug", () => {
        expect(messageAt({ ...valid, supplier_slug: "" }, "supplier_slug")).toBe("Supplier wajib diisi");
    });

    test("no checked line fails on lines", () => {
        expect(messageAt({ ...valid, lines: full.map((entry) => ({ ...entry, checked: false })) }, "lines")).toBe("Pilih minimal 1 item");
    });

    test.each([
        [null, "Isi qty pindah"],
        [0, "Qty pindah harus lebih dari 0"],
        [-5, "Qty pindah harus lebih dari 0"],
        [7000.01, "Maksimal 7.000"],
        [7500, "Maksimal 7.000"],
        [10.125, "Maksimal 2 angka desimal"],
    ])("BR4: quantity %s of a line of 7,000 fails at its field", (quantity, message) => {
        expect(messageAt({ ...valid, lines: [row("l-botol", true, quantity), ...part.slice(1)] }, "lines.0.quantity")).toBe(message);
    });

    test("BR4: the bounds 0.01 and the full quantity are valid", () => {
        for (const quantity of [0.01, 7000]) expect(schema.safeParse({ ...valid, lines: [row("l-botol", true, quantity), ...part.slice(1)] }).success).toBe(true);
    });

    test("the quantity of an unchecked line is not checked", () => {
        expect(schema.safeParse({ ...valid, lines: [part[0]!, row("l-tutup", false, null), part[2]!] }).success).toBe(true);
    });

    test("'Draft yang ada' without a draft fails on target_choice, but not on a whole-draft change that hides it", () => {
        expect(messageAt({ ...valid, lines: part, target_choice: SUPPLIER_CHANGE_TARGET_EXISTING }, "target_choice")).toBe("Pilih draft tujuan");
        expect(schema.safeParse({ ...valid, target_choice: SUPPLIER_CHANGE_TARGET_EXISTING }).success).toBe(true);
    });
});

describe("isWholeDraftChange (BR8, U8)", () => {
    test("every full line with another supplier is a whole-draft change", () => {
        expect(isWholeDraftChange(valid, scope)).toBe(true);
    });

    test("a part of a quantity, a part of the lines, the current supplier, or no supplier is not", () => {
        expect(isWholeDraftChange({ ...valid, lines: [row("l-botol", true, 3000), ...full.slice(1)] }, scope)).toBe(false);
        expect(isWholeDraftChange({ ...valid, lines: part }, scope)).toBe(false);
        expect(isWholeDraftChange({ ...valid, supplier_slug: "heliconia" }, scope)).toBe(false);
        expect(isWholeDraftChange({ ...valid, supplier_slug: "" }, scope)).toBe(false);
    });
});

describe("toSupplierChangeRequest", () => {
    test("a whole-draft change sends every line with its full quantity and no target (BR8, AC11)", () => {
        const body = toSupplierChangeRequest({ ...valid, target_choice: supplierChangeTargetChoice("dpo-009") }, scope);
        expect(body).toEqual({
            expected_version: 3, supplier_slug: "sinar", note: "Harga lebih murah",
            lines: [{ line_slug: "l-botol", quantity: 7000 }, { line_slug: "l-tutup", quantity: 2000 }, { line_slug: "l-label", quantity: 1000.5 }],
        });
        expect(RequestSupplierChangeSchema.safeParse({ ...body, idempotency_key: UUID }).success).toBe(true);
    });

    test("a move sends the checked lines with their quantity and the NEW target by default (AC4)", () => {
        const body = toSupplierChangeRequest({ ...valid, lines: part }, scope);
        expect(body).toEqual({ expected_version: 3, supplier_slug: "sinar", lines: [{ line_slug: "l-botol", quantity: 3000 }], target: { kind: "NEW" }, note: "Harga lebih murah" });
        expect(RequestSupplierChangeSchema.safeParse({ ...body, idempotency_key: UUID }).success).toBe(true);
    });

    test("the current supplier is always a move, with an empty note (AC7)", () => {
        const body = toSupplierChangeRequest({ ...valid, supplier_slug: "heliconia", lines: full, note: " " }, scope);
        expect(body.target).toEqual({ kind: "NEW" });
        expect(body.note).toBe("");
        expect(RequestSupplierChangeSchema.safeParse({ ...body, idempotency_key: UUID }).success).toBe(true);
    });

    test("a chosen draft sends EXISTING with the version of the preview (AC8)", () => {
        const body = toSupplierChangeRequest({ ...valid, lines: part, target_choice: supplierChangeTargetChoice("dpo-009") }, scope);
        expect(body.target).toEqual({ kind: "EXISTING", slug: "dpo-009", expected_version: 7 });
    });

    test("the note is trimmed", () => {
        expect(toSupplierChangeRequest({ ...valid, note: "  Harga lebih murah  " }, scope).note).toBe("Harga lebih murah");
    });
});

describe("toSupplierChangePreviewRequest", () => {
    test("waits (null) without a supplier, without a checked line, or with an invalid quantity", () => {
        expect(toSupplierChangePreviewRequest({ ...valid, supplier_slug: "" }, scope)).toBeNull();
        expect(toSupplierChangePreviewRequest({ ...valid, lines: full.map((entry) => ({ ...entry, checked: false })) }, scope)).toBeNull();
        for (const quantity of [null, 0, 7500, 10.125]) {
            expect(toSupplierChangePreviewRequest({ ...valid, lines: [row("l-botol", true, quantity), ...part.slice(1)] }, scope)).toBeNull();
        }
    });

    test("does not need the note", () => {
        const withoutNote: SupplierChangeFormValues = { ...valid, lines: part, note: "" };
        const body = toSupplierChangePreviewRequest(withoutNote, scope);
        expect(body).toEqual({ expected_version: 3, supplier_slug: "sinar", lines: [{ line_slug: "l-botol", quantity: 3000 }], target: { kind: "NEW" } });
        expect(RequestSupplierChangePreviewSchema.safeParse(body).success).toBe(true);
    });

    test("'Draft yang ada' without a draft still previews, as a new draft: the answer lists the drafts", () => {
        expect(toSupplierChangePreviewRequest({ ...valid, lines: part, target_choice: SUPPLIER_CHANGE_TARGET_EXISTING }, scope)?.target).toEqual({ kind: "NEW" });
    });

    test("a move carries its chosen draft", () => {
        expect(toSupplierChangePreviewRequest({ ...valid, lines: part, target_choice: supplierChangeTargetChoice("dpo-009") }, scope)?.target)
            .toEqual({ kind: "EXISTING", slug: "dpo-009", expected_version: 7 });
    });
});

describe("checkedLineSlugs (supplier options)", () => {
    test("a part of the lines names them; every line is undefined", () => {
        expect(checkedLineSlugs(part)).toEqual(["l-botol"]);
        expect(checkedLineSlugs(full)).toBeUndefined();
    });
});

describe("moveFieldPath: a 400 of the server at its field", () => {
    const lines = [row("l-botol", false, 7000), row("l-tutup", true, 500), row("l-label", true, 10)];

    test("the index of the sent lines becomes the row of the form", () => {
        expect(moveFieldPath(["lines", 1, "quantity"], lines)).toBe("lines.2.quantity");
        expect(moveFieldPath("lines.0.quantity", lines)).toBe("lines.1.quantity");
    });

    test("note, supplier_slug, and target have their field; every other path has none", () => {
        expect(moveFieldPath(["note"], lines)).toBe("note");
        expect(moveFieldPath("supplier_slug", lines)).toBe("supplier_slug");
        expect(moveFieldPath(["target", "slug"], lines)).toBe("target_choice");
        for (const path of [["lines", 9, "quantity"], ["lines"], ["expected_version"], ""]) expect(moveFieldPath(path, lines)).toBeNull();
    });
});
