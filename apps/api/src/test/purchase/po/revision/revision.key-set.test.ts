import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRevisionChanges, type PurchaseOrderView } from "../../../../modules/application/purchase/po/revision/revision.compare.shared.js";
import { printModelOf } from "../../../../modules/application/purchase/po/revision/revision.proposed.shared.js";

// Review f1-s2-F1: the print keys and the compare keys of a revision are a contract with the web. This test builds both key sets from the
// real writers and compares them to `revision.key-set.fixture.json`. The web test imports the same file, so a key change in the BE
// fails here first. Update the fixture and the web together.
// bun test --serial src/test/purchase/po/revision/revision.key-set.test.ts

type KeySetFixture = {
    print: { header: string[]; lines: string[]; charges: string[]; payment_terms: string[] };
    compare: { keys: Array<{ group: string; key: string }> };
};
const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "revision.key-set.fixture.json"), "utf8")) as KeySetFixture;

const sortedKeys = (rows: Array<Record<string, unknown>>): string[] => [...new Set(rows.flatMap((row) => Object.keys(row)))].sort();

/** A state with every part of the view; `n` changes every value, so the compare of two states has a row for every field. */
const viewOf = (n: number, shape: { charges: number; terms: number }): PurchaseOrderView => ({
    header: {
        po_number: `PO-${n}`, po_date: `2027-01-0${n}`, expected_delivery_date: `2027-02-0${n}`, currency: n === 1 ? "IDR" : "USD", exchange_rate: n,
        vat_exempt: n === 1, no_additional_charges: n === 1, notes: `note ${n}`, subtotal_amount: 100 * n, total_amount: 110 * n, supplier_payable_amount: 120 * n,
    },
    lines: [{ id: "line-1", slug: "line-slug-1", item_name: "Item", unit: n === 1 ? "PCS" : "BOX", ordered_qty: 10 * n, cancelled_qty: n, unit_price: 1000 * n }],
    charges: Array.from({ length: shape.charges }, (_, index) => ({
        id: `charge-${index}`, label: `Biaya ${n}-${index}`, charge_type: n === 1 ? "FIXED" as const : "PERCENT" as const, percent_value: n === 1 ? null : 10,
        amount: 1000 * n, category: { id: 7, treatment: "LANDED_COST" as const, billed_by: "SUPPLIER" as const },
    })),
    terms: Array.from({ length: shape.terms }, (_, index) => ({ id: `term-${index}`, percent_of_total: 50 * n, due_date: `2027-03-0${n}`, amount: 500 * n + index })),
    supplier_name: "Supplier",
});

describe("review f1-s2-F1: the key sets of the print and the compare match the fixture", () => {
    test("the print model keys of a state with every part", () => {
        const print = printModelOf(viewOf(1, { charges: 2, terms: 2 }), new Map([[7, { slug: "freight", name: "Ongkir" }]]));

        expect(Object.keys(print).sort()).toEqual(["charges", "header", "lines", "payment_terms"]);
        expect(sortedKeys([print.header])).toEqual(FIXTURE.print.header);
        expect(sortedKeys(print.lines)).toEqual(FIXTURE.print.lines);
        expect(sortedKeys(print.charges)).toEqual(FIXTURE.print.charges);
        expect(sortedKeys(print.payment_terms)).toEqual(FIXTURE.print.payment_terms);
    });

    test("the print charge keys are the same when the category is gone (null slug and name)", () => {
        const print = printModelOf(viewOf(1, { charges: 1, terms: 1 }), new Map());

        expect(sortedKeys(print.charges)).toEqual(FIXTURE.print.charges);
    });

    test("the compare keys of two states that differ in every field, with a charge and a term that leave", () => {
        const rows = buildRevisionChanges(viewOf(1, { charges: 2, terms: 2 }), viewOf(2, { charges: 1, terms: 1 }));

        const keys = [...new Set(rows.map((row) => `${row.group}:${row.key}`))].sort().map((pair) => {
            const [group, key] = pair.split(":");
            return { group, key };
        });
        expect(keys).toEqual(FIXTURE.compare.keys);
    });
});
