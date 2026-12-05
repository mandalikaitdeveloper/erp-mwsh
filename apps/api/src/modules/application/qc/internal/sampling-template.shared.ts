// The built-in template of the sampling standard (BR15): the 105 cells of IK.QC.01.01 Rev 00, which follow
// ISO 2859-1:1999 Tables I and II-A at AQL 4,0 (normal, single sampling), levels S1 to III. It holds no
// document code and no revision (product identity, README → Approach). It holds no effective date either:
// the service passes today. Pure: no database, no clock, no environment (A09).
// Source of the cells: iqc-mandalika packages/shared/src/sampling/sampling.fixtures.ts:27-43 (README → Codebase findings).
import type { QCInspectionLevelDTO } from "@erp/shared/enums";

export type SamplingTemplateCell = Readonly<{ level: QCInspectionLevelDTO; sample_size: number; ac: number }>;
export type SamplingTemplateRange = Readonly<{ lot_min: number; lot_max: number | null; cells: readonly SamplingTemplateCell[] }>;
export type SamplingTemplate = Readonly<{
    document_code: string;
    revision: string;
    basis: string;
    aql: number;
    default_level: QCInspectionLevelDTO;
    full_inspection_limit: number;
    notes: string;
    ranges: readonly SamplingTemplateRange[];
}>;

/** n unit and Ac of one cell. Re is not held: Re = Ac + 1 (BR1). */
type CellValues = readonly [sampleSize: number, ac: number];

const cell = (level: QCInspectionLevelDTO, [sampleSize, ac]: CellValues): SamplingTemplateCell =>
    Object.freeze({ level, sample_size: sampleSize, ac });

/** One lot range with its seven cells, in the level order of `QCInspectionLevel`. */
const range = (
    lotMin: number,
    lotMax: number | null,
    s1: CellValues,
    s2: CellValues,
    s3: CellValues,
    s4: CellValues,
    i: CellValues,
    ii: CellValues,
    iii: CellValues,
): SamplingTemplateRange => Object.freeze({
    lot_min: lotMin,
    lot_max: lotMax,
    cells: Object.freeze([cell("S1", s1), cell("S2", s2), cell("S3", s3), cell("S4", s4), cell("I", i), cell("II", ii), cell("III", iii)]),
});

/** Frozen, so no caller can change the template for the next one. */
export const SAMPLING_TEMPLATE: SamplingTemplate = Object.freeze({
    document_code: "",
    revision: "",
    basis: "ISO 2859-1:1999 Tabel I dan II-A (AQL 4,0 %, normal, sampling tunggal)",
    aql: 4,
    // README → Approach: Level II is the general level of ISO 2859-1. With the limit 0 no lot gets the LIMIT cause (BR10).
    default_level: "II",
    full_inspection_limit: 0,
    notes: "",
    ranges: Object.freeze([
        // lot_min, lot_max, then n unit and Ac of S1, S2, S3, S4, I, II, III.
        range(2, 8, [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [3, 0]),
        range(9, 15, [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [3, 0]),
        range(16, 25, [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [13, 1]),
        range(26, 50, [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [13, 1], [13, 1]),
        range(51, 90, [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [13, 1], [20, 2]),
        range(91, 150, [3, 0], [3, 0], [3, 0], [13, 1], [13, 1], [20, 2], [32, 3]),
        range(151, 280, [3, 0], [3, 0], [13, 1], [13, 1], [13, 1], [32, 3], [50, 5]),
        range(281, 500, [3, 0], [3, 0], [13, 1], [13, 1], [20, 2], [50, 5], [80, 7]),
        range(501, 1200, [3, 0], [3, 0], [13, 1], [20, 2], [32, 3], [80, 7], [125, 10]),
        range(1201, 3200, [3, 0], [13, 1], [13, 1], [32, 3], [50, 5], [125, 10], [200, 14]),
        range(3201, 10000, [3, 0], [13, 1], [20, 2], [32, 3], [80, 7], [200, 14], [315, 21]),
        range(10001, 35000, [3, 0], [13, 1], [20, 2], [50, 5], [125, 10], [315, 21], [315, 21]),
        range(35001, 150000, [13, 1], [13, 1], [32, 3], [80, 7], [200, 14], [315, 21], [315, 21]),
        range(150001, 500000, [13, 1], [13, 1], [32, 3], [80, 7], [315, 21], [315, 21], [315, 21]),
        range(500001, null, [13, 1], [13, 1], [50, 5], [125, 10], [315, 21], [315, 21], [315, 21]),
    ]),
});
