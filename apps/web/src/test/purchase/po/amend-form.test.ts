import { describe, expect, it } from "vitest";
import { amendLineSplitError, amendStateFromDetail, amendSnapshotId, amendFieldPath, amendLineMinQty, amendQtyError, chargesFromState, poNumberChange, previewAmendCharges, snapshotFromState, type AmendState } from "@/features/purchase/po/components/actions/amend-form";
import { isPoNumberTakenError } from "@/features/purchase/po/po-amend-payload";
import { buildLedgerPurchaseOrder, buildPurchaseOrder, ITEM_SHR10, UNIT_PCS, UNIT_ROLL } from "./fixtures";

describe("number format preview (AC40)", () => {
    it("shows the automatic preview when a fragrance value is retired", () => {
        const state = { poDate: "2026-09-22", storedPoDate: "2026-09-20", poNumber: "FOM20092026-026", numberMode: "KEEP" as const, sequence: "", numberSeries: { prefix: "FOM", format: "FRAGRANCE" as const }, retiredPoNumbers: ["FOM22092026-026"] };
        expect(poNumberChange(state)).toEqual({ from: "FOM20092026-026", to: "FOM22092026-… (nomor baru otomatis saat disimpan)", automatic: true });
    });
    it("shows the same fragrance sequence when the candidate is not retired", () => {
        const state = { poDate: "2026-09-22", storedPoDate: "2026-09-20", poNumber: "FOM20092026-026", numberMode: "KEEP" as const, sequence: "", numberSeries: { prefix: "FOM", format: "FRAGRANCE" as const }, retiredPoNumbers: [] };
        expect(poNumberChange(state)?.to).toBe("FOM22092026-026 (urutan tetap bila belum dipakai PO lain)");
    });
    it("shows automatic numbering when the fragrance year changes", () => {
        const state = { poDate: "2027-01-01", storedPoDate: "2026-09-20", poNumber: "FOM20092026-026", numberMode: "KEEP" as const, sequence: "", numberSeries: { prefix: "FOM", format: "FRAGRANCE" as const }, retiredPoNumbers: [] };
        expect(poNumberChange(state)?.to).toBe("FOM01012027-… (nomor baru otomatis saat disimpan)");
    });
    it("maps number request validation paths to the sequence field", () => {
        expect(amendFieldPath(["po_number_change"])).toBe("po_number_change");
        expect(amendFieldPath(["po_number_change", "sequence"])).toBe("po_number_change.sequence");
    });
});

describe("amendStateFromDetail item lines (BR18, BR24, AC27)", () => {
    const po = buildPurchaseOrder({ itemLines: [{ slug: "poi-1", qty: 3, price: 100000 }, { slug: "poi-2", qty: 1, price: 5, unitLocked: true }] });

    it("names a line by SKU and item name and keeps its unit, its item unit, and its lock", () => {
        const [open, locked] = amendStateFromDetail(po).lines;
        expect(open).toMatchObject({ label: "SHR-10 Sachet Shrink 10", itemId: ITEM_SHR10, sku: "SHR-10", unitId: UNIT_ROLL, initialUnitId: UNIT_ROLL, unitName: "ROLL", itemUnitId: UNIT_PCS, unitLocked: false });
        expect(locked).toMatchObject({ unitLocked: true });
        expect(open).not.toHaveProperty("uom");
    });

    it("sends the unit of each line in the snapshot", () => {
        expect(snapshotFromState(amendStateFromDetail(po), null).items.map((item) => item.unitId)).toEqual([UNIT_ROLL, UNIT_ROLL]);
    });

    it("maps a unit error path onto the unit field of the drawer", () => {
        expect(amendFieldPath("items.0.unit_id")).toBe("items.0.unit_id");
    });
});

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

describe("manual PO number snapshot", () => {
    const base: AmendState = { currency: "IDR", exchangeRate: "1", expectedDeliveryDate: "", poDate: "2026-10-15", storedPoDate: "2026-11-03", poNumber: "POL20261103007", numberSeries: { prefix: "POL", format: "GENERAL" }, retiredPoNumbers: [], numberMode: "MANUAL", sequence: "050", charges: [], lines: [], terms: [], flags: { noAdditionalCharges: false, vatExempt: false }, splitCharges: {}, termsB: { mode: "COPY_PATTERN", rows: [] } };
    it("carries the mode and sequence, never a built wire number", () => {
        expect(base.poNumber).toBe("POL20261103007");
        expect(snapshotFromState(base, null)).toMatchObject({ poDate: "2026-10-15", numberMode: "MANUAL", sequence: "050" });
        expect(snapshotFromState(base, null)).not.toHaveProperty("poNumber");
    });
});

describe("amendFieldPath for the PO date and number", () => {
    it("maps the expected delivery date to the field of the sheet", () => {
        expect(amendFieldPath(["expected_delivery_date"])).toBe("expected_delivery_date");
    });
    it("maps po_date and number choice to the fields of the sheet", () => {
        expect(amendFieldPath(["po_date"])).toBe("po_date");
        expect(amendFieldPath(["po_number_change", "sequence"])).toBe("po_number_change.sequence");
    });
});

// PO number edit (BR8, BR10, BR11): the number change of the sheet and the 409 that means a taken number.
describe("poNumberChange", () => {
    const stored = { poNumber: "POL20261103007", poDate: "2026-11-03", storedPoDate: "2026-11-03", numberSeries: { prefix: "POL", format: "GENERAL" as const }, retiredPoNumbers: [], numberMode: "KEEP" as const, sequence: "" };
    it("keeps a number when the date is unchanged", () => { expect(poNumberChange(stored)).toBeNull(); });
    it("previews an automatic number on a changed day", () => { expect(poNumberChange({ ...stored, poDate: "2026-10-31" })?.to).toBe("POL20261031… (nomor baru otomatis saat disimpan)"); });
    it("previews the manual sequence", () => { expect(poNumberChange({ ...stored, numberMode: "MANUAL", sequence: "050" })?.to).toBe("POL20261103050"); });
    it.each(["", "1", "12"])("shows typed partial digits %j", (sequence) => { expect(poNumberChange({ ...stored, numberMode: "MANUAL", sequence })?.to).toBe(`POL20261103${sequence}`); });
    it("keeps a manual sequence that equals the current number", () => { expect(poNumberChange({ ...stored, numberMode: "MANUAL", sequence: "007" })).toBeNull(); });
});

describe("isPoNumberTakenError", () => {
    it("classifies a conflict by code before its message", () => {
        expect(isPoNumberTakenError({ message: "Konflik", body: { code: "PURCHASE_ORDER_NUMBER_TAKEN" } })).toBe(true);
        expect(isPoNumberTakenError({ message: "Nomor PO sudah dipakai", body: { code: "STALE_PURCHASE_ORDER_VERSION" } })).toBe(false);
    });
    it("reads the taken message of a 409", () => {
        expect(isPoNumberTakenError({ message: "Nomor PO sudah dipakai" })).toBe(true);
    });
    it("reads the manual sequence detail path of a 409", () => {
        expect(isPoNumberTakenError({ message: "Konflik", body: { details: [{ path: ["po_number_change", "sequence"], message: "x" }] } })).toBe(true);
        expect(isPoNumberTakenError({ message: "Konflik", body: { details: [{ path: ["po_number"], message: "x" }] } })).toBe(false);
        expect(isPoNumberTakenError({ message: "Konflik", body: { details: [{ path: ["po_number_change"], message: "x" }] } })).toBe(false);
        expect(isPoNumberTakenError({ message: "Konflik", body: { details: [{ path: ["po_number_change", "sequence", "extra"], message: "x" }] } })).toBe(false);
    });
    it("does not take a stale-version 409 for a taken number", () => {
        expect(isPoNumberTakenError({ message: "Versi PO sudah berubah", body: { details: [{ path: ["reason"], message: "x" }] } })).toBe(false);
        expect(isPoNumberTakenError({ message: "Versi PO sudah berubah" })).toBe(false);
    });
});

describe("amendStateFromDetail term locks (AC15, BR13)", () => {
    const terms = (paid: number[]) => buildLedgerPurchaseOrder({
        terms: paid.map((amountPaid) => ({ amount: 1000, paid_amount: amountPaid })),
        payments: paid.some((amountPaid) => amountPaid > 0) ? [{ amount: paid.reduce((sum, amountPaid) => sum + amountPaid, 0), paid_on: "2027-03-01" }] : [],
    });

    it("locks a closed term and a term that holds an allocated payment, not an untouched one", () => {
        const state = amendStateFromDetail(terms([1000, 400, 0]));
        expect(state.terms.map((term) => term.locked)).toEqual([true, true, false]);
        expect(state.terms.map((term) => term.partlyPaid ?? false)).toEqual([false, true, false]);
    });

    it("keeps the old rule for a PO whose ledger fields are not loaded: PAID locks", () => {
        const po = buildLedgerPurchaseOrder({ terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 1000 }] });
        const legacy = { ...po, payment_terms: po.payment_terms?.map(({ paid_amount: _paid, planned_amount: _planned, ...term }) => term) };
        expect(amendStateFromDetail(legacy as typeof po).terms.map((term) => term.locked)).toEqual([true, false]);
    });
});

// PU3 (BR24, BR28, U8, U20): the split fields of the amend state.
describe("amendStateFromDetail split fields", () => {
    const po = buildPurchaseOrder({
        status: "ORDERED", itemLines: [{ slug: "poi-1", qty: 10_000, price: 1000 }],
        charges: [
            { label: "Ongkos kirim", charge_type: "FIXED", percent_value: null, amount: 500_000 },
            { label: "Admin", charge_type: "PERCENT", percent_value: 2, amount: 200_000 },
        ],
    });
    const withSplittable = { ...po, items: po.items?.map((item) => ({ ...item, splittable_qty: "5000" })) };

    it("starts a line with no quantity for PO B and keeps the movable quantity of the detail", () => {
        expect(amendStateFromDetail(withSplittable).lines[0]).toMatchObject({ splitQty: "", splittableQty: 5000 });
    });
    it("holds null when the detail has no movable quantity", () => {
        expect(amendStateFromDetail(po).lines[0]).toMatchObject({ splitQty: "", splittableQty: null });
    });
    it("keeps the charge slug and defaults each FIXED charge to stay on PO A", () => {
        const state = amendStateFromDetail(withSplittable);
        expect(state.charges.map((charge) => charge.slug)).toEqual(["poc-0", "poc-1"]);
        expect(state.splitCharges).toEqual({ "poc-0": "KEEP_ON_A" });
    });
    it("defaults the terms of PO B to the pattern of PO A", () => {
        expect(amendStateFromDetail(withSplittable).termsB).toEqual({ mode: "COPY_PATTERN", rows: [] });
    });
    it("does not send the slug of a charge in the request body", () => {
        expect(chargesFromState(amendStateFromDetail(withSplittable).charges).every((charge) => !("slug" in charge))).toBe(true);
    });
});

describe("amendFieldPath split paths", () => {
    it("maps a refused quantity of PO B to its line", () => {
        expect(amendFieldPath("split_lines.0.quantity")).toBe("split_lines.0.quantity");
        expect(amendFieldPath(["terms_b", "payment_terms", 0, "amount"])).toBe("terms_b.payment_terms.0.amount");
    });
});

describe("amendLineSplitError (AC33)", () => {
    it("accepts an empty value, zero, and a quantity up to the movable quantity", () => {
        expect(amendLineSplitError("", 5000)).toBeNull();
        expect(amendLineSplitError("0", 5000)).toBeNull();
        expect(amendLineSplitError("5000", 5000)).toBeNull();
    });
    it("names the movable quantity when the value is larger", () => {
        expect(amendLineSplitError("6000", 5000)).toBe("Maksimal 5.000 dapat dipindah");
    });
    it("refuses a value that is not a number or has three decimals", () => {
        expect(amendLineSplitError("abc", 5000)).toBe("Qty tidak valid");
        expect(amendLineSplitError("1,234", 5000)).toBe("Maksimal 2 angka desimal");
    });
    it("checks no maximum when the movable quantity is unknown", () => {
        expect(amendLineSplitError("9999", null)).toBeNull();
    });
});
