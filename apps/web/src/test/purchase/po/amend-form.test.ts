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

describe("amendFieldPath", () => {
    it("maps only the fields the drawer renders", () => {
        expect(amendFieldPath(["reason"])).toBe("reason");
        expect(amendFieldPath(["items", 2, "unit_price"])).toBe("items.2.unit_price");
        expect(amendFieldPath("items.0.sync_master_price")).toBe("items.0.sync_master_price");
        expect(amendFieldPath(["payment_terms", 1, "slug"])).toBeNull();
        expect(amendFieldPath(["charges", 0, "label"])).toBeNull();
        expect(amendFieldPath([])).toBeNull();
    });
});
