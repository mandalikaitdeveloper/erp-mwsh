import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { findMissingFields, type CompletenessInput } from "../../../modules/application/purchase/po/approval/completeness.utils.js";

// The DB CHECK purchase_orders_exchange_rate_check keeps a stored rate inside (0, 1_000_000], so the
// "exchange_rate" key cannot be reached through a stored PO. This pure test proves the gate rule itself.
const d = (value: number | string) => new Prisma.Decimal(value);

const complete = (patch: Partial<CompletenessInput> = {}): CompletenessInput => ({
    supplierActive: true,
    expectedDeliveryDate: new Date("2026-11-30T00:00:00.000Z"),
    exchangeRate: d(1),
    supplierPayable: d(1000),
    termAmounts: [d(1000)],
    chargeTreatments: [],
    noAdditionalCharges: true,
    vatExempt: true,
    items: [{ slug: "poi-a", rmActive: true, orderedQty: d(10), unitPrice: d(100), masterPrice: d(100), overrideReason: null, manualReason: null, manualQty: d(0), woOpenQty: null }],
    ...patch,
});

describe("findMissingFields exchange_rate (BR5)", () => {
    test("a complete input has no missing key", () => {
        expect(findMissingFields(complete())).toEqual([]);
    });

    test.each([
        ["zero", 0],
        ["negative", -1],
        ["above the upper bound", "1000000.000001"],
    ])("a %s rate is listed as exchange_rate", (_label, rate) => {
        expect(findMissingFields(complete({ exchangeRate: d(rate) }))).toEqual(["exchange_rate"]);
    });

    test("the bounds themselves are valid", () => {
        expect(findMissingFields(complete({ exchangeRate: d("0.000001") }))).toEqual([]);
        expect(findMissingFields(complete({ exchangeRate: d(1_000_000) }))).toEqual([]);
    });
});

// PU1 T10 (BR9) ends the hotfix of 2026-11-04 for the delivery date and the payment terms; charges and VAT stay optional.
describe("findMissingFields optional keys", () => {
    test("no charge and no VAT choice are not listed", () => {
        expect(findMissingFields(complete({ noAdditionalCharges: false, vatExempt: false }))).toEqual([]);
    });

    test("no delivery date and no term are listed (BR9)", () => {
        expect(findMissingFields(complete({ expectedDeliveryDate: null, termAmounts: [] }))).toEqual(["expected_delivery_date", "payment_terms"]);
    });

    test("terms that are given must still equal the supplier payable", () => {
        expect(findMissingFields(complete({ termAmounts: [d(400)] }))).toEqual(["payment_terms"]);
    });
});

// PU1 T10 (BR6): the WO note is required only above the allocation (manual_qty > 0). The price override note stays optional.
describe("findMissingFields optional reasons", () => {
    test("a WO quantity difference below the allocation and a price override without reasons are not listed", () => {
        const item = { slug: "poi-a", rmActive: true, orderedQty: d(80), unitPrice: d(150), masterPrice: d(100), overrideReason: null, manualReason: null, manualQty: d(0), woOpenQty: d(100) };
        expect(findMissingFields(complete({ items: [item] }))).toEqual([]);
    });

    test("the gate has no destination warehouse input (BR7): a complete input lists no destination key", () => {
        expect(findMissingFields(complete())).not.toContain("destination_warehouse");
        expect("destinationWarehouse" in complete()).toBe(false);
    });
});

// PU1 T10 (BR6, BR9; AC11, AC28, AC37): the delivery date and the payment terms are required again, and a note
// is required only on an allocated line with a quantity above its allocation (manual_qty > 0).
describe("findMissingFields PU1 gate (BR6, BR9)", () => {
    const line = { slug: "poi-a", rmActive: true, orderedQty: d(10), unitPrice: d(100), masterPrice: d(100), overrideReason: null, manualReason: null, manualQty: d(0), woOpenQty: null };

    test("AC11: no price, no terms, and no delivery date are listed together, in the fixed order", () => {
        const input = complete({ expectedDeliveryDate: null, termAmounts: [], items: [{ ...line, unitPrice: d(0) }] });
        expect(findMissingFields(input)).toEqual(["items", "expected_delivery_date", "payment_terms"]);
    });

    test("AC28: an allocated line above its allocation without a note lists items[<slug>].manual_reason", () => {
        expect(findMissingFields(complete({ items: [{ ...line, manualQty: d(2), woOpenQty: d(8) }] }))).toEqual(["items[poi-a].manual_reason"]);
    });

    test("AC28: a note removes the key", () => {
        expect(findMissingFields(complete({ items: [{ ...line, manualQty: d(2), woOpenQty: d(8), manualReason: "Stok" }] }))).toEqual([]);
    });

    test("AC37: an allocated line below the open WO quantity needs no note", () => {
        expect(findMissingFields(complete({ items: [{ ...line, manualQty: d(0), woOpenQty: d(20) }] }))).toEqual([]);
    });

    test("a manual line without an allocation needs no note, whatever manual_qty is", () => {
        expect(findMissingFields(complete({ items: [{ ...line, manualQty: d(10), woOpenQty: null }] }))).toEqual([]);
    });

    test("charges, VAT, and the price override note stay optional", () => {
        const input = complete({ noAdditionalCharges: false, vatExempt: false, items: [{ ...line, unitPrice: d(150), masterPrice: d(100) }], supplierPayable: d(1000) });
        expect(findMissingFields(input)).toEqual([]);
    });
});

describe("findMissingFields inactive line target (item 3 of N10)", () => {
    const line = { slug: "poi-a", orderedQty: d(10), unitPrice: d(100), masterPrice: d(100), overrideReason: null, manualReason: null, manualQty: d(0), woOpenQty: null };

    test("an inactive item line is listed as items[<slug>].item, never .rm (T34)", () => {
        expect(findMissingFields(complete({ items: [{ ...line, rmActive: false }] }))).toEqual(["items[poi-a].item"]);
    });
});
