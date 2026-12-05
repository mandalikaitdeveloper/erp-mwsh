// T10 case T10.5 (docs/plans/2026-12-04-qc-sampling-standard.md): the built-in template of the sampling
// standard (BR15). Expected values are literals of BR15, AC1, and README → Approach, never read from the
// template. The ISO check derives each cell again from a second, independent encoding of ISO 2859-1:1999.
import { describe, expect, test } from "bun:test";
import { QCInspectionLevel } from "@erp/shared/enums";
import { RequestQCSamplingStandardSaveSchema } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { SAMPLING_TEMPLATE } from "../../../modules/application/qc/internal/sampling-template.shared.js";

const allCells = () => SAMPLING_TEMPLATE.ranges.flatMap((range) => range.cells.map((cell) => ({ ...cell, lot_min: range.lot_min })));

describe("T10.5 template (BR15)", () => {
    test("T10.5 the template has 15 ranges and 105 cells", () => {
        expect(SAMPLING_TEMPLATE.ranges).toHaveLength(15);
        expect(allCells()).toHaveLength(105);
    });

    test("T10.5 the cell 3.201–10.000 × III is n 315, Ac 21", () => {
        const range = SAMPLING_TEMPLATE.ranges.find((candidate) => candidate.lot_min === 3201);

        expect(range?.lot_max).toBe(10000);
        expect(range?.cells.find((cell) => cell.level === "III")).toEqual({ level: "III", sample_size: 315, ac: 21 });
    });

    test("T10.5 every cell has Ac below n unit", () => {
        const offenders = allCells().filter((cell) => !(cell.ac < cell.sample_size));

        expect(allCells().length).toBeGreaterThan(0);
        expect(offenders).toEqual([]);
    });

    test("T10.5 BR5 publish rule: the ranges are contiguous from lot 2 and do not overlap", () => {
        const ranges = SAMPLING_TEMPLATE.ranges;
        const breaks = ranges.slice(1).filter((range, index) => range.lot_min !== (ranges[index]?.lot_max ?? Number.NaN) + 1);

        expect(ranges[0]?.lot_min).toBe(2);
        expect(breaks).toEqual([]);
    });

    test("T10.5 BR5 publish rule: only the last range has no upper bound", () => {
        const open = SAMPLING_TEMPLATE.ranges.map((range) => range.lot_max === null);

        expect(open).toEqual([...Array.from({ length: 14 }, () => false), true]);
    });

    test("T10.5 BR5 publish rule: every level has one cell in every range", () => {
        const levelsPerRange = SAMPLING_TEMPLATE.ranges.map((range) => range.cells.map((cell) => cell.level));

        expect(levelsPerRange).toHaveLength(15);
        for (const levels of levelsPerRange) expect(levels).toEqual([...QCInspectionLevel]);
    });

    test("T10.5 BR5 publish rule: every cell has a whole n unit of at least 1 and a whole Ac of at least 0", () => {
        const offenders = allCells().filter((cell) => !Number.isInteger(cell.sample_size) || cell.sample_size < 1 || !Number.isInteger(cell.ac) || cell.ac < 0);

        expect(allCells().length).toBeGreaterThan(0);
        expect(offenders).toEqual([]);
    });

    test("T10.5 the template passes the draft save schema with an effective date", () => {
        const result = RequestQCSamplingStandardSaveSchema.safeParse({
            ...SAMPLING_TEMPLATE,
            ranges: SAMPLING_TEMPLATE.ranges.map((range) => ({ ...range, cells: range.cells.map((cell) => ({ ...cell })) })),
            effective_from: "2026-12-05",
            expected_version: 1,
            idempotency_key: "8f8c6a52-6d2e-4b7a-9b1d-2f5c3e4a1b00",
        });

        expect(result.error?.issues ?? []).toEqual([]);
    });

    test.each([
        ["AQL 4,0", "aql", 4],
        ["the basis text", "basis", "ISO 2859-1:1999 Tabel I dan II-A (AQL 4,0 %, normal, sampling tunggal)"],
        ["Level II", "default_level", "II"],
        ["full-inspection limit 0", "full_inspection_limit", 0],
        ["an empty document code", "document_code", ""],
        ["an empty revision", "revision", ""],
        ["empty notes", "notes", ""],
    ] as const)("T10.5 default: %s", (_name, field, value) => {
        expect(SAMPLING_TEMPLATE[field]).toBe(value);
    });

    test("T10.5 the template holds no effective date: the service passes today (A09)", () => {
        expect(Object.keys(SAMPLING_TEMPLATE).sort()).toEqual([
            "aql",
            "basis",
            "default_level",
            "document_code",
            "full_inspection_limit",
            "notes",
            "ranges",
            "revision",
        ]);
    });

    test("T10.5 the template is frozen, so no caller can change it for the next one", () => {
        expect(Object.isFrozen(SAMPLING_TEMPLATE)).toBe(true);
        expect(Object.isFrozen(SAMPLING_TEMPLATE.ranges)).toBe(true);
        expect(SAMPLING_TEMPLATE.ranges.length).toBeGreaterThan(0);
        for (const range of SAMPLING_TEMPLATE.ranges) {
            expect(Object.isFrozen(range)).toBe(true);
            expect(Object.isFrozen(range.cells)).toBe(true);
            for (const cell of range.cells) expect(Object.isFrozen(cell)).toBe(true);
        }
    });
});

// ISO 2859-1:1999. Table I: one code letter per lot range, in the level order S1, S2, S3, S4, I, II, III.
const ISO_LOT_RANGES: ReadonlyArray<readonly [number, number | null, string]> = [
    [2, 8, "AAAAAAB"],
    [9, 15, "AAAAABC"],
    [16, 25, "AABBBCD"],
    [26, 50, "ABBCCDE"],
    [51, 90, "BBCCCEF"],
    [91, 150, "BBCDDFG"],
    [151, 280, "BCDEEGH"],
    [281, 500, "BCDEFHJ"],
    [501, 1200, "CCEFGJK"],
    [1201, 3200, "CDEGHKL"],
    [3201, 10000, "CDFGJLM"],
    [10001, 35000, "CDFHKMN"],
    [35001, 150000, "DEGJLNP"],
    [150001, 500000, "DEGJMPQ"],
    [500001, null, "DEHKNQR"],
];
const ISO_LETTERS = "ABCDEFGHJKLMNPQR";
// Table II-A: the sample size of each code letter.
const ISO_SAMPLE_SIZE: Readonly<Record<string, number>> = {
    A: 2, B: 3, C: 5, D: 8, E: 13, F: 20, G: 32, H: 50, J: 80, K: 125, L: 200, M: 315, N: 500, P: 800, Q: 1250, R: 2000,
};
// Table II-A, column AQL 4,0 (normal, single sampling): Ac, or the arrow to follow.
const ISO_AQL_4_0: Readonly<Record<string, number | "down" | "up">> = {
    A: "down", B: 0, C: "up", D: "down", E: 1, F: 2, G: 3, H: 5, J: 7, K: 10, L: 14, M: 21, N: "up", P: "up", Q: "up", R: "up",
};

const isoPlan = (letter: string): { sample_size: number; ac: number } => {
    let current = letter;
    for (let step = 0; step < ISO_LETTERS.length; step++) {
        const entry = ISO_AQL_4_0[current];
        const sampleSize = ISO_SAMPLE_SIZE[current];
        if (typeof entry === "number" && sampleSize !== undefined) return { sample_size: sampleSize, ac: entry };
        const next = ISO_LETTERS[ISO_LETTERS.indexOf(current) + (entry === "down" ? 1 : -1)];
        if (next === undefined) break;
        current = next;
    }
    throw new Error(`no ISO plan for the code letter ${letter}`);
};

test("T10.5 each of the 105 cells equals ISO 2859-1:1999 Table I and Table II-A at AQL 4,0", () => {
    const expected = ISO_LOT_RANGES.map(([lotMin, lotMax, letters]) => ({
        lot_min: lotMin,
        lot_max: lotMax,
        cells: QCInspectionLevel.map((level, index) => ({ level, ...isoPlan(letters.charAt(index)) })),
    }));

    expect(SAMPLING_TEMPLATE.ranges).toEqual(expected);
});
