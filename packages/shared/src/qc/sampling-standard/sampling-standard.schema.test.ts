import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { QCInspectionLevel, QCSamplingStandardEventType, QCSamplingStandardStatus } from "../../enums.js";
import {
  QC_SAMPLING_AQL_VALUES,
  QueryQCSamplingStandardDeleteSchema,
  QueryQCSamplingStandardIsoMatrixSchema,
  QueryQCSamplingStandardSchema,
  RequestQCSamplingStandardArchiveSchema,
  RequestQCSamplingStandardCreateLegacySchema,
  RequestQCSamplingStandardCreateSchema,
  RequestQCSamplingStandardPublishSchema,
  RequestQCSamplingStandardRestoreSchema,
  RequestQCSamplingStandardSaveBaseSchema,
  RequestQCSamplingStandardSaveLegacySchema,
  RequestQCSamplingStandardSaveSchema,
  RequestQCSamplingStandardSetDefaultSchema,
  RequestQCSamplingStandardSetSpecialDefaultSchema,
  ResponseQCSamplingIsoMatrixSchema,
  ResponseQCSamplingStandardListItemSchema,
  ResponseQCSamplingStandardListSchema,
  ResponseQCSamplingStandardSchema,
  validateQCSamplingStandardSave,
} from "./sampling-standard.schema.js";

// Cases T6.1–T6.9 and T6.12 of docs/plans/2026-12-04-qc-sampling-standard.md → Verification cases, changed by
// T4 of docs/plans/2026-12-09-qc-sampling-standard-simplify.md (contract lock; api.md of sampling-standard-simplify).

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
  name: "Umum AQL 4,0",
  document_code: "IK.QC.01.01",
  revision: "00",
  basis: "ISO 2859-1:1999",
  aql: 4,
  default_level: "III",
  full_inspection_limit: 3,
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
const issueMessages = (result: z.ZodSafeParseResult<unknown>): string[] =>
  result.success ? [] : result.error.issues.map((issue) => issue.message);

describe("enums (BR7, S17)", () => {
  test("T4 a version is DRAFT, PUBLISHED, or ARCHIVED; the events add DEFAULT_SET, ARCHIVED, RESTORED", () => {
    expect(QCSamplingStandardStatus).toEqual(["DRAFT", "PUBLISHED", "ARCHIVED"]);
    expect(QCSamplingStandardEventType).toEqual(["CREATED", "UPDATED", "PUBLISHED", "DELETED", "DEFAULT_SET", "ARCHIVED", "RESTORED", "SPECIAL_DEFAULT_SET"]);
  });

  test("special-test T6 (N7): the event list adds SPECIAL_DEFAULT_SET, in the order of the Prisma enum", () => {
    expect(QCSamplingStandardEventType.at(-1)).toBe("SPECIAL_DEFAULT_SET");
  });
});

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
    expect(saves(withCell({ sample_size: 3, ac: 2 }))).toBe(true);
  });

  test("T4 AC4: a cell with n 3 and Ac 3 fails on its Ac with 'Ac harus lebih kecil dari n'", () => {
    const equal = RequestQCSamplingStandardSaveSchema.safeParse(withCell({ sample_size: 3, ac: 3 }));

    expect(equal.success).toBe(false);
    expect(equal.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
      ["ranges.0.cells.0.ac", "Ac harus lebih kecil dari n"],
    ]);
  });
});

describe("save request: header fields", () => {
  test("T4 AC28, BR3: the AQL value is one of the six; 3,0 and the old free values fail", () => {
    expect(QC_SAMPLING_AQL_VALUES).toEqual([0.65, 1, 1.5, 2.5, 4, 6.5]);
    for (const aql of QC_SAMPLING_AQL_VALUES) expect(saves(saveBody({ aql }))).toBe(true);
    const three = RequestQCSamplingStandardSaveSchema.safeParse(saveBody({ aql: 3 }));
    expect(three.success).toBe(false);
    expect(issuePaths(three)).toEqual(["aql"]);
    expect(issueMessages(three)).toEqual(["Nilai AQL harus 0,65 · 1,0 · 1,5 · 2,5 · 4,0 · 6,5"]);
    for (const aql of [0, 0.001, 0.6, 1.234, 10, 1000, "4"]) expect(saves(saveBody({ aql }))).toBe(false);
  });

  test("T4 BR1, BR2: the name is required, trimmed, at most 100 characters, and holds no NUL", () => {
    expect(RequestQCSamplingStandardSaveSchema.parse(saveBody({ name: "  Kritis AQL 1,0  " })).name).toBe("Kritis AQL 1,0");
    expect(saves(saveBody({ name: "x".repeat(100) }))).toBe(true);
    expect(saves(saveBody({ name: ` ${"x".repeat(100)} ` }))).toBe(true);
    expect(saves(saveBody({ name: "x".repeat(101) }))).toBe(false);
    const blank = RequestQCSamplingStandardSaveSchema.safeParse(saveBody({ name: " \t\n " }));
    expect(issuePaths(blank)).toEqual(["name"]);
    expect(issueMessages(blank)).toEqual(["Nama versi wajib diisi"]);
    expect(saves(saveBody({ name: "Umum\u0000AQL" }))).toBe(false);
    const { name: _name, ...withoutName } = saveBody();
    expect(saves(withoutName)).toBe(false);
  });

  test("T4 the replacement body has no effective_from: the server keeps the creation date", () => {
    const result = RequestQCSamplingStandardSaveSchema.safeParse(saveBody({ effective_from: "2026-12-10" }));

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.code)).toEqual(["unrecognized_keys"]);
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

describe("create request (BR4, AC1, AC7, AC28)", () => {
  const create = (patch: Record<string, unknown> = {}) =>
    RequestQCSamplingStandardCreateSchema.safeParse({ name: "Umum AQL 4,0", aql: 4, default_level: "II", idempotency_key: KEY, ...patch });

  test("T4 the body is the name, the AQL value, the default level, and the key; the server fills the matrix", () => {
    expect(create().success).toBe(true);
    expect(create({ aql: 0.65, default_level: "S1" }).success).toBe(true);
    expect(create({ name: "  Kritis AQL 1,0 " }).data?.name).toBe("Kritis AQL 1,0");
    expect(issuePaths(create({ aql: 3 }))).toEqual(["aql"]);
    expect(issuePaths(create({ name: "" }))).toEqual(["name"]);
    expect(issuePaths(create({ default_level: "IV" }))).toEqual(["default_level"]);
    expect(create({ idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(create({ ranges: [] }).success).toBe(false);
    expect(create({ status: "PUBLISHED" }).success).toBe(false);
  });

  test("T4 BR20: the old body with only the key fails the new schema and parses as the legacy shape", () => {
    expect(RequestQCSamplingStandardCreateSchema.safeParse({ idempotency_key: KEY }).success).toBe(false);
    expect(RequestQCSamplingStandardCreateLegacySchema.safeParse({ idempotency_key: KEY }).success).toBe(true);
    expect(RequestQCSamplingStandardCreateLegacySchema.safeParse({ idempotency_key: KEY, name: "x" }).success).toBe(false);
    expect(RequestQCSamplingStandardCreateLegacySchema.safeParse({ idempotency_key: "not-a-uuid" }).success).toBe(false);
  });

  test("T4 BR20: the old save body (effective_from, no name) parses only as the legacy shape", () => {
    const { name: _name, ...newBody } = saveBody();
    const oldBody = { ...newBody, aql: 3, effective_from: "2026-12-10" };
    expect(RequestQCSamplingStandardSaveSchema.safeParse(oldBody).success).toBe(false);
    expect(RequestQCSamplingStandardSaveLegacySchema.safeParse(oldBody).success).toBe(true);
    expect(RequestQCSamplingStandardSaveLegacySchema.safeParse(saveBody()).success).toBe(false);
  });
});

describe("list query", () => {
  test("T6.8 page, take (zListTake, ADR 0026), the list window, and status with ARCHIVED (AC26)", () => {
    const query = (input: Record<string, unknown>) => QueryQCSamplingStandardSchema.safeParse(input);
    expect(query({ page: "0" }).success).toBe(false);
    expect(query({ take: "0" }).success).toBe(false);
    expect(query({ take: "501" }).success).toBe(false);
    expect(query({ take: "500" }).success).toBe(true);
    expect(QueryQCSamplingStandardSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(query({ page: "101", take: "100" }).success).toBe(false);
    expect(query({ page: "100", take: "100" }).success).toBe(true);
    expect(query({ status: "ARCHIVED" }).success).toBe(true);
    expect(query({ status: "ACTIVE" }).success).toBe(false);
    expect(QueryQCSamplingStandardSchema.parse({ status: "DRAFT", take: "1" })).toEqual({ status: "DRAFT", page: 1, take: 1 });
  });

  test("T4 search: part of the name, trimmed, at most 100 characters; empty means no search", () => {
    expect(QueryQCSamplingStandardSchema.parse({ search: "  kritis " }).search).toBe("kritis");
    expect(QueryQCSamplingStandardSchema.parse({ search: "   " })).toEqual({ page: 1, take: 25 });
    expect(QueryQCSamplingStandardSchema.parse({ search: "a".repeat(100) }).search).toHaveLength(100);
    expect(QueryQCSamplingStandardSchema.safeParse({ search: "a".repeat(101) }).success).toBe(false);
  });

  test("T4 iso-matrix query: one of the six AQL values from the URL", () => {
    expect(QueryQCSamplingStandardIsoMatrixSchema.parse({ aql: "0.65" })).toEqual({ aql: 0.65 });
    expect(QueryQCSamplingStandardIsoMatrixSchema.parse({ aql: "4.0" })).toEqual({ aql: 4 });
    for (const aql of ["3", "0", "", "abc", "4,0"]) expect(QueryQCSamplingStandardIsoMatrixSchema.safeParse({ aql }).success).toBe(false);
    expect(QueryQCSamplingStandardIsoMatrixSchema.safeParse({}).success).toBe(false);
  });
});

describe("write inputs", () => {
  test("T6.9 a UUID idempotency_key on every write; expected_version on save, publish, and delete", () => {
    const notUuid = "not-a-uuid";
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

  test.each([
    ["set-default", RequestQCSamplingStandardSetDefaultSchema],
    ["archive", RequestQCSamplingStandardArchiveSchema],
    ["restore", RequestQCSamplingStandardRestoreSchema],
    ["set-special-default (special-test BR6)", RequestQCSamplingStandardSetSpecialDefaultSchema],
  ] as const)("T4 %s body: expected_version and a UUID idempotency_key, nothing else (S11, D12)", (_name, schema) => {
    expect(schema.safeParse({ expected_version: 3, idempotency_key: KEY }).success).toBe(true);
    expect(schema.safeParse({ expected_version: 0, idempotency_key: KEY }).success).toBe(false);
    expect(schema.safeParse({ idempotency_key: KEY }).success).toBe(false);
    expect(schema.safeParse({ expected_version: 3 }).success).toBe(false);
    expect(schema.safeParse({ expected_version: 3, idempotency_key: "not-a-uuid" }).success).toBe(false);
    expect(schema.safeParse({ expected_version: 3, idempotency_key: KEY, is_default: true }).success).toBe(false);
    expect(schema.safeParse({ expected_version: 3, idempotency_key: KEY, is_special_default: true }).success).toBe(false);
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

// Shape check of the answers (api.md → Version response).
describe("response shapes", () => {
  const draft = {
    slug: "sampling-standard-draft", name: "Umum AQL 4,0", status: "DRAFT", is_default: false, iso_based: true, version_number: null,
    document_code: "", revision: "", basis: "", aql: 4, default_level: "II", full_inspection_limit: 0,
    effective_from: "2026-12-10", notes: "", version: 1,
    created_by: "kepala.qc@test.local", created_at: "2026-12-05T02:00:00.000Z", published_by: null, published_at: null,
  };
  const isoCells = QCInspectionLevel.map((level) => ({
    level, sample_size: 5, ac: 1, re: 2, iso_sample_size: 5, iso_ac: 1, is_corrected: false,
  }));

  test("a draft with empty texts, a published detail with its matrix, and the page envelope parse", () => {
    expect(ResponseQCSamplingStandardSchema.safeParse({ ...draft, ranges: [] }).success).toBe(true);
    const published = ResponseQCSamplingStandardSchema.parse({
      ...draft, status: "PUBLISHED", version_number: 1, is_default: true, document_code: "IK.QC.01.01", revision: "00",
      published_by: "kepala.qc@test.local", published_at: "2026-12-05T03:00:00.000Z", replayed: false,
      ranges: [{ lot_min: 2, lot_max: null, cells: isoCells }],
    });
    expect(published.published_at).toBeInstanceOf(Date);
    expect(published.ranges[0]?.cells).toHaveLength(7);
    expect(ResponseQCSamplingStandardSchema.safeParse(draft).success).toBe(false);
    expect(ResponseQCSamplingStandardListSchema.safeParse({
      items: [draft], total: 1, page: 1, take: 25, query: { page: 1, take: 25 },
    }).success).toBe(true);
  });

  test("T4 the version carries name, is_default, iso_based, and ARCHIVED; is_active is gone", () => {
    for (const field of ["name", "is_default", "iso_based"] as const) {
      const { [field]: _removed, ...without } = draft;
      expect(ResponseQCSamplingStandardListItemSchema.safeParse(without).success).toBe(false);
    }
    expect(ResponseQCSamplingStandardListItemSchema.safeParse({ ...draft, status: "ARCHIVED", version_number: 2 }).success).toBe(true);
    expect(ResponseQCSamplingStandardListItemSchema.shape).not.toHaveProperty("is_active");
    expect(ResponseQCSamplingStandardListItemSchema.parse({ ...draft, is_active: true })).not.toHaveProperty("is_active");
  });

  test("T4 BR5, BR19: a cell carries its ISO values and is_corrected; a legacy version has them empty", () => {
    const corrected = { level: "III", sample_size: 50, ac: 5, re: 6, iso_sample_size: 80, iso_ac: 7, is_corrected: true };
    const legacy = { level: "III", sample_size: 50, ac: 5, re: 6, iso_sample_size: null, iso_ac: null, is_corrected: null };
    const detail = (cells: unknown[]) => ResponseQCSamplingStandardSchema.safeParse({ ...draft, ranges: [{ lot_min: 281, lot_max: 500, cells }] });
    expect(detail([corrected]).success).toBe(true);
    expect(detail([{ ...legacy }]).success).toBe(true);
    // A legacy version keeps an AQL value outside the six (BR19).
    expect(ResponseQCSamplingStandardSchema.safeParse({ ...draft, iso_based: false, aql: 3, ranges: [{ lot_min: 2, lot_max: null, cells: [legacy] }] }).success).toBe(true);
    const { is_corrected: _mark, ...withoutMark } = corrected;
    expect(detail([withoutMark]).success).toBe(false);
  });

  test("special-test T6 (BR6, H06): is_special_default and special_default_slug are optional; an older answer still parses", () => {
    expect(ResponseQCSamplingStandardListItemSchema.parse({ ...draft, is_special_default: true }).is_special_default).toBe(true);
    expect(ResponseQCSamplingStandardListItemSchema.safeParse({ ...draft, is_special_default: "yes" }).success).toBe(false);
    const older = ResponseQCSamplingStandardSchema.parse({ ...draft, ranges: [] });
    expect(older.is_special_default).toBeUndefined();
    expect(older.special_default_slug).toBeUndefined();
    const marked = ResponseQCSamplingStandardSchema.parse({ ...draft, ranges: [], is_special_default: false, special_default_slug: "sampling-standard-v2" });
    expect(marked.special_default_slug).toBe("sampling-standard-v2");
    expect(ResponseQCSamplingStandardSchema.parse({ ...draft, ranges: [], special_default_slug: null }).special_default_slug).toBeNull();
    expect(ResponseQCSamplingStandardSchema.safeParse({ ...draft, ranges: [], special_default_slug: 7 }).success).toBe(false);
  });

  test("T4 iso-matrix answer: the 15 ISO ranges of one AQL value, n, Ac, and Re per cell", () => {
    const matrix = { aql: 1, ranges: [{ lot_min: 501, lot_max: 1200, cells: QCInspectionLevel.map((level) => ({ level, sample_size: 80, ac: 2, re: 3 })) }] };
    expect(ResponseQCSamplingIsoMatrixSchema.safeParse(matrix).success).toBe(true);
    expect(ResponseQCSamplingIsoMatrixSchema.safeParse({ ...matrix, aql: 3 }).success).toBe(false);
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
