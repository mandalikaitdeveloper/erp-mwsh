// T10 case T10.5 (docs/plans/2026-12-04-qc-sampling-standard.md): the built-in template of the sampling
// standard (BR15). Expected values are literals of BR15, AC1, and README → Approach, never read from the
// template. The ISO check derives each cell again from a second, independent encoding of ISO 2859-1:1999.
// Plan 2026-12-09-qc-sampling-standard-simplify → T8 (BR4): the ISO matrix of the six AQL values, and the template
// as its AQL 4,0 output. The golden set src/test/golden/sampling-iso-matrix.json holds the literal cells.
import { describe, expect, test } from "bun:test";
import { QCInspectionLevel } from "@erp/shared/enums";
import { QC_SAMPLING_AQL_VALUES, RequestQCSamplingStandardSaveSchema } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { samplingIsoMatrix } from "../../../modules/application/qc/internal/sampling-iso.shared.js";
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

    test("T10.5 the template passes the draft save schema with a name (BR1); the server keeps effective_from", () => {
        const result = RequestQCSamplingStandardSaveSchema.safeParse({
            ...SAMPLING_TEMPLATE,
            ranges: SAMPLING_TEMPLATE.ranges.map((range) => ({ ...range, cells: range.cells.map((cell) => ({ ...cell })) })),
            name: "Umum AQL 4,0",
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
// MIL-STD-105E Table II-A (equal to ISO 2859-1 Table II-A), normal single sampling, read row by row as printed: per
// code letter the sample size, then Ac or the arrow in the columns 0,65 · 1,0 · 1,5 · 2,5 · 4,0 · 6,5. Re = Ac + 1.
// The implementation holds the table column by column; this second encoding reads it the other way (plan N3).
type IsoEntry = number | "↓" | "↑";
const ISO_AQL_COLUMNS = [0.65, 1, 1.5, 2.5, 4, 6.5] as const;
type IsoAql = (typeof ISO_AQL_COLUMNS)[number];
const ISO_TABLE_II_A: Readonly<Record<string, readonly [sampleSize: number, ...entries: IsoEntry[]]>> = {
    A: [2, "↓", "↓", "↓", "↓", "↓", 0],
    B: [3, "↓", "↓", "↓", "↓", 0, "↑"],
    C: [5, "↓", "↓", "↓", 0, "↑", "↓"],
    D: [8, "↓", "↓", 0, "↑", "↓", 1],
    E: [13, "↓", 0, "↑", "↓", 1, 2],
    F: [20, 0, "↑", "↓", 1, 2, 3],
    G: [32, "↑", "↓", 1, 2, 3, 5],
    H: [50, "↓", 1, 2, 3, 5, 7],
    J: [80, 1, 2, 3, 5, 7, 10],
    K: [125, 2, 3, 5, 7, 10, 14],
    L: [200, 3, 5, 7, 10, 14, 21],
    M: [315, 5, 7, 10, 14, 21, "↑"],
    N: [500, 7, 10, 14, 21, "↑", "↑"],
    P: [800, 10, 14, 21, "↑", "↑", "↑"],
    Q: [1250, 14, 21, "↑", "↑", "↑", "↑"],
    R: [2000, 21, "↑", "↑", "↑", "↑", "↑"],
};

/** The Table II-A entry of a code letter in the column of one AQL value. */
const isoEntry = (letter: string, aql: IsoAql): IsoEntry | undefined => ISO_TABLE_II_A[letter]?.[ISO_AQL_COLUMNS.indexOf(aql) + 1];

/** n unit and Ac of a code letter: its own plan, or the first plan in the direction of its arrow. */
const isoPlan = (letter: string, aql: IsoAql): { sample_size: number; ac: number } => {
    let current = letter;
    for (let step = 0; step < ISO_LETTERS.length; step++) {
        const entry = isoEntry(current, aql);
        const sampleSize = ISO_TABLE_II_A[current]?.[0];
        if (typeof entry === "number" && sampleSize !== undefined) return { sample_size: sampleSize, ac: entry };
        const next = ISO_LETTERS[ISO_LETTERS.indexOf(current) + (entry === "↓" ? 1 : -1)];
        if (next === undefined) break;
        current = next;
    }
    throw new Error(`no ISO plan for the code letter ${letter} at AQL ${aql}`);
};

const isoMatrix = (aql: IsoAql) => ISO_LOT_RANGES.map(([lotMin, lotMax, letters]) => ({
    lot_min: lotMin,
    lot_max: lotMax,
    cells: QCInspectionLevel.map((level, index) => ({ level, ...isoPlan(letters.charAt(index), aql) })),
}));

test("T10.5 each of the 105 cells equals ISO 2859-1:1999 Table I and Table II-A at AQL 4,0", () => {
    expect(SAMPLING_TEMPLATE.ranges).toEqual(isoMatrix(4));
});

describe("BR4 ISO matrix (plan 2026-12-09 T8)", () => {
    test("BR3 the six AQL values are the Table II-A columns 0,65 · 1,0 · 1,5 · 2,5 · 4,0 · 6,5", () => {
        expect([...QC_SAMPLING_AQL_VALUES]).toEqual([...ISO_AQL_COLUMNS]);
    });

    test.each([...ISO_AQL_COLUMNS])("BR4 AQL %p: the 15 ranges × 7 levels equal Table I and Table II-A", (aql) => {
        expect(samplingIsoMatrix(aql)).toEqual(isoMatrix(aql));
    });

    test("BR4 the template is the AQL 4,0 output of the ISO matrix (AC1)", () => {
        expect(SAMPLING_TEMPLATE.aql).toBe(4);
        expect(SAMPLING_TEMPLATE.ranges).toEqual(samplingIsoMatrix(4));
    });

    test("BR4 every arrow cell takes n unit and Ac of the plan that its arrow points to", () => {
        const arrowCells = ISO_AQL_COLUMNS.flatMap((aql) => {
            const matrix = samplingIsoMatrix(aql);
            return ISO_LOT_RANGES.flatMap(([lotMin, , letters], rangeIndex) => QCInspectionLevel.flatMap((level, levelIndex) => {
                const letter = letters.charAt(levelIndex);
                const arrow = isoEntry(letter, aql);
                if (typeof arrow === "number") return [];
                return [{
                    aql,
                    lot_min: lotMin,
                    level,
                    letter,
                    arrow,
                    own_sample_size: ISO_TABLE_II_A[letter]?.[0],
                    cell: matrix[rangeIndex]?.cells[levelIndex],
                    target: isoPlan(letter, aql),
                }];
            }));
        });
        const offenders = arrowCells.filter(({ cell, target, own_sample_size }) =>
            cell?.sample_size !== target.sample_size || cell.ac !== target.ac || cell.sample_size === own_sample_size);

        expect(new Set(arrowCells.map((arrowCell) => arrowCell.aql))).toEqual(new Set(ISO_AQL_COLUMNS));
        expect(offenders).toEqual([]);
    });

    test("BR4 and BR5: the six AQL values × 15 ranges × 7 levels hold a whole n unit of at least 1 and 0 ≤ Ac < n", () => {
        const cells = QC_SAMPLING_AQL_VALUES.flatMap((aql) =>
            samplingIsoMatrix(aql).flatMap((range) => range.cells.map((cell) => ({ aql, lot_min: range.lot_min, ...cell }))));
        const offenders = cells.filter((cell) =>
            !Number.isInteger(cell.sample_size) || !Number.isInteger(cell.ac) || cell.sample_size < 1 || cell.ac < 0 || cell.ac >= cell.sample_size);

        expect(cells).toHaveLength(630);
        expect(offenders).toEqual([]);
    });

    test.each([...ISO_AQL_COLUMNS])("BR4 AQL %p: the matrix is frozen, so no caller can change it", (aql) => {
        const matrix = samplingIsoMatrix(aql);

        expect(Object.isFrozen(matrix)).toBe(true);
        expect(matrix.every((range) => Object.isFrozen(range) && Object.isFrozen(range.cells) && range.cells.every(Object.isFrozen))).toBe(true);
    });
});
