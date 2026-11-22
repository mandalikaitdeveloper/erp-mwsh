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
});
