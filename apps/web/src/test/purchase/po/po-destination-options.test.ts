import { describe, expect, test } from "vitest";
import { destinationWarehouseOptions, linesAllFgRole } from "@/features/purchase/po/components/form/po-destination";

// IM15, handover-to-fg BR1, BR2: an FG warehouse is a PO destination only when every line item has the FG role (a dual-role item).
describe("PO destination options for a dual-role item", () => {
    const rmWarehouses = [{ slug: "gudang-rm", name: "Gudang RM" }];
    const fgWarehouses = [{ slug: "gfg-sby", name: "GFG Surabaya" }];

    test("every line has the FG role → RM warehouses, then FG warehouses marked FG", () => {
        expect(linesAllFgRole([{ rm_slug: "kt-a", fg_role: true }])).toBe(true);
        expect(destinationWarehouseOptions(rmWarehouses, fgWarehouses, true)).toEqual([
            { value: "gudang-rm", label: "Gudang RM" },
            { value: "gfg-sby", label: "FG · GFG Surabaya" },
        ]);
    });

    test("an RM-only line, an empty line, or no lines → RM warehouses only", () => {
        expect(linesAllFgRole([{ rm_slug: "kt-a", fg_role: true }, { rm_slug: "rm-b", fg_role: false }])).toBe(false);
        expect(linesAllFgRole([{ rm_slug: "rm-b", fg_role: false }])).toBe(false);
        expect(linesAllFgRole([{ rm_slug: "rm-b" }])).toBe(false);
        expect(linesAllFgRole([{ rm_slug: "", fg_role: false }])).toBe(false);
        expect(linesAllFgRole([])).toBe(false);
        expect(destinationWarehouseOptions(rmWarehouses, fgWarehouses, false)).toEqual([
            { value: "gudang-rm", label: "Gudang RM" },
        ]);
    });

    test("a warehouse that is RM and FG is listed once, as RM", () => {
        expect(destinationWarehouseOptions(rmWarehouses, [...fgWarehouses, { slug: "gudang-rm", name: "Gudang RM" }], true).map((o) => o.value))
            .toEqual(["gudang-rm", "gfg-sby"]);
    });
});
