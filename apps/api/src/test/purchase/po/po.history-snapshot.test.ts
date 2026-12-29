import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { decimalString, diffDraftSnapshots, parseHistoryChanges, type DraftSnapshot } from "../../../modules/application/purchase/internal/purchase-order-history.shared.js";

// PU1 T11 (BR13; data.md → History row shape): one DRAFT_* row per save with only the changed values.
const line = (over: Record<string, unknown> = {}) => ({ ordered_qty: "10.00", unit_price: "1000.0000", manual_priority: "NON_PRIORITY", ...over });
const snapshot = (over: Partial<DraftSnapshot> = {}): DraftSnapshot => ({ header: { notes: "a", currency: "IDR" }, lines: { "poi-a": line() }, ...over });

describe("decimalString (D07)", () => {
    test("writes the column scale, whatever the input type", () => {
        expect(decimalString(new Prisma.Decimal(1500), 4)).toBe("1500.0000");
        expect(decimalString(10, 2)).toBe("10.00");
        expect(decimalString("2.5", 2)).toBe("2.50");
    });
});

describe("diffDraftSnapshots", () => {
    test("an unchanged save gives no diff", () => {
        expect(diffDraftSnapshots(snapshot(), snapshot())).toBeNull();
    });

    test("keeps only the changed keys of the header and of each line, keyed by slug", () => {
        const diff = diffDraftSnapshots(
            snapshot(),
            snapshot({ header: { notes: "b", currency: "IDR" }, lines: { "poi-a": line({ unit_price: "1500.0000" }) } }),
        );

        expect(diff).toEqual({
            before: { header: { notes: "a" }, lines: { "poi-a": { unit_price: "1000.0000" } } },
            after: { header: { notes: "b" }, lines: { "poi-a": { unit_price: "1500.0000" } } },
        });
    });

    test("an added line is null before and complete after; a removed line is the reverse", () => {
        const added = diffDraftSnapshots(snapshot(), snapshot({ lines: { "poi-a": line(), "poi-b": line({ ordered_qty: "5.00" }) } }));
        const removed = diffDraftSnapshots(snapshot({ lines: { "poi-a": line(), "poi-b": line() } }), snapshot());

        expect(added).toEqual({ before: { lines: { "poi-b": null } }, after: { lines: { "poi-b": line({ ordered_qty: "5.00" }) } } });
        expect(removed).toEqual({ before: { lines: { "poi-b": line() } }, after: { lines: { "poi-b": null } } });
    });

    test("an array value (charges, payment terms) is compared by content", () => {
        const terms = [{ percent_of_total: "100.00", due_date: "2027-01-10" }];
        expect(diffDraftSnapshots(snapshot({ header: { payment_terms: terms } }), snapshot({ header: { payment_terms: [...terms] } }))).toBeNull();

        const changed = diffDraftSnapshots(snapshot({ header: { payment_terms: terms } }), snapshot({ header: { payment_terms: [{ percent_of_total: "100.00", due_date: "2027-02-10" }] } }));
        expect(changed?.after.header?.payment_terms).toEqual([{ percent_of_total: "100.00", due_date: "2027-02-10" }]);
    });

    test("a key outside the closed lists is ignored", () => {
        expect(diffDraftSnapshots(snapshot({ header: { secret: "a" } }), snapshot({ header: { secret: "b" } }))).toBeNull();
    });

    test("a create leaves out every empty value: null, empty text, and an empty array (data.md: every non-empty value)", () => {
        const empty: DraftSnapshot = { header: {}, lines: {} };
        const created = snapshot({
            header: { notes: "", expected_delivery_date: null, charges: [], payment_terms: [], supplier: "pt-a", currency: "IDR" },
            lines: { "poi-a": line({ manual_reason: null, override_reason: "", notes: null, expected_delivery_date: null }) },
        });

        const diff = diffDraftSnapshots(empty, created);

        expect(diff?.after.header).toEqual({ supplier: "pt-a", currency: "IDR" });
        expect(diff?.after.lines).toEqual({ "poi-a": line() });
    });

    test("an added line leaves out its empty values; a value cleared by an update stays as null", () => {
        const added = diffDraftSnapshots(snapshot(), snapshot({ lines: { "poi-a": line(), "poi-b": line({ notes: null, manual_reason: "" }) } }));
        expect(added?.after.lines?.["poi-b"]).toEqual(line());

        const cleared = diffDraftSnapshots(snapshot({ header: { notes: "a" } }), snapshot({ header: { notes: null } }));
        expect(cleared).toEqual({ before: { header: { notes: "a" } }, after: { header: { notes: null } } });
    });
});

// PU1 T12 F1, F2 (security review of the be-basis track).
describe("diffDraftSnapshots own keys and stable values", () => {
    test.each(["constructor", "__proto__", "toString"])("F1: a line slug %s is an added line, never an existing one", (slug) => {
        const after = snapshot();
        Object.defineProperty(after.lines, slug, { value: line({ ordered_qty: "5.00" }), enumerable: true, configurable: true, writable: true });

        const diff = diffDraftSnapshots(snapshot(), after);

        expect(diff?.before.lines && Object.getOwnPropertyDescriptor(diff.before.lines, slug)?.value).toBeNull();
        expect(diff?.after.lines && Object.getOwnPropertyDescriptor(diff.after.lines, slug)?.value).toEqual(line({ ordered_qty: "5.00" }));
    });

    test("F1: a snapshot without that slug does not read an inherited value as a line", () => {
        expect(diffDraftSnapshots(snapshot(), snapshot())).toBeNull();
        const removed = snapshot();
        Object.defineProperty(removed.lines, "constructor", { value: line(), enumerable: true, configurable: true, writable: true });
        const diff = diffDraftSnapshots(removed, snapshot());
        expect(diff?.before.lines && Object.getOwnPropertyDescriptor(diff.before.lines, "constructor")?.value).toEqual(line());
        expect(diff?.after.lines && Object.getOwnPropertyDescriptor(diff.after.lines, "constructor")?.value).toBeNull();
    });

    test("F2: the same array with swapped key order compares as equal; a real change is listed", () => {
        const terms = [{ percent_of_total: "100.00", due_date: "2027-01-10" }];
        const swapped = [{ due_date: "2027-01-10", percent_of_total: "100.00" }];
        expect(diffDraftSnapshots(snapshot({ header: { payment_terms: terms } }), snapshot({ header: { payment_terms: swapped } }))).toBeNull();

        const charges = [{ label: "Freight", charge_type: "FIXED", percent_value: null, amount: "10.00" }];
        const swappedCharges = [{ amount: "10.00", percent_value: null, charge_type: "FIXED", label: "Freight" }];
        expect(diffDraftSnapshots(snapshot({ header: { charges } }), snapshot({ header: { charges: swappedCharges } }))).toBeNull();
        expect(diffDraftSnapshots(snapshot({ header: { charges } }), snapshot({ header: { charges: [{ ...swappedCharges[0], amount: "11.00" }] } }))).not.toBeNull();
    });
});

describe("parseHistoryChanges", () => {
    test("a DRAFT_UPDATED row gives one change per changed field, with the line slug or null", () => {
        const changes = parseHistoryChanges(
            "DRAFT_UPDATED",
            { version: 2, header: { notes: "a" }, lines: { "poi-a": { unit_price: "1000.0000" } } },
            { version: 3, header: { notes: "b" }, lines: { "poi-a": { unit_price: "1500.0000" } } },
        );

        expect(changes).toEqual([
            { field: "notes", line_slug: null, before: "a", after: "b" },
            { field: "unit_price", line_slug: "poi-a", before: "1000.0000", after: "1500.0000" },
        ]);
    });

    test("an added line lists each value with a null before", () => {
        const changes = parseHistoryChanges("DRAFT_UPDATED", { version: 2, lines: { "poi-b": null } }, { version: 3, lines: { "poi-b": { ordered_qty: "5.00" } } });

        expect(changes).toEqual([{ field: "ordered_qty", line_slug: "poi-b", before: null, after: "5.00" }]);
    });

    test("F1: a line slug constructor on the after side only gives before null for each key, never an inherited value", () => {
        // JSON.parse makes `constructor` an own key, as a stored row does.
        const after = JSON.parse('{"version":3,"lines":{"constructor":{"ordered_qty":"5.00","unit_price":"1000.0000"}}}') as unknown;

        expect(parseHistoryChanges("DRAFT_UPDATED", { version: 2 }, after)).toEqual([
            { field: "ordered_qty", line_slug: "constructor", before: null, after: "5.00" },
            { field: "unit_price", line_slug: "constructor", before: null, after: "1000.0000" },
        ]);
    });

    test("DRAFT_CREATED reads before { version: 0 } and every value of after", () => {
        expect(parseHistoryChanges("DRAFT_CREATED", { version: 0 }, { version: 1, header: { notes: "x" } }))
            .toEqual([{ field: "notes", line_slug: null, before: null, after: "x" }]);
    });

    test("an old type gives changes []", () => {
        expect(parseHistoryChanges("SUBMITTED", { status: "DRAFT", version: 1 }, { status: "PENDING_APPROVAL", version: 2 })).toEqual([]);
        expect(parseHistoryChanges("AMENDED", { version: 1 }, { version: 2 })).toEqual([]);
    });

    test("a broken row gives changes [] and never throws", () => {
        expect(parseHistoryChanges("DRAFT_UPDATED", null, "text")).toEqual([]);
        expect(parseHistoryChanges("DRAFT_UPDATED", { header: 5 }, { lines: [1] })).toEqual([]);
        expect(parseHistoryChanges("DRAFT_UPDATED", { lines: { "poi-a": "x" } }, { lines: {} })).toEqual([]);
    });
});

// PU2 T36 (BR15; api.md → History rows; AC24, AC33 read): the three new types map to changes[] with the fields of data.md.
describe("parseHistoryChanges of the PU2 types", () => {
    const supplier = (slug: string) => ({ id: 1, slug, name: slug.toUpperCase(), category: "LOCAL" });

    test("SUPPLIER_CHANGED: the supplier, the line prices, and the moved lines", () => {
        const changes = parseHistoryChanges("SUPPLIER_CHANGED",
            { version: 1, header: { supplier: supplier("a") }, lines: { "poi-a": { unit_price: "1500.0000" } } },
            { version: 2, header: { supplier: supplier("b") }, lines: { "poi-a": { unit_price: "1400.0000" } }, moved_lines: [{ line_slug: "poi-x", item_name: "Tutup", ordered_qty: "5.00" }], moved_to: "dpo-new" });

        expect(changes).toEqual([
            { field: "supplier", line_slug: null, before: JSON.stringify(supplier("a")), after: JSON.stringify(supplier("b")) },
            { field: "moved_lines", line_slug: null, before: null, after: JSON.stringify([{ line_slug: "poi-x", item_name: "Tutup", ordered_qty: "5.00" }]) },
            { field: "moved_to", line_slug: null, before: null, after: "dpo-new" },
            { field: "unit_price", line_slug: "poi-a", before: "1500.0000", after: "1400.0000" },
        ]);
    });

    test("AC33: DRAFT_MERGED lists merged_from and the received lines with ordered_qty and origin_slug", () => {
        const changes = parseHistoryChanges("DRAFT_MERGED",
            { version: 1, lines: { "poi-b": null } },
            { version: 2, merged_from: [{ po_id: "p2", slug: "dpo-002", po_label: "DPO-002" }], lines: { "poi-b": { ordered_qty: "10.00", origin_slug: "dpo-002" } } });

        expect(changes).toEqual([
            { field: "merged_from", line_slug: null, before: null, after: JSON.stringify([{ po_id: "p2", slug: "dpo-002", po_label: "DPO-002" }]) },
            { field: "ordered_qty", line_slug: "poi-b", before: null, after: "10.00" },
            { field: "origin_slug", line_slug: "poi-b", before: null, after: "dpo-002" },
        ]);
    });

    test("AC24: DRAFT_SPLIT on the origin shows 10,000 to 6,000 and split_to; the new draft shows split_from and its lines", () => {
        const origin = parseHistoryChanges("DRAFT_SPLIT",
            { version: 1, lines: { "poi-a": { ordered_qty: "10000.00" } } },
            { version: 2, lines: { "poi-a": { ordered_qty: "6000.00" } }, split_to: [{ slug: "dpo-011" }] });
        const created = parseHistoryChanges("DRAFT_SPLIT", { version: 0 },
            { version: 1, split_from: { slug: "dpo-010", po_label: "DPO-010" }, lines: { "poi-n": { ordered_qty: "4000.00", unit_price: "1500.0000", origin_slug: "poi-a" } } });

        expect(origin).toEqual([
            { field: "split_to", line_slug: null, before: null, after: JSON.stringify([{ slug: "dpo-011" }]) },
            { field: "ordered_qty", line_slug: "poi-a", before: "10000.00", after: "6000.00" },
        ]);
        expect(created).toEqual([
            { field: "split_from", line_slug: null, before: null, after: JSON.stringify({ slug: "dpo-010", po_label: "DPO-010" }) },
            { field: "ordered_qty", line_slug: "poi-n", before: null, after: "4000.00" },
            { field: "unit_price", line_slug: "poi-n", before: null, after: "1500.0000" },
            { field: "origin_slug", line_slug: "poi-n", before: null, after: "poi-a" },
        ]);
    });

    test("a broken row of a new type gives changes [] and never throws", () => {
        for (const type of ["SUPPLIER_CHANGED", "DRAFT_MERGED", "DRAFT_SPLIT"] as const) {
            expect(parseHistoryChanges(type, null, "text")).toEqual([]);
            expect(parseHistoryChanges(type, { version: 1 }, { lines: [1] })).toEqual([]);
            expect(parseHistoryChanges(type, { version: 1 }, { header: 5 })).toEqual([]);
        }
    });
});
