import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { findMissingFields, type CompletenessInput } from "../../../modules/application/purchase/po/approval/completeness.utils.js";

// The DB CHECK purchase_orders_exchange_rate_check keeps a stored rate inside (0, 1_000_000], so the
// "exchange_rate" key cannot be reached through a stored PO. This pure test proves the gate rule itself.
const d = (value: number | string) => new Prisma.Decimal(value);

const complete = (patch: Partial<CompletenessInput> = {}): CompletenessInput => ({
    supplierActive: true,
    destinationWarehouse: "OK",
    expectedDeliveryDate: new Date("2026-11-30T00:00:00.000Z"),
    exchangeRate: d(1),
    supplierPayable: d(1000),
    termAmounts: [d(1000)],
    chargeTreatments: [],
    noAdditionalCharges: true,
    vatExempt: true,
    items: [{ slug: "poi-a", rmActive: true, orderedQty: d(10), unitPrice: d(100), masterPrice: d(100), overrideReason: null, manualReason: null, woOpenQty: null }],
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

// Hotfix 2026-11-04 (user decision): delivery date, payment terms, charges, and VAT are temporarily optional at submit.
describe("findMissingFields temporarily optional keys", () => {
    test("no delivery date, no term, and no charge or VAT choice are not listed", () => {
        expect(findMissingFields(complete({ expectedDeliveryDate: null, termAmounts: [], noAdditionalCharges: false, vatExempt: false }))).toEqual([]);
    });

    test("terms that are given must still equal the supplier payable", () => {
        expect(findMissingFields(complete({ termAmounts: [d(400)] }))).toEqual(["payment_terms"]);
    });
});

// Hotfix 2026-11-04 (user decision, round 2): line reasons and a missing warehouse are temporarily optional.
describe("findMissingFields temporarily optional reasons and warehouse", () => {
    test("a WO quantity difference and a price override without reasons are not listed", () => {
        const item = { slug: "poi-a", rmActive: true, orderedQty: d(120), unitPrice: d(150), masterPrice: d(100), overrideReason: null, manualReason: null, woOpenQty: d(100) };
        expect(findMissingFields(complete({ items: [item] }))).toEqual([]);
    });

    test("a missing warehouse is not listed; a warehouse in trash still is", () => {
        expect(findMissingFields(complete({ destinationWarehouse: "MISSING" }))).toEqual([]);
        expect(findMissingFields(complete({ destinationWarehouse: "INVALID" }))).toEqual(["destination_warehouse"]);
    });
});
