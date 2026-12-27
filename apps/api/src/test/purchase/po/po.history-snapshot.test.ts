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
