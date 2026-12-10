// The ISO matrix of a sampling standard version (BR4; docs/modules/qc/sampling-standard-simplify/flow.md → ISO matrix):
// ISO 2859-1 Table I (lot range and level → code letter) and Table II-A (code letter → n unit; code letter and AQL
// value → Ac or an arrow), normal single sampling, for the six AQL values of BR3. Source: MIL-STD-105E Table I and
// Table II-A, which equal ISO 2859-1 for normal single sampling (plan 2026-12-09 N3). An arrow cell takes n unit and
// Ac of the first plan in the arrow direction (BR4). Re is not held: Re = Ac + 1 (BR1).
// Pure: no database, no clock, no environment (A09).
import { QCInspectionLevel, type QCInspectionLevelDTO } from "@erp/shared/enums";
import type { QCSamplingAqlDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";

export type SamplingIsoCell = Readonly<{ level: QCInspectionLevelDTO; sample_size: number; ac: number }>;
export type SamplingIsoRange = Readonly<{ lot_min: number; lot_max: number | null; cells: readonly SamplingIsoCell[] }>;

/** The code letters of Table II-A, from the smallest sample size to the largest. The standard skips I and O. */
const CODE_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P", "Q", "R"] as const;
type CodeLetter = (typeof CODE_LETTERS)[number];

type TableIRow = Readonly<{ lot_min: number; lot_max: number | null; letters: Readonly<Record<QCInspectionLevelDTO, CodeLetter>> }>;

/** One row of Table I: the code letters in the level order S1, S2, S3, S4, I, II, III. */
const tableIRow = (
    lotMin: number,
    lotMax: number | null,
    s1: CodeLetter,
    s2: CodeLetter,
    s3: CodeLetter,
    s4: CodeLetter,
    i: CodeLetter,
    ii: CodeLetter,
    iii: CodeLetter,
): TableIRow => ({ lot_min: lotMin, lot_max: lotMax, letters: { S1: s1, S2: s2, S3: s3, S4: s4, I: i, II: ii, III: iii } });

/** Table I: the 15 lot ranges. The last range has no upper bound. */
const TABLE_I: readonly TableIRow[] = [
    tableIRow(2, 8, "A", "A", "A", "A", "A", "A", "B"),
    tableIRow(9, 15, "A", "A", "A", "A", "A", "B", "C"),
    tableIRow(16, 25, "A", "A", "B", "B", "B", "C", "D"),
    tableIRow(26, 50, "A", "B", "B", "C", "C", "D", "E"),
    tableIRow(51, 90, "B", "B", "C", "C", "C", "E", "F"),
    tableIRow(91, 150, "B", "B", "C", "D", "D", "F", "G"),
    tableIRow(151, 280, "B", "C", "D", "E", "E", "G", "H"),
    tableIRow(281, 500, "B", "C", "D", "E", "F", "H", "J"),
    tableIRow(501, 1200, "C", "C", "E", "F", "G", "J", "K"),
    tableIRow(1201, 3200, "C", "D", "E", "G", "H", "K", "L"),
    tableIRow(3201, 10000, "C", "D", "F", "G", "J", "L", "M"),
    tableIRow(10001, 35000, "C", "D", "F", "H", "K", "M", "N"),
    tableIRow(35001, 150000, "D", "E", "G", "J", "L", "N", "P"),
    tableIRow(150001, 500000, "D", "E", "G", "J", "M", "P", "Q"),
    tableIRow(500001, null, "D", "E", "H", "K", "N", "Q", "R"),
];

/** Table II-A: the sample size of each code letter. */
const SAMPLE_SIZE: Readonly<Record<CodeLetter, number>> = {
    A: 2, B: 3, C: 5, D: 8, E: 13, F: 20, G: 32, H: 50, J: 80, K: 125, L: 200, M: 315, N: 500, P: 800, Q: 1250, R: 2000,
};

const DOWN = "down";
const UP = "up";
/** A Table II-A entry: Ac of the plan, or the arrow to follow to the first plan below (down) or above (up). */
type TableIIAEntry = number | typeof DOWN | typeof UP;

/** Table II-A, one column per AQL value of BR3: the entry of each code letter. */
const TABLE_II_A: Readonly<Record<QCSamplingAqlDTO, Readonly<Record<CodeLetter, TableIIAEntry>>>> = {
    0.65: { A: DOWN, B: DOWN, C: DOWN, D: DOWN, E: DOWN, F: 0, G: UP, H: DOWN, J: 1, K: 2, L: 3, M: 5, N: 7, P: 10, Q: 14, R: 21 },
    1: { A: DOWN, B: DOWN, C: DOWN, D: DOWN, E: 0, F: UP, G: DOWN, H: 1, J: 2, K: 3, L: 5, M: 7, N: 10, P: 14, Q: 21, R: UP },
    1.5: { A: DOWN, B: DOWN, C: DOWN, D: 0, E: UP, F: DOWN, G: 1, H: 2, J: 3, K: 5, L: 7, M: 10, N: 14, P: 21, Q: UP, R: UP },
    2.5: { A: DOWN, B: DOWN, C: 0, D: UP, E: DOWN, F: 1, G: 2, H: 3, J: 5, K: 7, L: 10, M: 14, N: 21, P: UP, Q: UP, R: UP },
    4: { A: DOWN, B: 0, C: UP, D: DOWN, E: 1, F: 2, G: 3, H: 5, J: 7, K: 10, L: 14, M: 21, N: UP, P: UP, Q: UP, R: UP },
    6.5: { A: 0, B: UP, C: DOWN, D: 1, E: 2, F: 3, G: 5, H: 7, J: 10, K: 14, L: 21, M: UP, N: UP, P: UP, Q: UP, R: UP },
};

/** n unit and Ac of a code letter in one Table II-A column: its own plan, or the first plan that its arrow reaches. */
const planOf = (
    column: Readonly<Record<CodeLetter, TableIIAEntry>>,
    letter: CodeLetter,
): Readonly<{ sample_size: number; ac: number }> => {
    const entry = column[letter];
    if (typeof entry === "number") return { sample_size: SAMPLE_SIZE[letter], ac: entry };
    const step = entry === DOWN ? 1 : -1;
    for (let index = CODE_LETTERS.indexOf(letter) + step; index >= 0 && index < CODE_LETTERS.length; index += step) {
        const target = CODE_LETTERS[index];
        if (target === undefined) break;
        const targetEntry = column[target];
        if (typeof targetEntry === "number") return { sample_size: SAMPLE_SIZE[target], ac: targetEntry };
    }
    throw new Error(`Table II-A has no plan in the arrow direction of code letter ${letter}`);
};

/**
 * The 15 ISO lot ranges with one cell per level (S1 to III) for one AQL value (BR4). Frozen, so no caller can change
 * the matrix of the next one.
 */
export function samplingIsoMatrix(aql: QCSamplingAqlDTO): readonly SamplingIsoRange[] {
    const column = TABLE_II_A[aql];
    return Object.freeze(TABLE_I.map((row) => Object.freeze({
        lot_min: row.lot_min,
        lot_max: row.lot_max,
        cells: Object.freeze(QCInspectionLevel.map((level) => Object.freeze({ level, ...planOf(column, row.letters[level]) }))),
    })));
}
