import { afterAll, beforeAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import pg, { type Client } from "pg";
import prisma from "../../../config/prisma.js";
import { jakartaToday, type QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import { readActiveSamplingStandard } from "../../../modules/application/qc/internal/sampling-standard.shared.js";
import { SAMPLING_TEMPLATE } from "../../../modules/application/qc/internal/sampling-template.shared.js";
import type { ResponseQCSamplingStandardDTO } from "../../../modules/application/qc/sampling-standard/sampling-standard.schema.js";
import * as service from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    ALL_LEVELS,
    backendPidOf,
    commitLargestPageFixture,
    commitPublishedSeries,
    commitTemplateDraft,
    commitTemplateVersion,
    connectTestClient,
    contiguousBounds,
    isRowLockWait,
    publishUpdate,
    samplingState,
    saveInputFrom,
    sql,
    templateRanges,
    waitForLockWait,
    withCell,
    type MatrixRange,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.service.test.ts
// Cases T11.1 to T11.15 and T11.20 of docs/plans/2026-12-04-qc-sampling-standard.md: list, detail, create, save,
// delete, the active version reader, and the held-lock races of create and delete (plan N3). The F1 cases of the CODE
// review be r1 interleave a write between two statements of a read. The idempotency cases T11.16 to T11.19 are in
// sampling-standard.idempotency.test.ts.
// The preload reset runs once per bun test run (L477), and a published version has no scoped delete (AB1). So each
// case starts from cleanupQcRows(), the QC-wide cleanup that truncates the sampling tables, and the file ends with it.

const MANAGER: QCActor = { id: TEST_SUPERADMIN_ID, email: "qc-sampling-manager@test.local", perms: [], is_system: false };
const OTHER_MANAGER: QCActor = { id: TEST_STAFF_ID, email: "qc-sampling-other@test.local", perms: [], is_system: false };

let observer: Client;
let holder: Client;
let holderPid: number;

beforeAll(async () => {
    observer = await connectTestClient();
    holder = await connectTestClient();
    // A held lock that is never released ends here with 57014, never as a hung test.
    await holder.query(sql`SET statement_timeout = '20s'`);
    holderPid = await backendPidOf(holder);
});

beforeEach(async () => {
    await holder.query(sql`ROLLBACK`);
    await cleanupQcRows();
});

afterAll(async () => {
    await holder.query(sql`ROLLBACK`);
    await holder.end();
    await observer.end();
    await cleanupQcRows();
});

const newKey = (): string => crypto.randomUUID();
const createDraft = (actor: QCActor = MANAGER) => service.create({ idempotency_key: newKey() }, actor);

/** The answer form of a stored matrix: every cell carries Re = Ac + 1 (BR1). */
const withRe = (ranges: readonly MatrixRange[]) =>
    ranges.map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map((cell) => ({ ...cell, re: cell.ac + 1 })) }));

const countOf = async (query: ReturnType<typeof sql>): Promise<number> => {
    const { rows } = await observer.query<{ total: number }>(query);
    return rows[0]!.total;
};
const draftCount = () => countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standards" WHERE "status" = 'DRAFT'`);
const rangeIdsOf = async (slug: string): Promise<string[]> => {
    const { rows } = await observer.query<{ id: string }>(sql`
        SELECT r."id" FROM "qc_sampling_ranges" r JOIN "qc_sampling_standards" s ON s."id" = r."standard_id"
         WHERE s."slug" = ${slug} ORDER BY r."id"`);
    return rows.map((row) => row.id);
};
const matrixCountsOf = async (slug: string): Promise<{ ranges: number; cells: number }> => {
    const { rows } = await observer.query<{ ranges: number; cells: number }>(sql`
        SELECT (SELECT count(*)::int FROM "qc_sampling_ranges" r WHERE r."standard_id" = s."id") AS "ranges",
               (SELECT count(*)::int FROM "qc_sampling_cells" c JOIN "qc_sampling_ranges" r ON r."id" = c."range_id"
                 WHERE r."standard_id" = s."id") AS "cells"
          FROM "qc_sampling_standards" s WHERE s."slug" = ${slug}`);
    return rows[0] ?? { ranges: 0, cells: 0 };
};

/** Resolves a running service call to its answer or its refusal, so a wait never leaves a rejection unhandled. */
const settle = <T>(pending: Promise<T>): Promise<{ value: T } | { error: unknown }> =>
    pending.then((value) => ({ value }), (error: unknown) => ({ error }));
type Settled<T> = { value: T } | { error: unknown };

/** Runs `work` with the clock frozen at `instant`, so "today in Asia/Jakarta" is fixed; the clock runs again after it (as T12). */
const atInstant = async <T>(instant: string, work: () => Promise<T>): Promise<T> => {
    setSystemTime(new Date(instant));
    try {
        return await work();
    } finally {
        setSystemTime();
    }
};

// ─── T11.1 to T11.3: create ──────────────────────────────────────────────────

describe("T11.1 create without a version (AC1, BR15)", () => {
    test("T11.1 the draft holds the 15 ranges and 105 cells of the template; the cell 3.201–10.000 × III is n 315, Ac 21, Re 22", async () => {
        const draft = await createDraft();

        expect(draft.status).toBe("DRAFT");
        expect(draft.replayed).toBe(false);
        expect(draft.ranges).toHaveLength(15);
        expect(draft.ranges.flatMap((range) => range.cells)).toHaveLength(105);
        expect(draft.ranges).toEqual(withRe(templateRanges()));
        const cell = draft.ranges.find((range) => range.lot_min === 3201)?.cells.find((candidate) => candidate.level === "III");
        expect(cell).toEqual({ level: "III", sample_size: 315, ac: 21, re: 22 });
    });

    test("T11.1 the draft holds the defaults of T10.5: AQL 4, the basis text, Level II, limit 0, an empty document code and revision", async () => {
        const draft = await createDraft();

        expect({
            document_code: draft.document_code, revision: draft.revision, basis: draft.basis, aql: draft.aql,
            default_level: draft.default_level, full_inspection_limit: draft.full_inspection_limit, notes: draft.notes,
        }).toEqual({
            document_code: "", revision: "", basis: SAMPLING_TEMPLATE.basis, aql: 4,
            default_level: "II", full_inspection_limit: 0, notes: "",
        });
        expect(draft.version_number).toBeNull();
        expect(draft.is_active).toBe(false);
        expect(draft.version).toBe(1);
        expect(draft.created_by).toBe(MANAGER.email);
        expect(draft.published_by).toBeNull();
        expect(draft.published_at).toBeNull();
    });

    test("T11.1 the effective date of the draft is today in Asia/Jakarta, and the detail returns the stored draft", async () => {
        const before = jakartaToday();
        const draft = await createDraft();
        const after = jakartaToday();

        expect([before, after]).toContain(draft.effective_from);
        const { replayed: _replayed, ...stored } = draft;
        expect(await service.detail(draft.slug)).toEqual(stored);
    });
});

const ACTIVE_HEADER = {
    document_code: "IK.QC.01.01", revision: "07", basis: "Dasar versi aktif", aql: "2.500",
    default_level: "III", full_inspection_limit: 3, notes: "Catatan versi aktif",
} as const;
const settingsOf = (version: ResponseQCSamplingStandardDTO) => ({
    document_code: version.document_code, revision: version.revision, basis: version.basis, aql: version.aql,
    default_level: version.default_level, full_inspection_limit: version.full_inspection_limit, notes: version.notes,
});
// 17:30 UTC on 2026-12-05 is 00:30 on 2026-12-06 in Asia/Jakarta (UTC+7): the UTC date and the Jakarta date differ (as T12.2).
const JAKARTA_AFTER_MIDNIGHT = "2026-12-05T17:30:00.000Z";
const JAKARTA_TODAY = "2026-12-06";

describe("T11.2 create with an active version (AC3)", () => {
    test("T11.2 the draft copies the 105 cells of the active version, its changed cell included", async () => {
        const activeRanges = withCell(templateRanges(), 281, "III", { sample_size: 60, ac: 6 });
        await commitTemplateVersion(observer, 1, { ...ACTIVE_HEADER, ranges: activeRanges });

        const draft = await createDraft();

        expect(draft.ranges.flatMap((range) => range.cells)).toHaveLength(105);
        expect(draft.ranges).toEqual(withRe(activeRanges));
    });

    test("T11.2 the draft copies the settings of the active version: document code, revision, basis, AQL, level, limit, notes", async () => {
        await commitTemplateVersion(observer, 1, ACTIVE_HEADER);

        const draft = await createDraft();

        expect(settingsOf(draft)).toEqual({ ...ACTIVE_HEADER, aql: 2.5 });
        expect(draft.status).toBe("DRAFT");
        expect(draft.version_number).toBeNull();
    });

    test("T11.2 the draft takes today in Asia/Jakarta as its effective date, not the date of the active version (F7)", async () => {
        await commitTemplateVersion(observer, 1, { ...ACTIVE_HEADER, effective_from: "2026-07-13" });

        const draft = await atInstant(JAKARTA_AFTER_MIDNIGHT, () => createDraft());

        expect(settingsOf(draft)).toEqual({ ...ACTIVE_HEADER, aql: 2.5 });
        expect(draft.effective_from).toBe(JAKARTA_TODAY);
    });
});

describe("T11.3 create without an active version (BR15, flow.md → Status lifecycle)", () => {
    test("T11.3 with published versions that start later, the draft copies the latest published version (the highest number)", async () => {
        // Opposite order (L464): version 1 starts after version 2, so a copy by date would take version 1.
        await commitTemplateVersion(observer, 1, { effective_from: "2099-03-01", document_code: "V-1" });
        const latestRanges = withCell(templateRanges(), 16, "III", { sample_size: 20, ac: 1 });
        await commitTemplateVersion(observer, 2, { ...ACTIVE_HEADER, document_code: "V-2", effective_from: "2099-02-01", ranges: latestRanges });

        const draft = await createDraft();

        expect(settingsOf(draft)).toEqual({ ...ACTIVE_HEADER, document_code: "V-2", aql: 2.5 });
        expect(draft.ranges).toEqual(withRe(latestRanges));
    });

    test("T11.3 the copy of the latest published version takes today in Asia/Jakarta as its effective date, not the date of its source (F7)", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2099-03-01", document_code: "V-1" });
        await commitTemplateVersion(observer, 2, { ...ACTIVE_HEADER, document_code: "V-2", effective_from: "2099-02-01" });

        const draft = await atInstant(JAKARTA_AFTER_MIDNIGHT, () => createDraft());

        expect(draft.document_code).toBe("V-2");
        expect(draft.effective_from).toBe(JAKARTA_TODAY);
    });
});

// ─── T11.4, T11.5, T11.20: list and detail ───────────────────────────────────

const listAll = (status?: "DRAFT" | "PUBLISHED") => service.list({ page: 1, take: 500, ...(status && { status }) });

describe("T11.4 list (AC24, AC27)", () => {
    test("T11.4 the draft comes first, then the versions by number, newest first", async () => {
        // Opposite orders (L464): the effective dates and the creation order run against the numbers, and the
        // draft is the oldest row. A version passes through the one draft, so the draft is committed last.
        await commitTemplateVersion(observer, 3, { effective_from: "2026-01-01" });
        await commitTemplateVersion(observer, 1, { effective_from: "2026-03-01" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-02-01" });
        const draft = await commitTemplateDraft(observer);
        await observer.query(sql`UPDATE "qc_sampling_standards" SET "created_at" = TIMESTAMP '2020-01-01 00:00:00' WHERE "id" = ${draft.id}`);

        const page = await listAll();

        expect(page.items.map((item) => [item.status, item.version_number])).toEqual([["DRAFT", null], ["PUBLISHED", 3], ["PUBLISHED", 2], ["PUBLISHED", 1]]);
        expect(page.total).toBe(4);
    });

    test("T11.4 is_active marks one row only: the version with the latest effective date on or before today, never the draft", async () => {
        await commitTemplateVersion(observer, 3, { effective_from: "2026-01-01" });
        await commitTemplateVersion(observer, 1, { effective_from: "2026-03-01" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-02-01" });
        await commitTemplateDraft(observer, { effective_from: "2026-01-01" });

        const page = await listAll();

        expect(page.items.filter((item) => item.is_active).map((item) => item.version_number)).toEqual([1]);
    });

    test("T11.4 26 rows give 25 on page 1 (the draft, then versions 25 to 2) and version 1 on page 2", async () => {
        await commitPublishedSeries(observer, 25);
        await commitTemplateDraft(observer);

        const first = await service.list({ page: 1, take: 25 });
        const second = await service.list({ page: 2, take: 25 });

        expect(first.items.map((item) => item.version_number)).toEqual([null, ...Array.from({ length: 24 }, (_, index) => 25 - index)]);
        expect(second.items.map((item) => item.version_number)).toEqual([1]);
        expect([first.total, second.total]).toEqual([26, 26]);
        expect([first.page, first.take, second.page, second.take]).toEqual([1, 25, 2, 25]);
    });

    test("T11.4 the status filter DRAFT gives the draft alone", async () => {
        await commitPublishedSeries(observer, 3);
        const draft = await commitTemplateDraft(observer);

        const page = await service.list({ page: 1, take: 25, status: "DRAFT" });

        expect(page.items.map((item) => item.slug)).toEqual([draft.slug]);
        expect(page.total).toBe(1);
    });
});

/** The SQL text of a driver call: a text, or a query config with `text`. */
const statementText = (query: unknown): string => {
    if (typeof query === "string") return query;
    return typeof query === "object" && query !== null && "text" in query && typeof query.text === "string" ? query.text : "";
};
/** A Prisma read of the table: Prisma writes `FROM "public"."<table>"`. */
const readsFrom = (text: string, table: string): boolean => new RegExp(`FROM\\s+"public"\\."${table}"`).test(text);

/** Counts the statements that reach the driver while `run` works, and keeps their SQL text (N11, L456). */
const traceStatements = async <T>(run: () => Promise<T>): Promise<{ result: T; statements: string[] }> => {
    const spy = spyOn(pg.Client.prototype, "query");
    spy.mockClear();
    try {
        const result = await run();
        const statements = spy.mock.calls.map(([query]) => statementText(query));
        return { result, statements };
    } finally {
        spy.mockRestore();
    }
};
const readsOf = (statements: readonly string[], table: string): number =>
    statements.filter((text) => readsFrom(text, table)).length;

/** A matrix of `count` contiguous ranges from lot 2, each with seven valid cells. */
const rangesOf = (count: number): MatrixRange[] =>
    contiguousBounds(count).map(([lotMin, lotMax]) => ({ lot_min: lotMin, lot_max: lotMax, cells: ALL_LEVELS.map((level) => ({ level, sample_size: 2, ac: 0 })) }));

describe("T11.5 no N+1 (N11, D09, T09)", () => {
    test("T11.5 the list sends an equal statement count for 1 row and for 26 rows, and never reads a range or a cell", async () => {
        await commitPublishedSeries(observer, 1);
        const small = await traceStatements(() => listAll());
        await cleanupQcRows();
        await commitPublishedSeries(observer, 25);
        await commitTemplateDraft(observer);
        const large = await traceStatements(() => listAll());

        expect(small.result.items.filter((item) => item.status === "PUBLISHED")).toHaveLength(1);
        expect(large.result.items.filter((item) => item.status === "DRAFT")).toHaveLength(1);
        expect(large.result.items.filter((item) => item.status === "PUBLISHED")).toHaveLength(25);
        expect(small.statements.length).toBeGreaterThan(0);
        expect(large.statements.length).toBe(small.statements.length);
        expect(readsOf(large.statements, "qc_sampling_standards")).toBe(readsOf(small.statements, "qc_sampling_standards"));
        expect(readsOf(large.statements, "qc_sampling_ranges") + readsOf(large.statements, "qc_sampling_cells")).toBe(0);
    });

    test("T11.5 the detail sends an equal statement count for 1 range and for 50 ranges: one read of the ranges and one of the cells", async () => {
        const one = await commitTemplateDraft(observer, { ranges: rangesOf(1) });
        const small = await traceStatements(() => service.detail(one.slug));
        await cleanupQcRows();
        const fifty = await commitTemplateDraft(observer, { ranges: rangesOf(50) });
        const large = await traceStatements(() => service.detail(fifty.slug));

        expect(small.result.ranges).toHaveLength(1);
        expect(large.result.ranges).toHaveLength(50);
        expect(large.result.ranges.flatMap((range) => range.cells)).toHaveLength(350);
        expect(small.statements.length).toBeGreaterThan(0);
        expect(large.statements.length).toBe(small.statements.length);
        expect([readsOf(large.statements, "qc_sampling_ranges"), readsOf(large.statements, "qc_sampling_cells")]).toEqual([1, 1]);
    });
});

describe("T11.20 largest page (AC27, ADR 0026 §3)", () => {
    test("T11.20 one draft and 499 published versions: take 500 returns 500 rows in the fixed order, and total is 500", async () => {
        await commitLargestPageFixture(observer);

        const page = await service.list({ page: 1, take: 500 });

        expect(page.items).toHaveLength(500);
        expect(page.total).toBe(500);
        expect(page.items.map((item) => item.version_number)).toEqual([null, ...Array.from({ length: 499 }, (_, index) => 499 - index)]);
    });
});

// ─── T11.6, T11.7: one draft ─────────────────────────────────────────────────

describe("T11.6 second draft (AC4, BR3)", () => {
    test("T11.6 a create while a draft exists answers 409 SAMPLING_STANDARD_DRAFT_EXISTS, and one draft stays", async () => {
        const first = await createDraft();

        await expect(createDraft()).rejects.toMatchObject({ statusCode: 409, code: "SAMPLING_STANDARD_DRAFT_EXISTS" });

        expect(await draftCount()).toBe(1);
        expect((await service.detail(first.slug)).status).toBe("DRAFT");
    });
});

describe("T11.7 two parallel creates with two keys (AB3)", () => {
    test("T11.7 one draft is created; the other create answers 409 SAMPLING_STANDARD_DRAFT_EXISTS", async () => {
        const results = await Promise.allSettled([createDraft(), createDraft(OTHER_MANAGER)]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(refused).toHaveLength(1);
        expect(refused[0]!.reason).toMatchObject({ statusCode: 409, code: "SAMPLING_STANDARD_DRAFT_EXISTS" });
        expect(await draftCount()).toBe(1);
    });
});

// ─── T11.8 to T11.12: save, delete, unknown slug ─────────────────────────────

const AC5_RANGES = (draft: ResponseQCSamplingStandardDTO) =>
    saveInputFrom(draft).ranges.map((range) => ({
        ...range,
        cells: range.cells.map((cell) => (range.lot_min === 281 && cell.level === "III" ? { level: "III" as const, sample_size: 50, ac: 5 } : cell)),
    }));

describe("T11.8 save (AC5, BR4)", () => {
    test("T11.8 the cell 281–500 × III becomes n 50, Ac 5, and the answer has Re 6", async () => {
        const draft = await createDraft();

        const saved = await service.save(draft.slug, saveInputFrom(draft, { ranges: AC5_RANGES(draft) }), MANAGER);

        expect(saved.ranges.find((range) => range.lot_min === 281)?.cells.find((cell) => cell.level === "III")).toEqual({ level: "III", sample_size: 50, ac: 5, re: 6 });
        expect((await service.detail(draft.slug)).ranges.find((range) => range.lot_min === 281)?.cells.find((cell) => cell.level === "III"))
            .toEqual({ level: "III", sample_size: 50, ac: 5, re: 6 });
    });

    test("T11.8 version rises by 1", async () => {
        const draft = await createDraft();

        const saved = await service.save(draft.slug, saveInputFrom(draft, { notes: "Simpan pertama" }), MANAGER);

        expect(saved.version).toBe(draft.version + 1);
        expect(saved.replayed).toBe(false);
        expect((await service.detail(draft.slug)).version).toBe(draft.version + 1);
    });

    test("T11.8 the ranges and cells are replaced whole: new rows, exactly the ranges of the request", async () => {
        const draft = await createDraft();
        const oldRangeIds = await rangeIdsOf(draft.slug);
        // Three ranges with new bounds: 2–20, 21–99, 100 and up.
        const ranges = [[2, 20], [21, 99], [100, null]].map(([lotMin, lotMax]) => ({
            lot_min: lotMin!, lot_max: lotMax ?? null, cells: ALL_LEVELS.map((level) => ({ level, sample_size: 5, ac: 1 })),
        }));

        const saved = await service.save(draft.slug, saveInputFrom(draft, { ranges }), MANAGER);

        expect(saved.ranges).toEqual(withRe(ranges));
        expect(await matrixCountsOf(draft.slug)).toEqual({ ranges: 3, cells: 21 });
        const newRangeIds = await rangeIdsOf(draft.slug);
        expect(newRangeIds.filter((id) => oldRangeIds.includes(id))).toEqual([]);
        expect((await service.detail(draft.slug)).ranges).toEqual(withRe(ranges));
    });
});

describe("T11.9 save or delete of a published version (AC2, AB1)", () => {
    test("T11.9 a save of a published version answers 409 SAMPLING_STANDARD_PUBLISHED and stores nothing", async () => {
        const published = await commitTemplateVersion(observer, 1);
        const version = await service.detail(published.slug);
        const before = await samplingState(observer);

        await expect(service.save(published.slug, saveInputFrom(version, { notes: "Ubah terbit" }), MANAGER))
            .rejects.toMatchObject({ statusCode: 409, code: "SAMPLING_STANDARD_PUBLISHED" });

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11.9 a delete of a published version answers 409 SAMPLING_STANDARD_PUBLISHED and stores nothing", async () => {
        const published = await commitTemplateVersion(observer, 1);
        const version = await service.detail(published.slug);
        const before = await samplingState(observer);

        await expect(service.remove(published.slug, { expected_version: version.version, idempotency_key: newKey() }, MANAGER))
            .rejects.toMatchObject({ statusCode: 409, code: "SAMPLING_STANDARD_PUBLISHED" });

        expect(await samplingState(observer)).toBe(before);
    });
});

describe("T11.10 stale save (AB7, D12)", () => {
    test("T11.10 a save with an old expected_version answers 409 STALE_VERSION and stores nothing", async () => {
        const draft = await createDraft();
        await service.save(draft.slug, saveInputFrom(draft, { notes: "Sesi A" }), MANAGER);
        const before = await samplingState(observer);

        await expect(service.save(draft.slug, saveInputFrom(draft, { notes: "Sesi B" }), OTHER_MANAGER))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await samplingState(observer)).toBe(before);
    });
});

describe("T11.11 delete (AC6, BR4)", () => {
    test("T11.11 the draft, its ranges, and its cells are gone", async () => {
        const draft = await createDraft();
        const rangeIds = await rangeIdsOf(draft.slug);

        const deleted = await service.remove(draft.slug, { expected_version: draft.version, idempotency_key: newKey() }, MANAGER);

        expect(deleted.slug).toBe(draft.slug);
        expect(deleted.replayed).toBe(false);
        expect(await countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standards" WHERE "slug" = ${draft.slug}`)).toBe(0);
        expect(await countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_ranges" WHERE "id" = ANY(${rangeIds}::uuid[])`)).toBe(0);
        expect(await countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_cells" WHERE "range_id" = ANY(${rangeIds}::uuid[])`)).toBe(0);
    });

    test("T11.11 after the delete a new create passes", async () => {
        const draft = await createDraft();
        await service.remove(draft.slug, { expected_version: draft.version, idempotency_key: newKey() }, MANAGER);

        const next = await createDraft();

        expect(next.slug).not.toBe(draft.slug);
        expect(next.status).toBe("DRAFT");
        expect(await draftCount()).toBe(1);
    });
});

describe("T11.12 unknown slug", () => {
    const UNKNOWN = "qcs-unknown-slug";
    const NOT_FOUND = { statusCode: 404, code: "SAMPLING_STANDARD_NOT_FOUND" };

    test("T11.12 the detail of an unknown slug answers 404 SAMPLING_STANDARD_NOT_FOUND", async () => {
        await expect(service.detail(UNKNOWN)).rejects.toMatchObject(NOT_FOUND);
    });

    test("T11.12 the save of an unknown slug answers 404 SAMPLING_STANDARD_NOT_FOUND and stores nothing", async () => {
        const draft = await createDraft();
        const before = await samplingState(observer);

        await expect(service.save(UNKNOWN, saveInputFrom(draft), MANAGER)).rejects.toMatchObject(NOT_FOUND);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11.12 the delete of an unknown slug answers 404 SAMPLING_STANDARD_NOT_FOUND and stores nothing", async () => {
        await createDraft();
        const before = await samplingState(observer);

        await expect(service.remove(UNKNOWN, { expected_version: 1, idempotency_key: newKey() }, MANAGER)).rejects.toMatchObject(NOT_FOUND);

        expect(await samplingState(observer)).toBe(before);
    });
});

// ─── T11.13: active version reader ───────────────────────────────────────────

describe("T11.13 active version reader (BR6)", () => {
    const activeOn = async (date: string): Promise<number | null> => (await readActiveSamplingStandard(prisma, date))?.version_number ?? null;

    test("T11.13 2026-12-09 gives version 1 and 2026-12-10 gives version 2 (AC10)", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-12-10" });

        expect(await activeOn("2026-12-09")).toBe(1);
        expect(await activeOn("2026-12-10")).toBe(2);
    });

    test("T11.13 two versions of 2026-12-10 give the higher number (AC11)", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-12-10" });
        await commitTemplateVersion(observer, 3, { effective_from: "2026-12-10" });

        expect(await activeOn("2026-12-10")).toBe(3);
    });

    test("T11.13 the latest date wins, not the highest number: version 1 from 2026-12-10 and version 2 from 2026-12-01", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2026-12-10" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-12-01" });

        expect(await activeOn("2026-12-05")).toBe(2);
        expect(await activeOn("2026-12-10")).toBe(1);
    });

    test("T11.13 a date before every effective date gives none", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2026-12-10" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-12-12" });

        expect(await activeOn("2026-12-09")).toBeNull();
    });

    test("T11.13 a draft is never active, also with the earliest effective date", async () => {
        const alone = await commitTemplateDraft(observer, { effective_from: "2026-01-01" });
        expect(await activeOn("2026-12-05")).toBeNull();

        // A version passes through the one draft, so the first draft goes before version 1 is committed.
        await observer.query(sql`DELETE FROM "qc_sampling_standards" WHERE "id" = ${alone.id}`);
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
        await commitTemplateDraft(observer, { effective_from: "2026-12-05" });
        expect(await activeOn("2026-12-05")).toBe(1);
    });

    test("T11.13 the reader returns the matrix of the active version", async () => {
        const ranges = withCell(templateRanges(), 3201, "III", { sample_size: 300, ac: 20 });
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13", ranges });

        const active = await readActiveSamplingStandard(prisma, "2026-12-05");

        expect(active?.ranges.map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map(({ level, sample_size, ac }) => ({ level, sample_size, ac })) })))
            .toEqual(ranges);
    });
});

// ─── T11.14, T11.15: held-lock races (plan N3) ───────────────────────────────

describe("T11.14 create against a held table lock (N3, data.md → Seed)", () => {
    test("T11.14 the create waits for the table lock, then copies version 2 that the holder published meanwhile", async () => {
        await commitTemplateVersion(observer, 1);
        const changedRanges = withCell(templateRanges(), 501, "II", { sample_size: 90, ac: 8 });
        const draft = await commitTemplateDraft(observer, { ranges: changedRanges });
        await holder.query(sql`BEGIN`);
        await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE ROW EXCLUSIVE MODE`);

        const creating = settle(createDraft());
        await waitForLockWait(observer, (wait) => wait.locktype === "relation" && wait.relation === "qc_sampling_standards" && wait.blockers.includes(holderPid),
            "the create waits for the table lock of the holder");
        await holder.query(publishUpdate(draft.id, 2));
        await holder.query(sql`COMMIT`);
        const outcome = await creating;

        if (!("value" in outcome)) throw outcome.error;
        expect(outcome.value.replayed).toBe(false);
        expect(outcome.value.slug).not.toBe(draft.slug);
        expect(outcome.value.ranges).toEqual(withRe(changedRanges));
        expect(await draftCount()).toBe(1);
    });
});

describe("T11.15 delete races save, held lock (AB11, D12)", () => {
    test("T11.15 the delete of row version 4 waits behind the save of version 5, then answers 409 STALE_VERSION; the draft of the save stays", async () => {
        const created = await createDraft();
        await observer.query(sql`UPDATE "qc_sampling_standards" SET "version" = 4 WHERE "slug" = ${created.slug}`);
        const draft = await service.detail(created.slug);
        await holder.query(sql`BEGIN`);
        await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${draft.slug} FOR UPDATE`);

        const saving = settle(service.save(draft.slug, saveInputFrom(draft, { notes: "Simpan sesi B" }), OTHER_MANAGER));
        const saveWait = await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), "the save waits for the row lock");
        const deleting = settle(service.remove(draft.slug, { expected_version: 4, idempotency_key: newKey() }, MANAGER));
        await waitForLockWait(observer, (wait) => wait.pid !== saveWait.pid && isRowLockWait(wait) && wait.blockers.includes(saveWait.pid),
            "the delete waits for the row lock behind the save");
        await holder.query(sql`ROLLBACK`);
        const [saved, deleted] = await Promise.all([saving, deleting]);

        if (!("value" in saved)) throw saved.error;
        expect(saved.value.version).toBe(5);
        expect("error" in deleted && deleted.error).toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        const stored = await service.detail(draft.slug);
        expect({ status: stored.status, version: stored.version, notes: stored.notes }).toEqual({ status: "DRAFT", version: 5, notes: "Simpan sesi B" });
    });
});

// ─── F1: one snapshot per read (CODE review be r1, D12, L389) ────────────────

/** The version row read of a detail or of a list page: it reads FROM qc_sampling_standards and takes the slug. */
const isVersionRowRead = (text: string): boolean => readsFrom(text, "qc_sampling_standards") && text.includes(`"slug"`) && !/count\(/i.test(text);
/** The read of the active id (findActiveSamplingStandardId): it filters on the effective date and takes no slug. */
const isActiveIdRead = (text: string): boolean => readsFrom(text, "qc_sampling_standards") && text.includes(`"effective_from"`) && !text.includes(`"slug"`);
const isRangesRead = (text: string): boolean => readsFrom(text, "qc_sampling_ranges");
const isCellsRead = (text: string): boolean => readsFrom(text, "qc_sampling_cells");
/** The count read of a list page: it counts the rows FROM qc_sampling_standards. */
const isCountRead = (text: string): boolean => readsFrom(text, "qc_sampling_standards") && /count\(/i.test(text);

type DriverCall = (this: pg.Client, ...args: unknown[]) => unknown;
type DriverCallback = (error: unknown, answer: unknown) => void;
/** The place of the write between two statements of a read: after the answer of `after`, before `before` is sent. */
type WritePoint = { after: (text: string) => boolean; before: (text: string) => boolean };

/** The longest wait of a held `before` statement for the answer of `after`: the interleave fails, it never hangs (CODE review be r2, R2-F1). */
const INTERLEAVE_WAIT_MS = 10_000;

/**
 * Runs `read` with a wrapper on the driver call (`pg.Client.prototype.query`, as the trace of T11.5) and commits `write`
 * once between two statements of the read, without a sleep. The first statement that matches `point.before` is held
 * until a statement that matches `point.after` has answered. Then `write` runs through the service on another pool
 * connection to its commit, and only then the held statement is sent. The statements of the write pass through. A
 * pooled statement passes a callback (pg-pool); a statement in a transaction uses the promise form (adapter-pg). The
 * wrapper handles both. When no statement that matches `point.after` answers within INTERLEAVE_WAIT_MS, the held
 * statement is refused with an error that names the pattern, the write never runs, and the helper throws that error.
 * The timer is cleared and the wrapper is restored in `finally`.
 */
const readAcrossWrite = async <R, W>(read: () => Promise<R>, point: WritePoint, write: () => Promise<W>): Promise<{ read: Settled<R>; write: W }> => {
    const original = pg.Client.prototype.query as unknown as DriverCall;
    let markAnswered!: () => void;
    let refuseWait!: (error: Error) => void;
    const answered = new Promise<void>((resolve, reject) => {
        markAnswered = resolve;
        refuseWait = reject;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let written: Promise<Settled<W>> | undefined;
    // Until the write starts, every statement is one of the read: a held `before` statement does not stop the watch for `after`.
    let writing = false;
    const spy = spyOn(pg.Client.prototype, "query").mockImplementation(function (this: pg.Client, ...args: unknown[]): unknown {
        const text = statementText(args[0]);
        const last = args.length - 1;
        const callback = args[last];
        if (written === undefined && point.before(text)) {
            const pattern = point.after.name || String(point.after);
            timer = setTimeout(() => {
                refuseWait(new Error(`the interleave waited ${INTERLEAVE_WAIT_MS} ms for an answer of point.after (${pattern}): no statement of the read matched it`));
            }, INTERLEAVE_WAIT_MS);
            const committed = answered.then(() => {
                clearTimeout(timer);
                writing = true;
                return settle(write());
            });
            written = committed;
            const send = (): unknown => Reflect.apply(original, this, args);
            // On the timeout path `committed` rejects: the held statement gets that error and is never sent.
            if (typeof callback !== "function") return committed.then(send);
            void committed.then(send, (error: unknown) => (callback as DriverCallback)(error, undefined));
            return undefined;
        }
        if (!writing && point.after(text)) {
            if (typeof callback !== "function") return Promise.resolve(Reflect.apply(original, this, args)).finally(markAnswered);
            args[last] = (error: unknown, answer: unknown): void => {
                markAnswered();
                (callback as DriverCallback)(error, answer);
            };
        }
        return Reflect.apply(original, this, args);
    } as never);
    try {
        const outcome = await settle(read());
        if (written === undefined) throw new Error("the write never ran: no statement of the read matched the write point");
        const result = await written;
        if ("error" in result) throw result.error;
        return { read: outcome, write: result.value };
    } finally {
        clearTimeout(timer);
        spy.mockRestore();
    }
};

describe("F1 one snapshot per read (CODE review be r1, BR4, D12)", () => {
    test("F1 a save that commits after the detail read the ranges and before it reads the cells: the answer is the whole old version or the whole new one", async () => {
        const created = await createDraft();
        const before = await service.detail(created.slug);
        const ranges = [[2, 20], [21, 99], [100, null]].map(([lotMin, lotMax]) => ({
            lot_min: lotMin!, lot_max: lotMax ?? null, cells: ALL_LEVELS.map((level) => ({ level, sample_size: 5, ac: 1 })),
        }));

        const { read, write: saved } = await readAcrossWrite(
            () => service.detail(created.slug),
            { after: isRangesRead, before: isCellsRead },
            () => service.save(created.slug, saveInputFrom(before, { notes: "F1 simpan", ranges }), OTHER_MANAGER),
        );

        expect(saved.version).toBe(before.version + 1);
        if (!("value" in read)) throw read.error;
        expect(read.value.ranges.map((range) => range.cells.length)).toEqual(read.value.ranges.map(() => 7));
        const { replayed: _replayed, ...after } = saved;
        expect([before, after]).toContainEqual(read.value);
    });

    test("F1 a delete that commits after the detail read the header and before it reads the ranges: the answer is the whole draft or 404, never a draft without its matrix", async () => {
        const created = await createDraft();
        const stored = await service.detail(created.slug);

        const { read, write: deleted } = await readAcrossWrite(
            () => service.detail(created.slug),
            { after: isVersionRowRead, before: isRangesRead },
            () => service.remove(created.slug, { expected_version: stored.version, idempotency_key: newKey() }, OTHER_MANAGER),
        );

        expect(deleted.slug).toBe(created.slug);
        expect(await countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standards" WHERE "slug" = ${created.slug}`)).toBe(0);
        if ("value" in read) expect(read.value).toEqual(stored);
        else expect(read.error).toMatchObject({ statusCode: 404, code: "SAMPLING_STANDARD_NOT_FOUND" });
    });

    test("F1 a publish that commits between the page read and the active id read of the list: the page and the active mark come from one snapshot", async () => {
        // 03:00 UTC is 10:00 in Asia/Jakarta: today is 2026-12-05 for the draft, the publish, and the list.
        await atInstant("2026-12-05T03:00:00.000Z", async () => {
            await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
            const draft = await commitTemplateDraft(observer, { effective_from: "2026-12-05" });

            const { read, write: published } = await readAcrossWrite(
                () => listAll(),
                { after: isVersionRowRead, before: isActiveIdRead },
                () => service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, OTHER_MANAGER),
            );

            expect({ status: published.status, version_number: published.version_number, is_active: published.is_active })
                .toEqual({ status: "PUBLISHED", version_number: 2, is_active: true });
            if (!("value" in read)) throw read.error;
            type ListMark = [status: string, versionNumber: number | null, isActive: boolean];
            const rows = read.value.items.map((item): ListMark => [item.status, item.version_number, item.is_active]);
            const beforePublish: ListMark[] = [["DRAFT", null, false], ["PUBLISHED", 1, true]];
            const afterPublish: ListMark[] = [["PUBLISHED", 2, true], ["PUBLISHED", 1, false]];
            expect([beforePublish, afterPublish]).toContainEqual(rows);
            expect(read.value.total).toBe(2);
        });
    });

    test("F1 a publish that commits between the page read and the count read of a DRAFT list: the page holds the draft and the total is 1 (one snapshot)", async () => {
        // 03:00 UTC is 10:00 in Asia/Jakarta: today is 2026-12-05 for the draft and the publish (as the case above).
        await atInstant("2026-12-05T03:00:00.000Z", async () => {
            const draft = await commitTemplateDraft(observer, { effective_from: "2026-12-05" });

            const { read, write: published } = await readAcrossWrite(
                () => listAll("DRAFT"),
                { after: isVersionRowRead, before: isCountRead },
                () => service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, OTHER_MANAGER),
            );

            expect({ slug: published.slug, status: published.status, version_number: published.version_number })
                .toEqual({ slug: draft.slug, status: "PUBLISHED", version_number: 1 });
            if (!("value" in read)) throw read.error;
            // The snapshot before the publish: the draft on the page, and a count of 1. A count on a later snapshot gives 0.
            expect(read.value.items.map((item) => [item.slug, item.status])).toEqual([[draft.slug, "DRAFT"]]);
            expect(read.value.total).toBe(1);
        });
    });
});
