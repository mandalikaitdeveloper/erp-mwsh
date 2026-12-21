import { afterAll, beforeAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import pg, { type Client } from "pg";
import prisma from "../../../config/prisma.js";
import { jakartaToday, type QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import { samplingStandardInclude } from "../../../modules/application/qc/internal/sampling-standard.shared.js";
import { samplingIsoMatrix } from "../../../modules/application/qc/internal/sampling-iso.shared.js";
import { SAMPLING_TEMPLATE } from "../../../modules/application/qc/internal/sampling-template.shared.js";
import type { QCSamplingAqlDTO, ResponseQCSamplingStandardDTO } from "../../../modules/application/qc/sampling-standard/sampling-standard.schema.js";
import * as service from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    ALL_LEVELS,
    answerCell,
    answerMatrix,
    backendPidOf,
    commitLargestPageFixture,
    commitPublishedSeries,
    commitTemplateDraft,
    commitTemplateVersion,
    connectTestClient,
    contiguousBounds,
    createInputFor,
    isRowLockWait,
    ISO_BOUNDS,
    matrixOf,
    publishUpdate,
    readsFrom,
    samplingState,
    saveInputFrom,
    sql,
    statementText,
    templateRanges,
    traceStatements,
    waitForLockWait,
    withCell,
    type MatrixRange,
} from "./sampling-standard.fixture.js";

/** The 15 ISO ranges (BR4) with n 5, Ac 1 in every cell: a save body that no ISO cell matches. */
const ISO_RANGES_N5_AC1: MatrixRange[] = ISO_BOUNDS.map(([lotMin, lotMax]) => ({
    lot_min: lotMin, lot_max: lotMax, cells: ALL_LEVELS.map((level) => ({ level, sample_size: 5, ac: 1 })),
}));

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.service.test.ts
// Cases T11.1 to T11.15 and T11.20 of docs/plans/2026-12-04-qc-sampling-standard.md: list, detail, create, save,
// delete, the active version reader, and the held-lock races of create and delete (plan N3). The F1 cases of the CODE
// review be r1 interleave a write between two statements of a read. The idempotency cases T11.16 to T11.19 are in
// sampling-standard.idempotency.test.ts.
// The preload reset runs once per bun test run (L494), and a published version has no scoped delete (AB1). So each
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
const createDraft = (actor: QCActor = MANAGER) => service.create(createInputFor(newKey()), actor);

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
        expect(answerMatrix(draft.ranges)).toEqual(withRe(templateRanges()));
        const cell = draft.ranges.find((range) => range.lot_min === 3201)?.cells.find((candidate) => candidate.level === "III");
        expect(cell && answerCell(cell)).toEqual({ level: "III", sample_size: 315, ac: 21, re: 22 });
    });

    test("T11.1 the draft holds the request and the defaults: its name, AQL 4, Level II, limit 0, iso_based, empty document fields", async () => {
        const input = createInputFor(newKey());
        const draft = await service.create(input, MANAGER);

        expect({
            name: draft.name, document_code: draft.document_code, revision: draft.revision, basis: draft.basis, aql: draft.aql,
            default_level: draft.default_level, full_inspection_limit: draft.full_inspection_limit, notes: draft.notes, iso_based: draft.iso_based,
        }).toEqual({
            name: input.name, document_code: "", revision: "", basis: "", aql: 4,
            default_level: "II", full_inspection_limit: SAMPLING_TEMPLATE.full_inspection_limit, notes: "", iso_based: true,
        });
        expect(draft.version_number).toBeNull();
        expect(draft.is_default).toBe(false);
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

// 17:30 UTC on 2026-12-05 is 00:30 on 2026-12-06 in Asia/Jakarta (UTC+7): the UTC date and the Jakarta date differ (as T12.2).
const JAKARTA_AFTER_MIDNIGHT = "2026-12-05T17:30:00.000Z";
const JAKARTA_TODAY = "2026-12-06";
const NAME_TAKEN = { statusCode: 409, code: "SAMPLING_STANDARD_NAME_TAKEN" };
const PUBLISHED_REFUSAL = { statusCode: 409, code: "SAMPLING_STANDARD_PUBLISHED" };
const VALIDATION = { statusCode: 422, code: "VALIDATION_ERROR" };

/** The ISO matrix of one AQL value in the answer form: n unit, Ac, and Re per cell (BR1, BR4). */
const isoAnswer = (aql: QCSamplingAqlDTO) =>
    samplingIsoMatrix(aql).map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map((cell) => ({ ...cell, re: cell.ac + 1 })) }));

describe("T9 create from name, AQL, and level (AC1, AC7, BR1, BR2, BR4)", () => {
    test("T9 AQL 1,0 and Level III give the ISO cells of AQL 1,0, the request header, and no corrected cell, beside a default with other cells", async () => {
        // A default version with a changed cell and another header: the create copies nothing from it.
        await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0", document_code: "IK.QC.01.01", ranges: withCell(templateRanges(), 281, "III", { sample_size: 60, ac: 6 }) });

        const draft = await service.create({ name: "Kritis AQL 1,0", aql: 1, default_level: "III", idempotency_key: newKey() }, MANAGER);

        expect(answerMatrix(draft.ranges)).toEqual(isoAnswer(1));
        expect({ name: draft.name, aql: draft.aql, default_level: draft.default_level, document_code: draft.document_code, iso_based: draft.iso_based, is_default: draft.is_default })
            .toEqual({ name: "Kritis AQL 1,0", aql: 1, default_level: "III", document_code: "", iso_based: true, is_default: false });
        const cells = draft.ranges.flatMap((range) => range.cells);
        expect(cells.every((cell) => cell.is_corrected === false && cell.iso_sample_size === cell.sample_size && cell.iso_ac === cell.ac)).toBe(true);
        const ac2 = draft.ranges.find((range) => range.lot_min === 501)?.cells.find((cell) => cell.level === "II");
        expect(ac2 && answerCell(ac2)).toEqual({ level: "II", sample_size: 80, ac: 2, re: 3 });
    });

    test("T9 the new version stores its creation date in Asia/Jakarta as effective_from, and a save keeps it", async () => {
        const draft = await atInstant(JAKARTA_AFTER_MIDNIGHT, () => createDraft());

        const saved = await service.save(draft.slug, saveInputFrom(draft, { notes: "disimpan esok hari" }), MANAGER);

        expect(draft.effective_from).toBe(JAKARTA_TODAY);
        expect(saved.effective_from).toBe(JAKARTA_TODAY);
    });

    test("T9 a name that a published version holds, in other case and with outer spaces, answers 409 SAMPLING_STANDARD_NAME_TAKEN; nothing stored (AC7)", async () => {
        await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
        const before = await samplingState(observer);

        await expect(service.create({ name: " umum aql 4,0 ", aql: 4, default_level: "II", idempotency_key: newKey() }, MANAGER)).rejects.toMatchObject(NAME_TAKEN);

        expect(await samplingState(observer)).toBe(before);
    });
});

// ─── T11.4, T11.5, T11.20: list and detail ───────────────────────────────────

const listAll = (status?: "DRAFT" | "PUBLISHED") => service.list({ page: 1, take: 500, ...(status && { status }) });

describe("T11.4 list (AC24, AC27)", () => {
    test("T11.4 the draft comes first, then the default, then the published versions by number newest first, then the archived (AC26)", async () => {
        // Opposite orders (L481): the effective dates and the creation order run against the numbers, the default is
        // the lowest number, the archived version is not the lowest, and the draft is the oldest row.
        await commitTemplateVersion(observer, 1, { effective_from: "2026-04-01" });
        await commitTemplateVersion(observer, 3, { effective_from: "2026-01-01" });
        const archived = await commitTemplateVersion(observer, 2, { effective_from: "2026-02-01" });
        await commitTemplateVersion(observer, 4, { effective_from: "2026-03-01" });
        await observer.query(sql`UPDATE "qc_sampling_standards" SET "status" = 'ARCHIVED' WHERE "id" = ${archived.id}`);
        const draft = await commitTemplateDraft(observer);
        await observer.query(sql`UPDATE "qc_sampling_standards" SET "created_at" = TIMESTAMP '2020-01-01 00:00:00' WHERE "id" = ${draft.id}`);

        const page = await listAll();

        expect(page.items.map((item) => [item.status, item.version_number, item.is_default])).toEqual([
            ["DRAFT", null, false], ["PUBLISHED", 1, true], ["PUBLISHED", 4, false], ["PUBLISHED", 3, false], ["ARCHIVED", 2, false],
        ]);
        expect(page.total).toBe(5);
        expect((await service.list({ page: 1, take: 25, status: "ARCHIVED" })).items.map((item) => item.slug)).toEqual([archived.slug]);
    });

    test("T11.4 search finds a part of the name, case ignored; the exact name, case and outer spaces ignored, comes first (N5)", async () => {
        await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
        await commitTemplateVersion(observer, 2, { name: "Kritis AQL 1,0 Revisi" });
        await commitTemplateVersion(observer, 3, { name: "Kritis AQL 1,0" });
        await commitTemplateVersion(observer, 4, { name: "Kritis AQL 1,0 Lama" });

        const page = await service.list({ page: 1, take: 25, search: "kritis aql 1,0" });
        const window = await service.list({ page: 1, take: 1, search: "  KRITIS aql 1,0 " });

        expect(page.items.map((item) => item.name)).toEqual(["Kritis AQL 1,0", "Kritis AQL 1,0 Lama", "Kritis AQL 1,0 Revisi"]);
        expect(page.total).toBe(3);
        expect(window.items.map((item) => item.name)).toEqual(["Kritis AQL 1,0"]);
        expect((await service.list({ page: 1, take: 25, search: "50%_" })).total).toBe(0);
    });

    test("T11.4 is_default marks one row only: the stored default, never the draft, whatever the effective dates (BR9, BR11)", async () => {
        // Version 3 is published first, so it takes the default mark (publishUpdate); versions 1 and 2 have later dates.
        await commitTemplateVersion(observer, 3, { effective_from: "2026-01-01" });
        await commitTemplateVersion(observer, 1, { effective_from: "2026-03-01" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-02-01" });
        await commitTemplateDraft(observer, { effective_from: "2026-01-01" });

        const page = await listAll();

        expect(page.items.filter((item) => item.is_default).map((item) => item.version_number)).toEqual([3]);
    });

    test("T11.4 26 rows give 25 on page 1 (the draft, the default version 1, then versions 25 to 3) and version 2 on page 2", async () => {
        await commitPublishedSeries(observer, 25);
        await commitTemplateDraft(observer);

        const first = await service.list({ page: 1, take: 25 });
        const second = await service.list({ page: 2, take: 25 });

        expect(first.items.map((item) => item.version_number)).toEqual([null, 1, ...Array.from({ length: 23 }, (_, index) => 25 - index)]);
        expect(second.items.map((item) => item.version_number)).toEqual([2]);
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
        expect(page.items.map((item) => item.version_number)).toEqual([null, 1, ...Array.from({ length: 498 }, (_, index) => 499 - index)]);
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

        expect(answerMatrix(saved.ranges).find((range) => range.lot_min === 281)?.cells.find((cell) => cell.level === "III")).toEqual({ level: "III", sample_size: 50, ac: 5, re: 6 });
        expect(answerMatrix((await service.detail(draft.slug)).ranges).find((range) => range.lot_min === 281)?.cells.find((cell) => cell.level === "III"))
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
        // The 15 ISO ranges (BR4) with new values: n 5, Ac 1 in every cell.
        const ranges = ISO_RANGES_N5_AC1;

        const saved = await service.save(draft.slug, saveInputFrom(draft, { ranges }), MANAGER);

        expect(answerMatrix(saved.ranges)).toEqual(withRe(ranges));
        expect(await matrixCountsOf(draft.slug)).toEqual({ ranges: 15, cells: 105 });
        const newRangeIds = await rangeIdsOf(draft.slug);
        expect(newRangeIds.filter((id) => oldRangeIds.includes(id))).toEqual([]);
        expect(answerMatrix((await service.detail(draft.slug)).ranges)).toEqual(withRe(ranges));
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

// ─── T11.13: default version reader ──────────────────────────────────────────
// Plan 2026-12-09 T11: these cases proved the old BR6 (the latest effective date on or before a day selects the
// version, the higher number on equal dates, none before every date). sampling-standard-simplify BR11 removes that
// rule: the default selects the version and no date does (L234). The reads below select the row with is_default, as the
// plan reads of the Incoming do.

/** The default version with its matrix: the version with is_default (BR9, BR11), or null. */
const readDefaultVersion = () => prisma.qCSamplingStandard.findFirst({ where: { is_default: true }, include: samplingStandardInclude });

describe("T11.13 default version reader (BR9, BR11)", () => {
    const defaultNumber = async (): Promise<number | null> => (await readDefaultVersion())?.version_number ?? null;

    test("T11.13 the first published version is the default, also when a later version has a later effective date", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-12-10" });

        expect(await defaultNumber()).toBe(1);
    });

    test("T11.13 a default version with an effective date in the future is still the default", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2099-12-31" });

        expect(await defaultNumber()).toBe(1);
    });

    test("T11.13 after \"Jadikan Default\" on version 3 the reader gives version 3", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
        await commitTemplateVersion(observer, 2, { effective_from: "2026-12-10" });
        const third = await service.detail((await commitTemplateVersion(observer, 3, { effective_from: "2026-12-10" })).slug);

        await service.setDefault(third.slug, transitionInput(third), MANAGER);

        expect(await defaultNumber()).toBe(3);
    });

    test("T11.13 a draft is never the default: only a draft gives none, and a draft beside version 1 leaves version 1", async () => {
        const alone = await commitTemplateDraft(observer, { effective_from: "2026-01-01" });
        expect(await defaultNumber()).toBeNull();

        // A version passes through the one draft, so the first draft goes before version 1 is committed.
        await observer.query(sql`DELETE FROM "qc_sampling_standards" WHERE "id" = ${alone.id}`);
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
        await commitTemplateDraft(observer, { effective_from: "2026-12-05" });
        expect(await defaultNumber()).toBe(1);
    });

    test("T11.13 the reader returns the matrix of the default version", async () => {
        const ranges = withCell(templateRanges(), 3201, "III", { sample_size: 300, ac: 20 });
        await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13", ranges });

        const found = await readDefaultVersion();

        expect(found?.ranges.map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map(({ level, sample_size, ac }) => ({ level, sample_size, ac })) })))
            .toEqual(ranges);
    });
});

// ─── T11.14, T11.15: held-lock races (plan N3) ───────────────────────────────

describe("T11.14 create against a held table lock (N3, data.md → Seed)", () => {
    test("T11.14 the create waits for the table lock, then builds its ISO matrix, not the matrix of version 2 that the holder published meanwhile", async () => {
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
        expect(answerMatrix(outcome.value.ranges)).toEqual(withRe(templateRanges()));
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
        // Plan 2026-12-09 flow.md → Locks: the save holds the table lock while it waits for the row, so the delete
        // waits for the table lock behind the save.
        await waitForLockWait(observer, (wait) => wait.pid !== saveWait.pid && wait.locktype === "relation" && wait.blockers.includes(saveWait.pid),
            "the delete waits for the table lock behind the save");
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
const isRangesRead = (text: string): boolean => readsFrom(text, "qc_sampling_ranges");
const isCellsRead = (text: string): boolean => readsFrom(text, "qc_sampling_cells");
/** The count read of a list page: it counts the rows FROM qc_sampling_standards, a raw statement since plan 2026-12-09 (N5). */
const isCountRead = (text: string): boolean => /FROM\s+(?:"public"\.)?"?qc_sampling_standards"?(?:\s|$)/.test(text) && /count\(/i.test(text);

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
        const ranges = ISO_RANGES_N5_AC1;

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

    test("F1 a publish that commits between the page read and the count read of the list: the page, its default marks, and the total come from one snapshot", async () => {
        // 03:00 UTC is 10:00 in Asia/Jakarta: today is 2026-12-05 for the draft, the publish, and the list.
        await atInstant("2026-12-05T03:00:00.000Z", async () => {
            await commitTemplateVersion(observer, 1, { effective_from: "2026-07-13" });
            const draft = await commitTemplateDraft(observer, { effective_from: "2026-12-05" });

            const { read, write: published } = await readAcrossWrite(
                () => listAll(),
                { after: isVersionRowRead, before: isCountRead },
                () => service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, OTHER_MANAGER),
            );

            // Version 1 keeps the default mark: only the first publish sets it (BR9).
            expect({ status: published.status, version_number: published.version_number, is_default: published.is_default })
                .toEqual({ status: "PUBLISHED", version_number: 2, is_default: false });
            if (!("value" in read)) throw read.error;
            type ListMark = [status: string, versionNumber: number | null, isDefault: boolean];
            const rows = read.value.items.map((item): ListMark => [item.status, item.version_number, item.is_default]);
            const beforePublish: ListMark[] = [["DRAFT", null, false], ["PUBLISHED", 1, true]];
            const afterPublish: ListMark[] = [["PUBLISHED", 2, false], ["PUBLISHED", 1, true]];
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

// ─── Plan 2026-12-09 T9 (N7): save, legacy versions, default, archive, restore ─

/** A matrix from before plan 2026-12-09 (AC30): three ranges, so the fixture commits it with iso_based false (BR19). */
const LEGACY_RANGES = matrixOf([[2, 8], [9, 500], [501, null]]);
const transitionInput = (version: { version: number }, key = newKey()) => ({ expected_version: version.version, idempotency_key: key });
const NOT_PUBLISHED = { statusCode: 409, code: "SAMPLING_STANDARD_NOT_PUBLISHED" };
const NOT_ARCHIVED = { statusCode: 409, code: "SAMPLING_STANDARD_NOT_ARCHIVED" };
const IS_DEFAULT = { statusCode: 409, code: "SAMPLING_STANDARD_IS_DEFAULT" };
const STALE_REFUSAL = { statusCode: 409, code: "STALE_VERSION" };
const UNKNOWN = { statusCode: 404, code: "SAMPLING_STANDARD_NOT_FOUND" };

const defaultsNow = async (): Promise<Array<{ slug: string; status: string }>> => {
    const { rows } = await observer.query<{ slug: string; status: string }>(sql`
        SELECT "slug", "status"::text AS "status" FROM "qc_sampling_standards" WHERE "is_default" ORDER BY "slug"`);
    return rows;
};
const archiveDirect = (slug: string) => observer.query(sql`UPDATE "qc_sampling_standards" SET "status" = 'ARCHIVED' WHERE "slug" = ${slug}`);

describe("T9 save accepts only the ISO ranges (AC3, AC5, AC30, BR4, BR5, BR19)", () => {
    test("T9 a corrected cell 281–500 × III, n 50 Ac 5, is marked corrected with its ISO values; every other cell is not (AC3)", async () => {
        const draft = await createDraft();

        const saved = await service.save(draft.slug, saveInputFrom(draft, { ranges: AC5_RANGES(draft) }), MANAGER);

        const cells = saved.ranges.flatMap((range) => range.cells.map((cell) => ({ lot_min: range.lot_min, ...cell })));
        expect(cells.filter((cell) => cell.is_corrected)).toEqual([
            { lot_min: 281, level: "III", sample_size: 50, ac: 5, re: 6, iso_sample_size: 80, iso_ac: 7, is_corrected: true },
        ]);
        expect(cells.filter((cell) => cell.is_corrected === false)).toHaveLength(104);
    });

    test("T9 a save with two contiguous ranges answers 422 VALIDATION_ERROR; nothing stored", async () => {
        const draft = await createDraft();
        const before = await samplingState(observer);

        await expect(service.save(draft.slug, saveInputFrom(draft, { ranges: matrixOf([[2, 8], [9, null]]) }), MANAGER)).rejects.toMatchObject(VALIDATION);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T9 a save of the ISO matrix of another AQL value refills the version: AQL 1,0 cells, no corrected cell (AC5)", async () => {
        const draft = await createDraft();
        const corrected = await service.save(draft.slug, saveInputFrom(draft, { ranges: AC5_RANGES(draft) }), MANAGER);
        const refill = isoAnswer(1).map((range) => ({ ...range, cells: range.cells.map(({ level, sample_size, ac }) => ({ level, sample_size, ac })) }));

        const saved = await service.save(corrected.slug, saveInputFrom(corrected, { aql: 1, ranges: refill }), MANAGER);

        expect(saved.aql).toBe(1);
        expect(answerMatrix(saved.ranges)).toEqual(isoAnswer(1));
        expect(saved.ranges.flatMap((range) => range.cells).some((cell) => cell.is_corrected)).toBe(false);
    });

    test("T9 a save with the name of another version answers 409 SAMPLING_STANDARD_NAME_TAKEN; nothing stored (AC7)", async () => {
        await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
        const draft = await createDraft();
        const before = await samplingState(observer);

        await expect(service.save(draft.slug, saveInputFrom(draft, { name: "UMUM AQL 4,0" }), MANAGER)).rejects.toMatchObject(NAME_TAKEN);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T9 a legacy draft saved without a refill answers 422 VALIDATION_ERROR; nothing stored (AC30)", async () => {
        const legacy = await commitTemplateDraft(observer, { name: "Draft", aql: "1.000", ranges: LEGACY_RANGES });
        const stored = await service.detail(legacy.slug);
        const before = await samplingState(observer);

        await expect(service.save(legacy.slug, saveInputFrom(stored), MANAGER)).rejects.toMatchObject(VALIDATION);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T9 a legacy draft refilled with the ISO matrix of AQL 1,0 is saved; it stays legacy, without ISO fields (BR19)", async () => {
        const legacy = await commitTemplateDraft(observer, { name: "Draft", aql: "1.000", ranges: LEGACY_RANGES });
        const stored = await service.detail(legacy.slug);
        const refill = isoAnswer(1).map((range) => ({ ...range, cells: range.cells.map(({ level, sample_size, ac }) => ({ level, sample_size, ac })) }));

        const saved = await service.save(legacy.slug, saveInputFrom(stored, { aql: 1, ranges: refill }), MANAGER);

        expect(saved.iso_based).toBe(false);
        expect(answerMatrix(saved.ranges)).toEqual(isoAnswer(1));
        expect(saved.ranges.flatMap((range) => range.cells).every((cell) => cell.is_corrected === null && cell.iso_sample_size === null && cell.iso_ac === null)).toBe(true);
    });
});

// ─── CODE be review r1 F1: a legacy draft takes only the exact ISO cells (AC30, BR19) ─────
// A legacy draft has no "Dikoreksi" mark, so its save needs n unit and Ac of every range and level to equal the ISO
// cells of the AQL value of the save. The 15 ISO ranges alone are no proof of a refill.

/** The ISO matrix of `aql` in the save form, from the ISO calculation of the service. */
const isoSaveRanges = (aql: QCSamplingAqlDTO): MatrixRange[] =>
    samplingIsoMatrix(aql).map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map((cell) => ({ ...cell })) }));

describe("F1 a legacy draft is saved only with the exact ISO cells of its AQL value (AC30, BR19)", () => {
    type LegacyCase = [label: string, stored: { aql: string; ranges: readonly MatrixRange[] }, save: { name?: string; aql: QCSamplingAqlDTO }];
    const OLD_CELL_CASES: LegacyCase[] = [
        ["AQL 4,0 → 1,0 with the old AQL 4,0 cells (501–1.200 × II keeps Ac 7)", { aql: "4.000", ranges: templateRanges() }, { aql: 1 }],
        ["a new name, the 15 ISO ranges, and old cells of n 2 Ac 0", { aql: "1.000", ranges: matrixOf(ISO_BOUNDS) }, { name: "Draft baru", aql: 1 }],
    ];

    test.each(OLD_CELL_CASES)("F1 a legacy draft with ISO ranges saved with %s answers 422 VALIDATION_ERROR on ranges; nothing stored", async (_label, stored, save) => {
        const legacy = await commitTemplateDraft(observer, { name: "Draft", aql: stored.aql, ranges: stored.ranges, iso_based: false });
        const draft = await service.detail(legacy.slug);
        const before = await samplingState(observer);

        const refusal = service.save(legacy.slug, saveInputFrom(draft, save), MANAGER);

        await expect(refusal).rejects.toMatchObject({ ...VALIDATION, details: [{ path: ["ranges"] }] });
        expect(await samplingState(observer)).toBe(before);
    });

    test("F1 a legacy draft refilled at AQL 1,0 with one corrected cell (501–1.200 × II, Ac 3) answers 422 VALIDATION_ERROR; nothing stored", async () => {
        const legacy = await commitTemplateDraft(observer, { name: "Draft", aql: "1.000", ranges: LEGACY_RANGES });
        const draft = await service.detail(legacy.slug);
        const before = await samplingState(observer);
        const corrected = withCell(isoSaveRanges(1), 501, "II", { sample_size: 80, ac: 3 });

        await expect(service.save(legacy.slug, saveInputFrom(draft, { aql: 1, ranges: corrected }), MANAGER)).rejects.toMatchObject(VALIDATION);

        expect(await samplingState(observer)).toBe(before);
    });

    test("F1 a legacy draft with the exact ISO cells of AQL 1,0, ranges and cells in another order, is saved; it stays legacy", async () => {
        const legacy = await commitTemplateDraft(observer, { name: "Draft", aql: "4.000", ranges: templateRanges(), iso_based: false });
        const draft = await service.detail(legacy.slug);
        const shuffled = isoSaveRanges(1).reverse().map((range) => ({ ...range, cells: [...range.cells].reverse() }));

        const saved = await service.save(legacy.slug, saveInputFrom(draft, { aql: 1, ranges: shuffled }), MANAGER);

        expect(saved.iso_based).toBe(false);
        expect(saved.aql).toBe(1);
        expect(answerMatrix(saved.ranges)).toEqual(isoAnswer(1));
    });

    test("F1 an ISO draft keeps its corrections: AQL 4,0 → 1,0 with the old cells is saved, and each cell that differs from AQL 1,0 is marked corrected", async () => {
        const draft = await createDraft();

        const saved = await service.save(draft.slug, saveInputFrom(draft, { aql: 1 }), MANAGER);

        expect(saved.iso_based).toBe(true);
        expect(saved.aql).toBe(1);
        const cells = saved.ranges.flatMap((range) => range.cells.map((cell) => ({ lot_min: range.lot_min, ...cell })));
        expect(cells.find((cell) => cell.lot_min === 501 && cell.level === "II")).toEqual({
            lot_min: 501, level: "II", sample_size: 80, ac: 7, re: 8, iso_sample_size: 80, iso_ac: 2, is_corrected: true,
        });
        expect(cells.every((cell) => cell.is_corrected === (cell.sample_size !== cell.iso_sample_size || cell.ac !== cell.iso_ac))).toBe(true);
    });
});

describe("T9 a published or archived version never changes (AC12, BR7)", () => {
    for (const status of ["PUBLISHED", "ARCHIVED"] as const) {
        test(`T9 a save and a delete of a ${status} version answer 409 SAMPLING_STANDARD_PUBLISHED; the row does not change`, async () => {
            await commitTemplateVersion(observer, 1);
            const version = await commitTemplateVersion(observer, 2);
            if (status === "ARCHIVED") await archiveDirect(version.slug);
            const stored = await service.detail(version.slug);
            const before = await samplingState(observer);

            await expect(service.save(version.slug, saveInputFrom(stored), MANAGER)).rejects.toMatchObject(PUBLISHED_REFUSAL);
            await expect(service.remove(version.slug, transitionInput(stored), MANAGER)).rejects.toMatchObject(PUBLISHED_REFUSAL);

            expect(await samplingState(observer)).toBe(before);
        });
    }
});

describe("T9 cell ISO fields of a legacy version (AC30, BR19)", () => {
    test("T9 a legacy version shows its three ranges as stored, iso_based false, and no ISO field; set default works on it", async () => {
        await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
        const legacy = await commitTemplateVersion(observer, 2, { name: "Versi 1", aql: "3.000", ranges: LEGACY_RANGES });

        const stored = await service.detail(legacy.slug);
        const moved = await service.setDefault(legacy.slug, transitionInput(stored), MANAGER);

        expect(stored.iso_based).toBe(false);
        expect(stored.aql).toBe(3);
        expect(answerMatrix(stored.ranges)).toEqual(withRe(LEGACY_RANGES));
        expect(stored.ranges.flatMap((range) => range.cells).every((cell) => cell.is_corrected === null && cell.iso_sample_size === null && cell.iso_ac === null)).toBe(true);
        expect(moved.is_default).toBe(true);
        expect(await defaultsNow()).toEqual([{ slug: legacy.slug, status: "PUBLISHED" }]);
    });
});

describe("T9 set default (AC9, BR9)", () => {
    test("T9 the mark moves from Umum AQL 4,0 to Kritis AQL 1,0; both row versions rise by 1; one DEFAULT_SET event names the old default", async () => {
        const umum = await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
        const kritis = await commitTemplateVersion(observer, 2, { name: "Kritis AQL 1,0" });
        const before = await service.detail(kritis.slug);
        const umumBefore = await service.detail(umum.slug);
        const key = newKey();

        const moved = await service.setDefault(kritis.slug, transitionInput(before, key), MANAGER);

        expect(moved).toMatchObject({ slug: kritis.slug, is_default: true, status: "PUBLISHED", version: before.version + 1, replayed: false });
        expect(await defaultsNow()).toEqual([{ slug: kritis.slug, status: "PUBLISHED" }]);
        expect(await service.detail(umum.slug)).toMatchObject({ is_default: false, version: umumBefore.version + 1 });
        const { rows } = await observer.query<{ event_type: string; before_state: { slug: string; is_default: boolean; previous_default_slug: string | null }; after_state: { is_default: boolean } }>(sql`
            SELECT "event_type"::text AS "event_type", "before_state", "after_state" FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key}::uuid`);
        expect(rows).toEqual([{ event_type: "DEFAULT_SET", before_state: expect.objectContaining({ slug: kritis.slug, is_default: false, previous_default_slug: umum.slug }), after_state: expect.objectContaining({ is_default: true }) }]);
    });

    test("T9 set default of the default keeps the mark and stores its event; nothing else changes", async () => {
        const umum = await commitTemplateVersion(observer, 1);
        const before = await service.detail(umum.slug);

        const result = await service.setDefault(umum.slug, transitionInput(before), MANAGER);

        expect(result).toMatchObject({ is_default: true, version: before.version });
        expect(await defaultsNow()).toEqual([{ slug: umum.slug, status: "PUBLISHED" }]);
    });

    test("T9 set default of a draft or an archived version answers 409 SAMPLING_STANDARD_NOT_PUBLISHED; of an unknown slug 404; with an old row version 409 STALE_VERSION; nothing stored", async () => {
        await commitTemplateVersion(observer, 1);
        const archived = await commitTemplateVersion(observer, 2);
        await archiveDirect(archived.slug);
        const published = await commitTemplateVersion(observer, 3);
        const draft = await commitTemplateDraft(observer);
        const before = await samplingState(observer);

        await expect(service.setDefault(draft.slug, transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(NOT_PUBLISHED);
        await expect(service.setDefault(archived.slug, transitionInput({ version: 2 }), MANAGER)).rejects.toMatchObject(NOT_PUBLISHED);
        await expect(service.setDefault("qcs-unknown", transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(UNKNOWN);
        await expect(service.setDefault(published.slug, transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(STALE_REFUSAL);

        expect(await samplingState(observer)).toBe(before);
    });
});

describe("T9 archive and restore (AC10, AC11, BR10)", () => {
    test("T9 an archive of the default answers 409 SAMPLING_STANDARD_IS_DEFAULT; nothing changes (AC10, AB7)", async () => {
        const umum = await commitTemplateVersion(observer, 1);
        await commitTemplateVersion(observer, 2);
        const stored = await service.detail(umum.slug);
        const before = await samplingState(observer);

        await expect(service.archive(umum.slug, transitionInput(stored), MANAGER)).rejects.toMatchObject(IS_DEFAULT);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T9 Kritis AQL 1,0 is archived, then restored to PUBLISHED without the default mark; each answer has version + 1 (AC11)", async () => {
        const umum = await commitTemplateVersion(observer, 1);
        const kritis = await commitTemplateVersion(observer, 2, { name: "Kritis AQL 1,0" });
        const stored = await service.detail(kritis.slug);

        const archived = await service.archive(kritis.slug, transitionInput(stored), MANAGER);
        const restored = await service.restore(kritis.slug, transitionInput(archived), MANAGER);

        expect([archived.status, archived.version, archived.is_default]).toEqual(["ARCHIVED", stored.version + 1, false]);
        expect([restored.status, restored.version, restored.is_default]).toEqual(["PUBLISHED", stored.version + 2, false]);
        expect(answerMatrix(restored.ranges)).toEqual(answerMatrix(stored.ranges));
        expect(await defaultsNow()).toEqual([{ slug: umum.slug, status: "PUBLISHED" }]);
    });

    test("T9 archive refuses a draft and an archived version (409 NOT_PUBLISHED); restore refuses a published version and a draft (409 NOT_ARCHIVED); unknown 404; stale 409; nothing stored", async () => {
        await commitTemplateVersion(observer, 1);
        const archived = await commitTemplateVersion(observer, 2);
        await archiveDirect(archived.slug);
        const published = await commitTemplateVersion(observer, 3);
        const draft = await commitTemplateDraft(observer);
        const before = await samplingState(observer);

        await expect(service.archive(draft.slug, transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(NOT_PUBLISHED);
        await expect(service.archive(archived.slug, transitionInput({ version: 2 }), MANAGER)).rejects.toMatchObject(NOT_PUBLISHED);
        await expect(service.restore(published.slug, transitionInput({ version: 2 }), MANAGER)).rejects.toMatchObject(NOT_ARCHIVED);
        await expect(service.restore(draft.slug, transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(NOT_ARCHIVED);
        await expect(service.archive("qcs-unknown", transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(UNKNOWN);
        await expect(service.restore("qcs-unknown", transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(UNKNOWN);
        await expect(service.archive(published.slug, transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(STALE_REFUSAL);
        await expect(service.restore(archived.slug, transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(STALE_REFUSAL);

        expect(await samplingState(observer)).toBe(before);
    });
});

describe("T9 parallel default moves and archives (AB6, AB7, D13, D14)", () => {
    test("T9 two parallel set-default calls for two versions leave exactly one default (AB6)", async () => {
        await commitTemplateVersion(observer, 1);
        const second = await service.detail((await commitTemplateVersion(observer, 2)).slug);
        const third = await service.detail((await commitTemplateVersion(observer, 3)).slug);

        const results = await Promise.allSettled([
            service.setDefault(second.slug, transitionInput(second), MANAGER),
            service.setDefault(third.slug, transitionInput(third), OTHER_MANAGER),
        ]);

        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        const defaults = await defaultsNow();
        expect(defaults).toHaveLength(1);
        expect([second.slug, third.slug]).toContain(defaults[0]!.slug);
    });

    test("T9 an archive that races a set default of the same version: one of them is refused; one PUBLISHED default stays (AB7)", async () => {
        await commitTemplateVersion(observer, 1);
        const target = await service.detail((await commitTemplateVersion(observer, 2)).slug);

        const [moved, archived] = await Promise.allSettled([
            service.setDefault(target.slug, transitionInput(target), MANAGER),
            service.archive(target.slug, transitionInput(target), OTHER_MANAGER),
        ]);

        expect([moved.status, archived.status].sort()).toEqual(["fulfilled", "rejected"]);
        const refusal = moved.status === "rejected" ? moved.reason : archived.status === "rejected" ? archived.reason : null;
        expect([STALE_REFUSAL.code, IS_DEFAULT.code, NOT_PUBLISHED.code]).toContain((refusal as { code: string }).code);
        const defaults = await defaultsNow();
        expect(defaults).toHaveLength(1);
        expect(defaults[0]!.status).toBe("PUBLISHED");
    });
});

// ─── Plan 2026-12-21 T11: the mark "Default Uji Khusus" (special-test BR6) ───

const IS_SPECIAL_DEFAULT = { statusCode: 409, code: "SAMPLING_STANDARD_IS_SPECIAL_DEFAULT" };

const specialDefaultsNow = async (): Promise<Array<{ slug: string; status: string }>> => {
    const { rows } = await observer.query<{ slug: string; status: string }>(sql`
        SELECT "slug", "status"::text AS "status" FROM "qc_sampling_standards" WHERE "is_special_default" ORDER BY "slug"`);
    return rows;
};
/** Puts the mark on `slug` directly: a published row may change `is_special_default` (data.md → Data rules). */
const markSpecialDirect = (slug: string) => observer.query(sql`UPDATE "qc_sampling_standards" SET "is_special_default" = true WHERE "slug" = ${slug}`);

/** README AC11: "Umum AQL 4,0" is the visual default; "Uji Khusus AQL 1,0" holds the mark; "Kritis AQL 0,65" is PUBLISHED. */
const seedSpecialDefaultCase = async () => {
    const umum = await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
    const ujiKhusus = await commitTemplateVersion(observer, 2, { name: "Uji Khusus AQL 1,0" });
    const kritis = await commitTemplateVersion(observer, 3, { name: "Kritis AQL 0,65" });
    await markSpecialDirect(ujiKhusus.slug);
    return { umum: await service.detail(umum.slug), ujiKhusus: await service.detail(ujiKhusus.slug), kritis: await service.detail(kritis.slug) };
};

describe("T11 set special default (special-test AC11, AC13, AC14, BR6)", () => {
    test("T11 AC11 the mark moves from Uji Khusus AQL 1,0 to Kritis AQL 0,65; both row versions rise by 1; one SPECIAL_DEFAULT_SET event names the old mark; the visual default stays", async () => {
        const { umum, ujiKhusus, kritis } = await seedSpecialDefaultCase();
        const key = newKey();

        const moved = await service.setSpecialDefault(kritis.slug, transitionInput(kritis, key), MANAGER);

        // A write answer is the detail plus `replayed` (shared schema), so it names the marked version too.
        expect(moved).toMatchObject({
            slug: kritis.slug, status: "PUBLISHED", is_special_default: true, is_default: false, version: kritis.version + 1,
            special_default_slug: kritis.slug, replayed: false,
        });
        expect(await specialDefaultsNow()).toEqual([{ slug: kritis.slug, status: "PUBLISHED" }]);
        expect(await service.detail(ujiKhusus.slug)).toMatchObject({ is_special_default: false, version: ujiKhusus.version + 1 });
        expect(await service.detail(umum.slug)).toMatchObject({ is_default: true, is_special_default: false, version: umum.version });
        expect(await defaultsNow()).toEqual([{ slug: umum.slug, status: "PUBLISHED" }]);
        const { rows } = await observer.query<{ event_type: string; standard_slug: string; actor_email: string; before_state: object; after_state: object }>(sql`
            SELECT "event_type"::text AS "event_type", "standard_slug", "actor_email", "before_state", "after_state"
              FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key}::uuid`);
        expect(rows).toEqual([{
            event_type: "SPECIAL_DEFAULT_SET",
            standard_slug: kritis.slug,
            actor_email: MANAGER.email,
            before_state: expect.objectContaining({ slug: kritis.slug, is_special_default: false, previous_special_default_slug: ujiKhusus.slug }),
            after_state: expect.objectContaining({ slug: kritis.slug, is_special_default: true }),
        }]);
    });

    test("T11 the first mark: no version holds it, then the version holds it; the event names no old mark", async () => {
        await commitTemplateVersion(observer, 1);
        const kritis = await service.detail((await commitTemplateVersion(observer, 2, { name: "Kritis AQL 0,65" })).slug);
        const key = newKey();

        const marked = await service.setSpecialDefault(kritis.slug, transitionInput(kritis, key), MANAGER);

        expect(marked).toMatchObject({ is_special_default: true, version: kritis.version + 1 });
        expect(await specialDefaultsNow()).toEqual([{ slug: kritis.slug, status: "PUBLISHED" }]);
        const { rows } = await observer.query<{ before_state: { previous_special_default_slug: string | null } }>(sql`
            SELECT "before_state" FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key}::uuid`);
        expect(rows.map((row) => row.before_state.previous_special_default_slug)).toEqual([null]);
    });

    test("T11 the mark may sit on the visual default too (ASSUMPTION A6)", async () => {
        const umum = await service.detail((await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" })).slug);

        const marked = await service.setSpecialDefault(umum.slug, transitionInput(umum), MANAGER);

        expect(marked).toMatchObject({ is_default: true, is_special_default: true });
    });

    test("T11 a mark of the marked version keeps the mark and its row version and stores its event; nothing else changes", async () => {
        const { ujiKhusus } = await seedSpecialDefaultCase();
        const key = newKey();

        const result = await service.setSpecialDefault(ujiKhusus.slug, transitionInput(ujiKhusus, key), MANAGER);

        expect(result).toMatchObject({ is_special_default: true, version: ujiKhusus.version });
        expect(await specialDefaultsNow()).toEqual([{ slug: ujiKhusus.slug, status: "PUBLISHED" }]);
        expect(await countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key}::uuid`)).toBe(1);
    });

    test("T11 AC14 a mark of a draft or an archived version answers 409 SAMPLING_STANDARD_NOT_PUBLISHED; of an unknown slug 404; with an old row version 409 STALE_VERSION; nothing stored", async () => {
        const { ujiKhusus, kritis } = await seedSpecialDefaultCase();
        const archived = await commitTemplateVersion(observer, 4);
        await archiveDirect(archived.slug);
        const draft = await commitTemplateDraft(observer);
        const before = await samplingState(observer);

        await expect(service.setSpecialDefault(draft.slug, transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(NOT_PUBLISHED);
        await expect(service.setSpecialDefault(archived.slug, transitionInput({ version: 2 }), MANAGER)).rejects.toMatchObject(NOT_PUBLISHED);
        await expect(service.setSpecialDefault("qcs-unknown", transitionInput({ version: 1 }), MANAGER)).rejects.toMatchObject(UNKNOWN);
        await expect(service.setSpecialDefault(kritis.slug, transitionInput({ version: kritis.version - 1 }), MANAGER)).rejects.toMatchObject(STALE_REFUSAL);

        expect(await samplingState(observer)).toBe(before);
        expect(await specialDefaultsNow()).toEqual([{ slug: ujiKhusus.slug, status: "PUBLISHED" }]);
    });

    test("T11 AC13 an archive of Uji Khusus AQL 1,0 while it holds the mark answers 409 SAMPLING_STANDARD_IS_SPECIAL_DEFAULT; nothing changes", async () => {
        const { ujiKhusus } = await seedSpecialDefaultCase();
        const before = await samplingState(observer);

        await expect(service.archive(ujiKhusus.slug, transitionInput(ujiKhusus), MANAGER)).rejects.toMatchObject(IS_SPECIAL_DEFAULT);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11 AC13 control: after the mark moves to Kritis AQL 0,65, Uji Khusus AQL 1,0 is archived", async () => {
        const { ujiKhusus, kritis } = await seedSpecialDefaultCase();
        await service.setSpecialDefault(kritis.slug, transitionInput(kritis), MANAGER);
        const unmarked = await service.detail(ujiKhusus.slug);

        const archived = await service.archive(ujiKhusus.slug, transitionInput(unmarked), MANAGER);

        expect(archived).toMatchObject({ status: "ARCHIVED", is_special_default: false });
    });
});

describe("T11 special_default_slug on the detail and is_special_default on the list (special-test BR6, api.md)", () => {
    test("T11 without a mark the detail has special_default_slug null and each list row is_special_default false", async () => {
        const umum = await commitTemplateVersion(observer, 1);

        const detail = await service.detail(umum.slug);
        const list = await service.list({ page: 1, take: 50 });

        expect(detail.special_default_slug).toBeNull();
        expect(detail.is_special_default).toBe(false);
        expect(list.items.map((item) => item.is_special_default)).toEqual([false]);
    });

    test("T11 every detail, the draft too, names the marked version; only its list row is_special_default true", async () => {
        const { umum, ujiKhusus, kritis } = await seedSpecialDefaultCase();
        const draft = await commitTemplateDraft(observer);

        const details = await Promise.all([umum.slug, ujiKhusus.slug, kritis.slug, draft.slug].map((slug) => service.detail(slug)));
        const list = await service.list({ page: 1, take: 50 });

        expect(details.map((detail) => detail.special_default_slug)).toEqual([ujiKhusus.slug, ujiKhusus.slug, ujiKhusus.slug, ujiKhusus.slug]);
        expect(details.map((detail) => detail.is_special_default)).toEqual([false, true, false, false]);
        expect(list.items.filter((item) => item.is_special_default).map((item) => item.slug)).toEqual([ujiKhusus.slug]);
        expect(list.items.every((item) => typeof item.is_special_default === "boolean")).toBe(true);
    });
});
