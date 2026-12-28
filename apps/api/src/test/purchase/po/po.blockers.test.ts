import { describe, expect, test } from "bun:test";
import { deriveBlockers } from "../../../modules/application/purchase/po/approval/blockers.utils.js";

// PU1 T11 (N6, BR10, BR11): blockers come from the gate keys and the status. api.md → Blockers holds the table.
describe("deriveBlockers (BR10)", () => {
    test("every PO key maps to its cause, owner, and action, in the fixed order of the table", () => {
        const blockers = deriveBlockers("DRAFT", ["payment_terms", "expected_delivery_date", "exchange_rate", "items", "supplier"]);

        expect(blockers).toEqual([
            { cause: "SUPPLIER_INACTIVE", owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs: [] },
            { cause: "LINES_INCOMPLETE", owners: ["PURCHASE_STAFF"], action: "COMPLETE_LINES", item_slugs: [] },
            { cause: "EXCHANGE_RATE_INVALID", owners: ["PURCHASE_STAFF"], action: "UPDATE_RATE", item_slugs: [] },
            { cause: "ETA_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_ETA", item_slugs: [] },
            { cause: "PAYMENT_TERMS_INVALID", owners: ["PURCHASE_STAFF"], action: "SET_PAYMENT_TERMS", item_slugs: [] },
        ]);
    });

    test("a line cause holds the slugs of its lines, in the order of the keys", () => {
        const blockers = deriveBlockers("DRAFT", ["items[poi-b].item", "items[poi-a].manual_reason", "items[poi-a].item"]);

        expect(blockers).toEqual([
            { cause: "ITEM_INACTIVE", owners: ["PURCHASE_STAFF"], action: "REPLACE_ITEM", item_slugs: ["poi-b", "poi-a"] },
            { cause: "WO_QTY_NOTE_MISSING", owners: ["PURCHASE_STAFF"], action: "FILL_WO_QTY_NOTE", item_slugs: ["poi-a"] },
        ]);
    });

    test("charges, vat, and override_reason are never a cause", () => {
        expect(deriveBlockers("DRAFT", ["charges", "vat", "items[poi-a].override_reason"])).toEqual([]);
    });

    test("a complete draft has no blocker", () => {
        expect(deriveBlockers("DRAFT", [])).toEqual([]);
    });
});

describe("deriveBlockers by status (BR11)", () => {
    test("PENDING_APPROVAL gives only IN_APPROVAL, whatever the keys are", () => {
        expect(deriveBlockers("PENDING_APPROVAL", ["items", "payment_terms"])).toEqual([
            { cause: "IN_APPROVAL", owners: ["PO_APPROVER"], action: "VIEW_APPROVAL", item_slugs: [] },
        ]);
    });

    test.each(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const)("%s gives no blocker", (status) => {
        expect(deriveBlockers(status, ["items"])).toEqual([]);
    });
});
