import { describe, expect, it } from "vitest";
import { amendSnapshotId, amendFieldPath } from "@/features/purchase/po/components/actions/amend-form";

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
