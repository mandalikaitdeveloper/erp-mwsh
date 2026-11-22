import { describe, test, expect } from "bun:test";
import { supplyActivityLines, type SupplyChange } from "../../modules/application/warehouse/warehouse.shared.js";

// Security F4 (S14, S02): the activity logger cuts a description at 255 characters, so a big relation save is written as several rows.
const slugs = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}-${String(i).padStart(2, "0")}-${"x".repeat(50)}`);
const tokensOf = (lines: string[]) => lines.flatMap((line) => line.split(/[\s;]+/).filter((t) => /^[+-]/.test(t)));

describe("supplyActivityLines", () => {
    test("a small save writes one row, removals before additions", () => {
        const lines = supplyActivityLines("b", "Gudang B", { from: { added: ["a"], removed: ["c"] }, to: { added: [], removed: [] } });

        expect(lines).toEqual(["Warehouse #b: Gudang B; dipasok dari -c +a; memasok tanpa perubahan"]);
    });

    test("a save with no relation field writes the plain line", () => {
        expect(supplyActivityLines("b", "Gudang B", {})).toEqual(["Warehouse #b: Gudang B"]);
    });

    test("50 long slugs added and 50 removed on both sides are all recorded, each row within 255 characters", () => {
        const change: SupplyChange = {
            from: { added: slugs("fa", 50), removed: slugs("fr", 50) },
            to: { added: slugs("ta", 50), removed: slugs("tr", 50) },
        };

        const lines = supplyActivityLines("gudang-b", "G".repeat(100), change);

        expect(lines.length).toBeGreaterThan(1);
        for (const line of lines) expect(line.length).toBeLessThanOrEqual(255);
        expect(lines[0]).toStartWith("Warehouse #gudang-b: ");
        expect(lines[1]).toMatch(/^Warehouse #gudang-b: relasi pasokan \(lanjutan 2\/\d+\)/);
        const recorded = tokensOf(lines);
        const expected = [...change.from!.removed.map((s) => `-${s}`), ...change.from!.added.map((s) => `+${s}`),
            ...change.to!.removed.map((s) => `-${s}`), ...change.to!.added.map((s) => `+${s}`)];
        expect(recorded.slice().sort()).toEqual(expected.slice().sort());
        const total = lines.length;
        lines.slice(1).forEach((line, i) => expect(line).toContain(`(lanjutan ${i + 2}/${total})`));
    });

    // SB1-F2: boundaries of the packing. The row limit is 175 (255 minus the margin of the act-as prefix).
    const LIMIT = 175;
    const bare = /; (memasok|dipasok dari)$/;
    const fit = (len: number, count: number) => Array.from({ length: count }, (_, i) => `${String(i).padStart(2, "0")}${"y".repeat(len - 2)}`);

    test("no row ends with a bare side label, and every row stays within the limit, over many token sizes", () => {
        for (let len = 4; len <= 112; len += 3) {
            for (const [fromCount, toCount] of [[1, 1], [3, 1], [5, 0], [0, 5], [7, 7], [2, 9]] as const) {
                const change: SupplyChange = { from: { added: fit(len, fromCount), removed: [] }, to: { added: [], removed: fit(len, toCount) } };

                const lines = supplyActivityLines("g", "Gudang", change);

                for (const line of lines) {
                    expect([len, fromCount, toCount, line.length <= LIMIT]).toEqual([len, fromCount, toCount, true]);
                    expect(line).not.toMatch(bare);
                }
                expect(tokensOf(lines).length).toBe(fromCount + toCount);
            }
        }
    });

    test("an empty first side keeps dipasok dari tanpa perubahan when the second side overflows", () => {
        const change: SupplyChange = { from: { added: [], removed: [] }, to: { added: fit(60, 6), removed: [] } };

        const lines = supplyActivityLines("g", "Gudang", change);

        expect(lines.join("\n")).toContain("dipasok dari tanpa perubahan");
        expect(lines.join("\n")).toContain("memasok");
        for (const line of lines) expect(line.length).toBeLessThanOrEqual(LIMIT);
    });

    test("a first side that fills the row and an empty second side keep memasok tanpa perubahan within the limit", () => {
        const change: SupplyChange = { from: { added: fit(40, 3), removed: [] }, to: { added: [], removed: [] } };

        const lines = supplyActivityLines("g", "Gudang", change);

        expect(lines.join("\n")).toContain("memasok tanpa perubahan");
        for (const line of lines) expect(line.length).toBeLessThanOrEqual(LIMIT);
    });

    // SB2-F2: the counter replaces only the placeholder of a continuation row, never text of the Warehouse name.
    test("a Warehouse named with the placeholder text keeps its name in the first row", () => {
        const change: SupplyChange = { from: { added: fit(60, 6), removed: [] } };

        const lines = supplyActivityLines("g", "Gudang XX/XX", change);

        expect(lines.length).toBeGreaterThan(1);
        expect(lines[0]).toStartWith("Warehouse #g: Gudang XX/XX");
        expect(lines[1]).toMatch(/\(lanjutan 2\/\d+\)/);
    });
});
