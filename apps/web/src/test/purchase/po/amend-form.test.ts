import { describe, expect, it } from "vitest";
import { amendSnapshotId, amendFieldPath, amendLineMinQty, amendQtyError } from "@/features/purchase/po/components/actions/amend-form";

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
