import { describe, expect, it } from "vitest";
import {
    mergeSupplierOptions,
    type SupplierOption,
} from "@/features/inventory/rm/components/supplier-picker";

const option = (
    slug: string,
    name: string,
    currency: SupplierOption["currency"] = "IDR",
    country: string | null = "ID",
): SupplierOption => ({ slug, name, currency, country });

describe("mergeSupplierOptions", () => {
    it("keeps master order and appends fallbacks not present in the master", () => {
        const merged = mergeSupplierOptions(
            [option("a", "Alpha"), option("b", "Beta")],
            [option("c", "Gamma"), option("a", "Alpha-duplicate")],
        );
        expect(merged.map((supplier) => supplier.slug)).toEqual(["a", "b", "c"]);
        // Master entry wins over a same-slug fallback.
        expect(merged.find((supplier) => supplier.slug === "a")?.name).toBe("Alpha");
    });

    it("returns the master list unchanged when there are no fallbacks", () => {
        const master = [option("a", "Alpha")];
        expect(mergeSupplierOptions(master)).toEqual(master);
    });

    it("surfaces a linked supplier that is off-page or trashed", () => {
        const merged = mergeSupplierOptions([], [option("legacy", "Legacy Supplier", "USD")]);
        expect(merged).toEqual([{ slug: "legacy", name: "Legacy Supplier", currency: "USD", country: "ID" }]);
    });
});
