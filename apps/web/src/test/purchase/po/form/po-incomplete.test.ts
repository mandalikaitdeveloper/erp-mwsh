import { describe, test, expect } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    answeredByChoice,
    buildSubmitChecklist,
    incompleteKeyMessage,
    incompleteKeyToFormPath,
    parseIncompleteKeys,
} from "@/features/purchase/po/po-incomplete";

describe("parseIncompleteKeys", () => {
    test("reads details.missing of a 422 PO_INCOMPLETE", () => {
        const error = new ApiClientError(422, "PO belum lengkap", { code: "PO_INCOMPLETE", details: { missing: ["vat", "items[poi-a].manual_reason"] } });
        expect(parseIncompleteKeys(error)).toEqual(["vat", "items[poi-a].manual_reason"]);
    });

    test.each([
        ["another code", new ApiClientError(422, "x", { code: "VALIDATION_ERROR", details: { missing: ["vat"] } })],
        ["another status", new ApiClientError(409, "x", { code: "PO_INCOMPLETE", details: { missing: ["vat"] } })],
        ["no details", new ApiClientError(422, "x", { code: "PO_INCOMPLETE" })],
        ["missing that is not a list", new ApiClientError(422, "x", { code: "PO_INCOMPLETE", details: { missing: "vat" } })],
        ["a plain error", new Error("boom")],
    ])("returns null for %s", (_label, error) => {
        expect(parseIncompleteKeys(error)).toBeNull();
    });

    test("keeps only string keys", () => {
        const error = new ApiClientError(422, "x", { code: "PO_INCOMPLETE", details: { missing: ["vat", 3, null] } });
        expect(parseIncompleteKeys(error)).toEqual(["vat"]);
    });
});

describe("buildSubmitChecklist (AC10)", () => {
    test("lists the one base row, all done when nothing is missing (hotfix 2026-11-04: five rows hidden)", () => {
        const rows = buildSubmitChecklist([]);
        expect(rows.map((row) => row.label)).toEqual(["Supplier dan item"]);
        expect(rows.every((row) => row.done)).toBe(true);
    });

    test("marks a row missing from its gate keys, including every item key", () => {
        const rows = buildSubmitChecklist(["expected_delivery_date", "vat", "items[poi-a].rm", "supplier"]);
        const byLabel = Object.fromEntries(rows.map((row) => [row.label, row.done]));
        expect(byLabel).toEqual({
            "Supplier dan item": false,
            "Tanggal kirim": false,
            "PPN": false,
        });
    });

    test("adds a row for a reason or a rate only while it is missing", () => {
        const labels = buildSubmitChecklist(["items[poi-a].manual_reason", "items[poi-b].override_reason", "exchange_rate"]).map((row) => row.label);
        expect(labels).toContain("Catatan qty beda WO");
        expect(labels).toContain("Catatan override harga");
        expect(labels).toContain("Kurs");
        expect(buildSubmitChecklist([]).map((row) => row.label)).not.toContain("Kurs");
    });

    test("an unknown key still blocks, under a generic row", () => {
        const rows = buildSubmitChecklist(["something_new"]);
        expect(rows.at(-1)).toEqual({ label: "Data lain belum lengkap", done: false });
    });
});

describe("incompleteKeyToFormPath (AC35)", () => {
    // The detail lists B first; the gate names the item by slug, never by index.
    const items = [{ item_slug: "poi-b" }, { item_slug: "poi-a" }, {}];

    test("finds the row by item slug, not by position", () => {
        expect(incompleteKeyToFormPath("items[poi-a].manual_reason", items)).toBe("items.1.manual_reason");
        expect(incompleteKeyToFormPath("items[poi-b].override_reason", items)).toBe("items.0.override_reason");
        // The gate key still ends in `.rm` (completeness.utils.ts); the form field is the item picker `item_id` (BR18).
        expect(incompleteKeyToFormPath("items[poi-a].rm", items)).toBe("items.1.item_id");
        expect(incompleteKeyToFormPath("items[poi-a].item", items)).toBe("items.1.item_id");
    });

    test("an item slug that is not in the form maps to nothing", () => {
        expect(incompleteKeyToFormPath("items[poi-z].manual_reason", items)).toBeNull();
    });

    test("maps header keys to their form field", () => {
        expect(incompleteKeyToFormPath("supplier", items)).toBe("supplier_slug");
        // The destination gate left the PO (BR7): its old key has no field.
        expect(incompleteKeyToFormPath("destination_warehouse", items)).toBeNull();
        expect(incompleteKeyToFormPath("expected_delivery_date", items)).toBe("expected_delivery_date");
        expect(incompleteKeyToFormPath("exchange_rate", items)).toBe("exchange_rate");
        expect(incompleteKeyToFormPath("items", items)).toBe("items");
        expect(incompleteKeyToFormPath("payment_terms", items)).toBe("payment_terms");
    });

    test("keys with no field of their own map to nothing", () => {
        expect(incompleteKeyToFormPath("vat", items)).toBeNull();
        expect(incompleteKeyToFormPath("charges", items)).toBeNull();
        expect(incompleteKeyToFormPath("items[poi-a].unknown_field", items)).toBeNull();
    });
});

describe("incompleteKeyMessage", () => {
    test("is Indonesian and names the missing thing", () => {
        expect(incompleteKeyMessage("items[poi-a].manual_reason")).toBe("Catatan qty beda WO wajib diisi");
        expect(incompleteKeyMessage("items[poi-a].rm")).toBe("Item tidak aktif atau sudah dihapus");
        expect(incompleteKeyMessage("vat")).toBe("Pilih biaya PPN atau aktifkan Non-PPN");
        expect(incompleteKeyMessage("charges")).toBe("Tambah biaya atau aktifkan Tanpa biaya tambahan");
        expect(incompleteKeyMessage("something_new")).toBe("Data PO belum lengkap");
    });
});

// Whole-branch fix-only round, w6b F1: the editor hides a message once the user's own choice answers its key.
describe("answeredByChoice", () => {
    const off = { noAdditionalCharges: false, vatExempt: false };

    test("charges is answered by 'Tanpa biaya tambahan' or by any charge row", () => {
        expect(answeredByChoice("charges", off, [])).toBe(false);
        expect(answeredByChoice("charges", { ...off, noAdditionalCharges: true }, [])).toBe(true);
        expect(answeredByChoice("charges", off, [{ treatment: null }])).toBe(true);
    });

    test("vat is answered by 'Non-PPN' or by an INPUT_VAT charge, not by another charge", () => {
        expect(answeredByChoice("vat", off, [])).toBe(false);
        expect(answeredByChoice("vat", { ...off, vatExempt: true }, [])).toBe(true);
        expect(answeredByChoice("vat", off, [{ treatment: "INPUT_VAT" }])).toBe(true);
        expect(answeredByChoice("vat", off, [{ treatment: "LANDED_COST" }])).toBe(false);
    });

    test("a key the editor cannot answer stays until the server answers", () => {
        const all = { noAdditionalCharges: true, vatExempt: true };
        for (const key of ["payment_terms", "expected_delivery_date", "brand_new_key"]) {
            expect(answeredByChoice(key, all, [{ treatment: "INPUT_VAT" }])).toBe(false);
        }
    });
});
