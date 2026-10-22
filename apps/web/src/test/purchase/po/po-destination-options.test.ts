import { describe, expect, test } from "vitest";
import { destinationWarehouseOptions, linesAllPaired } from "@/features/purchase/po/components/form/po-destination";

// README handover-to-fg BR1, BR2: an FG warehouse is a PO destination only when every line is a paired RM.
describe("PO destination options for Kertas Tester", () => {
    const rmWarehouses = [{ slug: "gudang-rm", name: "Gudang RM" }];
    const fgWarehouses = [{ slug: "gfg-sby", name: "GFG Surabaya" }];

    test("every line paired → RM warehouses, then FG warehouses marked FG", () => {
        expect(linesAllPaired([{ rm_slug: "kt-a", paired_fg: { code: "KT-A", name: "KT A" } }])).toBe(true);
        expect(destinationWarehouseOptions(rmWarehouses, fgWarehouses, true)).toEqual([
            { value: "gudang-rm", label: "Gudang RM" },
            { value: "gfg-sby", label: "FG · GFG Surabaya" },
        ]);
    });

    test("a line without a pair, an empty line, or no lines → RM warehouses only", () => {
        expect(linesAllPaired([{ rm_slug: "kt-a", paired_fg: { code: "KT-A", name: "KT A" } }, { rm_slug: "rm-b", paired_fg: null }])).toBe(false);
        expect(linesAllPaired([{ rm_slug: "", paired_fg: null }])).toBe(false);
        expect(linesAllPaired([])).toBe(false);
        expect(destinationWarehouseOptions(rmWarehouses, fgWarehouses, false)).toEqual([
            { value: "gudang-rm", label: "Gudang RM" },
        ]);
    });

    test("a warehouse that is RM and FG is listed once, as RM", () => {
        expect(destinationWarehouseOptions(rmWarehouses, [...fgWarehouses, { slug: "gudang-rm", name: "Gudang RM" }], true).map((o) => o.value))
            .toEqual(["gudang-rm", "gfg-sby"]);
    });
});
