import { describe, expect, it } from "vitest";
import { amendSnapshotId, amendFieldPath, amendLineMinQty, amendQtyError, buildManualPoNumber, chargesFromState, poNumberChange, poNumberPrefix, previewAmendCharges, snapshotFromState, type AmendState } from "@/features/purchase/po/components/actions/amend-form";
import { isPoNumberTakenError } from "@/features/purchase/po/po-amend-payload";

describe("previewAmendCharges (po-discount BR8, BR9)", () => {
    const masters = new Map([["diskon", { treatment: "DISCOUNT" as const, billed_by: "SUPPLIER" as const }], ["freight", { treatment: "LANDED_COST" as const, billed_by: "THIRD_PARTY" as const }]]);
    const stored: AmendState["charges"] = [
        { label: "Diskon", charge_type: "FIXED", value: "100000", category_slug: "diskon", billed_by: "THIRD_PARTY", treatment: "LANDED_COST" },
        { label: "Freight", charge_type: "FIXED", value: "5000", category_slug: "freight", billed_by: "THIRD_PARTY", treatment: "LANDED_COST" },
    ];
    const state = (charges: AmendState["charges"], currency: AmendState["currency"] = "IDR") => ({ currency, charges }) as AmendState;

    it("AC11: keeps the stored snapshots when the amend sends no charges", () => {
        const rows = previewAmendCharges(state(stored), state(stored), masters);
        expect(rows.map((row) => row.treatment)).toEqual(["LANDED_COST", "LANDED_COST"]);
        expect(rows).toEqual(chargesFromState(stored));
    });
    it("AC12: gives each row the master pair when the charges changed", () => {
        const edited = [stored[0]!, { ...stored[1]!, value: "6000" }];
        const rows = previewAmendCharges(state(stored), state(edited), masters);
        expect(rows.map((row) => [row.treatment, row.billed_by])).toEqual([["DISCOUNT", "SUPPLIER"], ["LANDED_COST", "THIRD_PARTY"]]);
    });
    it("treats a currency change as a charge write", () => {
        const rows = previewAmendCharges(state(stored), state(stored, "USD"), masters);
        expect(rows[0]?.treatment).toBe("DISCOUNT");
    });
    it("never reads a label to decide the sign", () => {
        const rows = previewAmendCharges(state(stored), state([{ ...stored[1]!, label: "Diskon", value: "5001" }]), masters);
        expect(rows[0]?.treatment).toBe("LANDED_COST");
    });
});

describe("amendSnapshotId", () => {
    it("keeps the PO snapshot while the currency is unchanged", () => {
        expect(amendSnapshotId({ currencyChanged: false, targetCurrency: "USD", ratesId: "r-new", poSnapshotId: "r-old" })).toBe("r-old");
    });
    it("uses the latest master snapshot for a foreign target currency", () => {
        expect(amendSnapshotId({ currencyChanged: true, targetCurrency: "USD", ratesId: "r-new", poSnapshotId: null })).toBe("r-new");
    });
    it("sends null when the target currency is IDR", () => {
        expect(amendSnapshotId({ currencyChanged: true, targetCurrency: "IDR", ratesId: "r-new", poSnapshotId: "r-old" })).toBeNull();
    });
});

describe("amendFieldPath with payload items", () => {
    it("translates the payload item index back to the drawer line index", () => {
        const items = { payload: ["poi-b"], lines: ["poi-a", "poi-b", "poi-c"] };
        expect(amendFieldPath(["items", 0, "sync_master_price"], items)).toBe("items.1.sync_master_price");
        expect(amendFieldPath(["items", 3, "unit_price"], items)).toBeNull();
    });
});

describe("amendFieldPath", () => {
    it("maps only the fields the drawer renders", () => {
        expect(amendFieldPath(["reason"])).toBe("reason");
        expect(amendFieldPath(["items", 2, "unit_price"])).toBe("items.2.unit_price");
        expect(amendFieldPath("items.0.sync_master_price")).toBe("items.0.sync_master_price");
        expect(amendFieldPath(["payment_terms", 1, "slug"])).toBeNull();
        expect(amendFieldPath(["charges", 0, "label"])).toBe("charges.0.label");
        // The rate field renders its own error (Codex r1 B-F7).
        expect(amendFieldPath(["exchange_rate"])).toBe("exchangeRate");
        expect(amendFieldPath(["charges", 1, "category_slug"])).toBe("charges.1.category_slug");
        expect(amendFieldPath(["charges", 1, "charge_type"])).toBeNull();
        expect(amendFieldPath([])).toBeNull();
    });
});

// Hotfix 2026-11-04: the lowest quantity of an open PO line matches the server floor.
describe("amendLineMinQty and amendQtyError", () => {
    const qc = { active_incoming_qty: 2, received_qc_qty: 0, count_adjustment_qty: 0, in_qc_qty: 0, supplier_received_qty: 4, legacy_settled_missing_qty: 1, supplier_open_qty: 0 };
    it("adds cancelled, received, legacy missing, and Incoming quantity", () => {
        expect(amendLineMinQty({ cancelled_qty: 3, qc })).toBe(10);
        expect(amendLineMinQty({ cancelled_qty: 0, qc: undefined })).toBe(0);
    });
    it("reports an empty, non-numeric, zero, or too-low quantity", () => {
        expect(amendQtyError("", 0)).toBe("Qty wajib diisi");
        expect(amendQtyError("abc", 0)).toBe("Qty wajib diisi");
        expect(amendQtyError("0", 0)).toBe("Qty harus lebih dari 0");
        expect(amendQtyError("9", 10)).toBe("Qty minimal 10");
        expect(amendQtyError("10", 10)).toBeNull();
    });
});

// PO number edit (BR10, D5): the manual number is the prefix of the picked PO date month plus the typed digits.
describe("manual PO number (BR10, D5)", () => {
    const base = {
        currency: "IDR", exchangeRate: "1", expectedDeliveryDate: "", poDate: "2026-10-15", poNumber: "PO-202611-0007",
        charges: [], lines: [], terms: [], flags: { noAdditionalCharges: false, vatExempt: false },
    };
    it("shows the prefix of the picked PO date month", () => {
        expect(poNumberPrefix("2026-10-15")).toBe("PO-202610-");
    });
    it("joins the prefix and the six typed digits into a 6-digit sequence (BR6)", () => {
        expect(buildManualPoNumber("2026-10-15", "000050")).toBe("PO-202610-000050");
        expect(buildManualPoNumber("2026-10-15", "999999")).toBe("PO-202610-999999");
    });
    it("sends the manual number in the snapshot only when the toggle is on", () => {
        expect(snapshotFromState({ ...base, manualDigits: "000050" } as AmendState, null).manualPoNumber).toBe("PO-202610-000050");
        expect(snapshotFromState({ ...base, manualDigits: null } as AmendState, null).manualPoNumber).toBeNull();
    });
    it("carries the picked PO date and the stored number into the snapshot", () => {
        const snapshot = snapshotFromState({ ...base, manualDigits: null } as AmendState, null);
        expect(snapshot.poDate).toBe("2026-10-15");
        expect(snapshot.poNumber).toBe("PO-202611-0007");
    });
});

describe("amendFieldPath for the PO date and number", () => {
    it("maps po_date and po_number to the fields of the sheet", () => {
        expect(amendFieldPath(["po_date"])).toBe("po_date");
        expect(amendFieldPath(["po_number"])).toBe("po_number");
    });
});

// PO number edit (BR8, BR10, BR11): the number change of the sheet and the 409 that means a taken number.
describe("poNumberChange", () => {
    const stored = { poNumber: "PO-202611-0007" };
    it("is null while the PO date stays in its month and the toggle is off", () => {
        expect(poNumberChange({ ...stored, poDate: "2026-11-20", manualDigits: null })).toBeNull();
    });
    it("is the automatic number of the new month when the PO date moves to another month", () => {
        expect(poNumberChange({ ...stored, poDate: "2026-10-31", manualDigits: null })).toEqual({
            from: "PO-202611-0007", to: "PO-202610-…", automatic: true,
        });
    });
    it("is the manual number when the toggle is on and the number differs", () => {
        expect(poNumberChange({ ...stored, poDate: "2026-10-31", manualDigits: "000050" })).toEqual({
            from: "PO-202611-0007", to: "PO-202610-000050", automatic: false,
        });
    });
    // Q3 (live QA): the summary waits for six digits; a partial number is never shown as the new number.
    it.each(["", "1234", "12345"])("is the prefix of the picked month with an ellipsis while the manual number has %j digits", (digits) => {
        expect(poNumberChange({ ...stored, poDate: "2026-10-31", manualDigits: digits })).toEqual({
            from: "PO-202611-0007", to: "PO-202610-…", automatic: false,
        });
    });
    it("is null when the manual 6-digit number equals the stored number", () => {
        expect(poNumberChange({ poNumber: "PO-202611-000007", poDate: "2026-11-03", manualDigits: "000007" })).toBeNull();
    });
});

describe("isPoNumberTakenError", () => {
    it("reads the taken message of a 409", () => {
        expect(isPoNumberTakenError({ message: "Nomor PO sudah dipakai" })).toBe(true);
    });
    it("reads a po_number detail path of a 409", () => {
        expect(isPoNumberTakenError({ message: "Konflik", body: { details: [{ path: ["po_number"], message: "x" }] } })).toBe(true);
    });
    it("does not take a stale-version 409 for a taken number", () => {
        expect(isPoNumberTakenError({ message: "Versi PO sudah berubah", body: { details: [{ path: ["reason"], message: "x" }] } })).toBe(false);
        expect(isPoNumberTakenError({ message: "Versi PO sudah berubah" })).toBe(false);
    });
});
