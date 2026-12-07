import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { QCInspectionLevel } from "../../enums.js";
import {
  QueryQCSamplingStandardDeleteSchema,
  QueryQCSamplingStandardSchema,
  RequestQCSamplingStandardCreateSchema,
  RequestQCSamplingStandardPublishSchema,
  RequestQCSamplingStandardSaveBaseSchema,
  RequestQCSamplingStandardSaveSchema,
  ResponseQCSamplingStandardListSchema,
  ResponseQCSamplingStandardSchema,
  validateQCSamplingStandardSave,
} from "./sampling-standard.schema.js";

// Cases T6.1–T6.9 and T6.12 of docs/plans/2026-12-04-qc-sampling-standard.md → Verification cases.

const KEY = "4f42e875-6912-4239-a98e-e589e9240564";

type CellInput = { level: string; sample_size: number; ac: number };
type RangeInput = { lot_min: number; lot_max: number | null; cells: CellInput[] };

const sevenCells = (sampleSize = 5, ac = 1): CellInput[] =>
  QCInspectionLevel.map((level) => ({ level, sample_size: sampleSize, ac }));
const range = (lotMin: number, lotMax: number | null, cells: CellInput[] = sevenCells()): RangeInput => ({
  lot_min: lotMin, lot_max: lotMax, cells,
});
// n contiguous ranges of ten lots from 1; the last one is open.
const contiguousRanges = (count: number): RangeInput[] =>
  Array.from({ length: count }, (_unused, index) => range(index * 10 + 1, index === count - 1 ? null : index * 10 + 10));

const saveBody = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({
  document_code: "IK.QC.01.01",
  revision: "00",
  basis: "ISO 2859-1:1999",
  aql: 4,
  default_level: "III",
  full_inspection_limit: 3,
  effective_from: "2026-12-10",
  notes: "",
  ranges: [range(2, 8), range(9, null)],
  expected_version: 1,
  idempotency_key: KEY,
  ...patch,
});
// The save body with one changed cell: range 0, cell 0 (level S1).
const withCell = (cell: Partial<CellInput>): Record<string, unknown> =>
  saveBody({ ranges: [range(2, 8, [{ ...sevenCells()[0]!, ...cell }, ...sevenCells().slice(1)]), range(9, null)] });
const withRange = (first: Record<string, unknown>): Record<string, unknown> =>
  saveBody({ ranges: [{ cells: sevenCells(), ...first }] });

const saves = (body: unknown): boolean => RequestQCSamplingStandardSaveSchema.safeParse(body).success;
const issuePaths = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));

describe("save request: ranges and cells", () => {
  test("T6.1 ranges: 1 to 50 rows, no lot_min twice (AB6)", () => {
    expect(saves(saveBody({ ranges: [] }))).toBe(false);
    expect(saves(saveBody({ ranges: contiguousRanges(51) }))).toBe(false);
    expect(saves(saveBody({ ranges: contiguousRanges(1) }))).toBe(true);
    expect(saves(saveBody({ ranges: contiguousRanges(50) }))).toBe(true);
    const twice = RequestQCSamplingStandardSaveSchema.safeParse(saveBody({ ranges: [range(2, 8), range(2, null)] }));
    expect(twice.success).toBe(false);
    expect(issuePaths(twice)).toContain("ranges.1.lot_min");
  });

  test("T6.2 cells: exactly seven, one per level (AB9)", () => {
    expect(saves(saveBody({ ranges: [range(2, null, sevenCells().slice(0, 6))] }))).toBe(false);
    expect(saves(saveBody({ ranges: [range(2, null, [...sevenCells(), sevenCells()[6]!])] }))).toBe(false);
    const levelTwice = [...sevenCells().slice(0, 6), { ...sevenCells()[0]! }];
    const twice = RequestQCSamplingStandardSaveSchema.safeParse(saveBody({ ranges: [range(2, null, levelTwice)] }));
    expect(twice.success).toBe(false);
    expect(issuePaths(twice)).toContain("ranges.0.cells.6.level");
    expect(saves(saveBody({ ranges: [range(2, null, sevenCells())] }))).toBe(true);
  });

  test("T6.3 lot_min and lot_max bounds, the open range, and the required key", () => {
    expect(saves(withRange({ lot_min: 0, lot_max: null }))).toBe(false);
    expect(saves(withRange({ lot_min: 1, lot_max: null }))).toBe(true);
    expect(saves(withRange({ lot_min: 1, lot_max: 1_000_000_000 }))).toBe(true);
    expect(saves(withRange({ lot_min: 1, lot_max: 1_000_000_001 }))).toBe(false);
    const below = RequestQCSamplingStandardSaveSchema.safeParse(withRange({ lot_min: 9, lot_max: 8 }));
    expect(below.success).toBe(false);
    expect(issuePaths(below)).toContain("ranges.0.lot_max");
    expect(saves(withRange({ lot_min: 9, lot_max: 9 }))).toBe(true);
    expect(saves(withRange({ lot_min: 9, lot_max: null }))).toBe(true);
    expect(saves(withRange({ lot_min: 9 }))).toBe(false);
    expect(saves(withRange({ lot_min: 9, lot_max: "" }))).toBe(false);
    expect(saves(withRange({ lot_min: 1_000_000_000, lot_max: null }))).toBe(true);
    expect(saves(withRange({ lot_min: 1_000_000_001, lot_max: null }))).toBe(false);
  });

  test("T6.4 sample_size 1 to 1.000.000 and 0 ≤ ac < sample_size (AC9, AC36)", () => {
    expect(saves(withCell({ sample_size: 0, ac: 0 }))).toBe(false);
    expect(saves(withCell({ sample_size: 1, ac: 0 }))).toBe(true);
    expect(saves(withCell({ sample_size: 1_000_000, ac: 0 }))).toBe(true);
    expect(saves(withCell({ sample_size: 1_000_001, ac: 0 }))).toBe(false);
    expect(saves(withCell({ sample_size: 5, ac: -1 }))).toBe(false);
    const equal = RequestQCSamplingStandardSaveSchema.safeParse(withCell({ sample_size: 3, ac: 3 }));
    expect(equal.success).toBe(false);
    expect(issuePaths(equal)).toContain("ranges.0.cells.0.ac");
    expect(saves(withCell({ sample_size: 3, ac: 2 }))).toBe(true);
  });
});

describe("save request: header fields", () => {
  test("T6.5 aql above 0, at most 1.000, at most three decimals", () => {
    expect(saves(saveBody({ aql: 0 }))).toBe(false);
    expect(saves(saveBody({ aql: 1000 }))).toBe(true);
    expect(saves(saveBody({ aql: 1000.001 }))).toBe(false);
    expect(saves(saveBody({ aql: 0.001 }))).toBe(true);
    expect(saves(saveBody({ aql: 0.0001 }))).toBe(false);
    // Inside the range: the fourth decimal alone fails, so a range check alone does not pass.
    expect(saves(saveBody({ aql: 1.234 }))).toBe(true);
    expect(saves(saveBody({ aql: 1.2345 }))).toBe(false);
  });

  test("T6.6 full_inspection_limit is whole, 0 to 1.000.000 (AC31)", () => {
    expect(saves(saveBody({ full_inspection_limit: -1 }))).toBe(false);
    expect(saves(saveBody({ full_inspection_limit: 0 }))).toBe(true);
    expect(saves(saveBody({ full_inspection_limit: 1_000_000 }))).toBe(true);
    expect(saves(saveBody({ full_inspection_limit: 1_000_001 }))).toBe(false);
    expect(saves(saveBody({ full_inspection_limit: 2.5 }))).toBe(false);
  });

  test("T6.7 the four texts: maximum length, empty passes, null and a missing key fail (AB9)", () => {
    const limits = { document_code: 50, revision: 20, basis: 200, notes: 1000 } as const;
    for (const [field, max] of Object.entries(limits)) {
      expect(saves(saveBody({ [field]: "x".repeat(max) }))).toBe(true);
      expect(saves(saveBody({ [field]: "x".repeat(max + 1) }))).toBe(false);
      expect(saves(saveBody({ [field]: "" }))).toBe(true);
      expect(saves(saveBody({ [field]: null }))).toBe(false);
      const { [field]: _removed, ...withoutField } = saveBody();
      expect(saves(withoutField)).toBe(false);
    }
  });
});

describe("list query", () => {
  test("T6.8 page, take (zListTake, ADR 0026), the list window, and status (AC27)", () => {
    const query = (input: Record<string, unknown>) => QueryQCSamplingStandardSchema.safeParse(input);
    expect(query({ page: "0" }).success).toBe(false);
    expect(query({ take: "0" }).success).toBe(false);
    expect(query({ take: "501" }).success).toBe(false);
    expect(query({ take: "500" }).success).toBe(true);
    expect(QueryQCSamplingStandardSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(query({ page: "101", take: "100" }).success).toBe(false);
    expect(query({ page: "100", take: "100" }).success).toBe(true);
    expect(query({ status: "ARCHIVED" }).success).toBe(false);
    expect(QueryQCSamplingStandardSchema.parse({ status: "DRAFT", take: "1" })).toEqual({ status: "DRAFT", page: 1, take: 1 });
  });
});

describe("write inputs", () => {
  test("T6.9 a UUID idempotency_key on every write; expected_version on save, publish, and delete", () => {
    const notUuid = "not-a-uuid";
    expect(RequestQCSamplingStandardCreateSchema.safeParse({ idempotency_key: KEY }).success).toBe(true);
    expect(RequestQCSamplingStandardCreateSchema.safeParse({ idempotency_key: notUuid }).success).toBe(false);
    expect(saves(saveBody({ idempotency_key: notUuid }))).toBe(false);
    expect(RequestQCSamplingStandardPublishSchema.safeParse({ expected_version: 2, idempotency_key: KEY }).success).toBe(true);
    expect(RequestQCSamplingStandardPublishSchema.safeParse({ expected_version: 2, idempotency_key: notUuid }).success).toBe(false);
    expect(QueryQCSamplingStandardDeleteSchema.safeParse({ expected_version: "2", idempotency_key: KEY }).success).toBe(true);
    expect(QueryQCSamplingStandardDeleteSchema.safeParse({ expected_version: "2", idempotency_key: notUuid }).success).toBe(false);

    const { expected_version: _version, ...saveWithoutVersion } = saveBody();
    expect(saves(saveWithoutVersion)).toBe(false);
    expect(RequestQCSamplingStandardPublishSchema.safeParse({ idempotency_key: KEY }).success).toBe(false);
    expect(QueryQCSamplingStandardDeleteSchema.safeParse({ idempotency_key: KEY }).success).toBe(false);
  });
});

describe("FF02 base export (L397)", () => {
  test("T6.12 the unrefined save base accepts .extend(); the exported rules refine the extended form", () => {
    const form = RequestQCSamplingStandardSaveBaseSchema.extend({ form_only: z.string() });
    const twice = saveBody({ ranges: [range(2, 8), range(2, null)], form_only: "x" });
    expect(form.safeParse(twice).success).toBe(true);
    const refined = form.superRefine(validateQCSamplingStandardSave);
    expect(issuePaths(refined.safeParse(twice))).toContain("ranges.1.lot_min");
    expect(refined.safeParse(saveBody({ form_only: "x" })).success).toBe(true);
  });
});

// Shape check of the answers that T13.10 parses; not a T6 case.
describe("response shapes", () => {
  const draft = {
    slug: "sampling-standard-draft", status: "DRAFT", version_number: null, is_active: false,
    document_code: "", revision: "", basis: "", aql: 4, default_level: "II", full_inspection_limit: 0,
    effective_from: "2026-12-10", notes: "", version: 1,
    created_by: "kepala.qc@test.local", created_at: "2026-12-05T02:00:00.000Z", published_by: null, published_at: null,
  };

  test("a draft with empty texts, a published detail with its matrix, and the page envelope parse", () => {
    expect(ResponseQCSamplingStandardSchema.safeParse({ ...draft, ranges: [] }).success).toBe(true);
    const published = ResponseQCSamplingStandardSchema.parse({
      ...draft, status: "PUBLISHED", version_number: 1, is_active: true, document_code: "IK.QC.01.01", revision: "00",
      published_by: "kepala.qc@test.local", published_at: "2026-12-05T03:00:00.000Z", replayed: false,
      ranges: [{ lot_min: 2, lot_max: null, cells: QCInspectionLevel.map((level) => ({ level, sample_size: 5, ac: 1, re: 2 })) }],
    });
    expect(published.published_at).toBeInstanceOf(Date);
    expect(published.ranges[0]?.cells).toHaveLength(7);
    expect(ResponseQCSamplingStandardSchema.safeParse(draft).success).toBe(false);
    expect(ResponseQCSamplingStandardListSchema.safeParse({
      items: [draft], total: 1, page: 1, take: 25, query: { page: 1, take: 25 },
    }).success).toBe(true);
  });
});

describe("save request: text without NUL (QA Q5, F9)", () => {
  test.each(["document_code", "revision", "basis", "notes"] as const)("T50.2 refuses a NUL character in %s with a field issue", (field) => {
    const result = RequestQCSamplingStandardSaveSchema.safeParse(saveBody({ [field]: "IK\u0000QC" }));

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([[field, "Teks tidak boleh berisi karakter NUL"]]);
  });
});

describe("delete query: no unknown key (QA Q17)", () => {
  test("T53.1 refuses a DELETE query with an unknown key", () => {
    const result = QueryQCSamplingStandardDeleteSchema.safeParse({ expected_version: "2", idempotency_key: KEY, force: "true" });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.code)).toEqual(["unrecognized_keys"]);
  });
});
