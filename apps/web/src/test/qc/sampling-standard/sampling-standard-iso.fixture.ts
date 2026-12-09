import { QCInspectionLevel } from "@erp/shared";
import {
    ResponseQCSamplingIsoMatrixSchema, ResponseQCSamplingStandardSchema,
    type QCSamplingAqlDTO, type ResponseQCSamplingIsoMatrixDTO, type ResponseQCSamplingStandardDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";

// Server-shaped fixtures for the version page tests (L275): ISO 2859-1 Table I (lot range and level → code letter)
// and Table II-A (code letter → n, Ac) for the two AQL values of plan note N8. An arrow cell holds the plan it
// points to. AQL 4,0 equals the built-in template of the API (qc/internal/sampling-template.shared.ts).
const BOUNDS = [8, 15, 25, 50, 90, 150, 280, 500, 1200, 3200, 10000, 35000, 150000, 500000, null] as const;
// Code letters per range, levels S1, S2, S3, S4, I, II, III.
const LETTERS = [
    "AAAAAAB", "AAAAABC", "AABBBCD", "ABBCCDE", "BBCCCEF", "BBCDDFG", "BCDEEGH", "BCDEFHJ",
    "CCEFGJK", "CDEGHKL", "CDFGJLM", "CDFHKMN", "DEGJLNP", "DEGJMPQ", "DEHKNQR",
] as const;
type Plan = readonly [sampleSize: number, ac: number];
const AQL_4: Record<string, Plan> = {
    A: [3, 0], B: [3, 0], C: [3, 0], D: [13, 1], E: [13, 1], F: [20, 2], G: [32, 3], H: [50, 5], J: [80, 7],
    K: [125, 10], L: [200, 14], M: [315, 21], N: [315, 21], P: [315, 21], Q: [315, 21], R: [315, 21],
};
const AQL_1: Record<string, Plan> = {
    A: [13, 0], B: [13, 0], C: [13, 0], D: [13, 0], E: [13, 0], F: [13, 0], G: [50, 1], H: [50, 1], J: [80, 2],
    K: [125, 3], L: [200, 5], M: [315, 7], N: [500, 10], P: [800, 14], Q: [1250, 21], R: [1250, 21],
};
const PLANS: Partial<Record<QCSamplingAqlDTO, Record<string, Plan>>> = { 4: AQL_4, 1: AQL_1 };

export function isoMatrix(aql: 4 | 1): ResponseQCSamplingIsoMatrixDTO {
    const plans = PLANS[aql]!;
    return ResponseQCSamplingIsoMatrixSchema.parse({
        aql,
        ranges: BOUNDS.map((lot_max, i) => ({
            lot_min: i === 0 ? 2 : Number(BOUNDS[i - 1]) + 1,
            lot_max,
            cells: QCInspectionLevel.map((level, j) => {
                const [sample_size, ac] = plans[LETTERS[i]![j]!]!;
                return { level, sample_size, ac, re: ac + 1 };
            }),
        })),
    });
}

/** A version whose matrix is the ISO matrix of its AQL value: every cell carries its ISO values, none is corrected. */
export function isoVersion(aql: 4 | 1, fields: Partial<ResponseQCSamplingStandardDTO> = {}): ResponseQCSamplingStandardDTO {
    return ResponseQCSamplingStandardSchema.parse({
        slug: "standard-1", name: aql === 4 ? "Umum AQL 4,0" : "Kritis AQL 1,0", status: "DRAFT", is_default: false,
        iso_based: true, version_number: null, document_code: "", revision: "", basis: "ISO 2859-1", aql,
        default_level: "II", full_inspection_limit: 0, effective_from: "2026-12-09", notes: "Inspeksi awal", version: 3,
        created_by: "kepala@example.test", created_at: new Date("2026-12-09T02:00:00Z"), published_by: null, published_at: null,
        ranges: isoMatrix(aql).ranges.map(range => ({
            ...range,
            cells: range.cells.map(cell => ({ ...cell, iso_sample_size: cell.sample_size, iso_ac: cell.ac, is_corrected: false })),
        })),
        ...fields,
    });
}

/** AC3: 281–500 × III corrected to n 50, Ac 5 on an AQL 4,0 version; ISO gives n 80, Ac 7. */
export function correctedVersion(fields: Partial<ResponseQCSamplingStandardDTO> = {}): ResponseQCSamplingStandardDTO {
    const version = isoVersion(4, fields);
    const cell = version.ranges[7]!.cells[6]!;
    Object.assign(cell, { sample_size: 50, ac: 5, re: 6, is_corrected: true });
    return version;
}

/** AC30: "Versi 1" published before this change, ranges 2–8, 9–500 and ≥ 501, without ISO values. */
export function legacyVersion(fields: Partial<ResponseQCSamplingStandardDTO> = {}): ResponseQCSamplingStandardDTO {
    const cells = (sample_size: number, ac: number) => QCInspectionLevel.map(level => ({
        level, sample_size, ac, re: ac + 1, iso_sample_size: null, iso_ac: null, is_corrected: null,
    }));
    return ResponseQCSamplingStandardSchema.parse({
        ...isoVersion(4),
        name: "Versi 1", status: "PUBLISHED", version_number: 1, iso_based: false, aql: 2.125, effective_from: "2026-07-13",
        published_by: "kepala@example.test", published_at: new Date("2026-07-13T02:00:00Z"),
        ranges: [
            { lot_min: 2, lot_max: 8, cells: cells(2, 0) },
            { lot_min: 9, lot_max: 500, cells: cells(20, 1) },
            { lot_min: 501, lot_max: null, cells: cells(80, 2) },
        ],
        ...fields,
    });
}
