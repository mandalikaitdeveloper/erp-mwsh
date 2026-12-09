import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { jakartaToday, type QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import {
    publishFirstSamplingStandard,
    type FirstSamplingStandardHeader,
} from "../../../modules/application/qc/internal/sampling-standard-seed.shared.js";
import { SAMPLING_TEMPLATE } from "../../../modules/application/qc/internal/sampling-template.shared.js";
import * as service from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { seedQcSamplingStandard } from "../../../../prisma/seed-data/qc-sampling-standard.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    answerMatrix,
    backendPidOf,
    commitTemplateDraft,
    commitTemplateVersion,
    connectTestClient,
    createInputFor,
    readsFrom,
    samplingState,
    sql,
    templateRanges,
    traceStatements,
    waitForLockWait,
    type LockWait,
    type MatrixRange,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts
// Cases T37.1 to T37.7 of docs/plans/2026-12-04-qc-sampling-standard.md: the first version step of the seed (BR15,
// data.md → Seed, plan N6), from each start state of data.md and under a table lock that a test connection holds
// (plan N3). A "no change" case compares every row of the sampling tables, ids and `version` included, before and
// after the step. The preload reset runs once per bun test run (L494), and a published version has no scoped delete
// (AB1). So each case starts from cleanupQcRows(), the QC-wide cleanup that truncates the sampling tables, and the
// file ends with it.

const MANAGER: QCActor = { id: TEST_SUPERADMIN_ID, email: "qc-sampling-manager@test.local", perms: [], is_system: false };

/**
 * A header that differs from each template default and from the values of IK.QC.01.01 Rev 00, so a stored value can
 * only come from the argument. Its effective date is in the past: the service rule "today or later" does not apply to
 * the step (data.md → Seed).
 */
const HEADER: FirstSamplingStandardHeader = {
    document_code: "QC-T37.SEED",
    revision: "R7",
    default_level: "S3",
    full_inspection_limit: 11,
    effective_from: "2026-03-02",
    actor_email: "qc-sampling-seed@test.local",
};

/** The header fields of HEADER as a stored version holds them, with the basis, AQL, and notes of the template. */
const SEEDED_SETTINGS = {
    document_code: HEADER.document_code,
    revision: HEADER.revision,
    default_level: HEADER.default_level,
    full_inspection_limit: HEADER.full_inspection_limit,
    basis: SAMPLING_TEMPLATE.basis,
    aql: SAMPLING_TEMPLATE.aql,
    notes: SAMPLING_TEMPLATE.notes,
};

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

// ─── Reads of the stored rows ────────────────────────────────────────────────

type StoredStandard = {
    id: string;
    slug: string;
    name: string;
    status: string;
    is_default: boolean;
    iso_based: boolean;
    version_number: number | null;
    document_code: string;
    revision: string;
    basis: string;
    aql: string;
    default_level: string;
    full_inspection_limit: number;
    effective_from: string;
    notes: string;
    created_by: string;
    published_by: string | null;
    has_published_at: boolean;
};

/** Every standard row: the draft first, then the versions by number. */
const storedStandards = async (): Promise<StoredStandard[]> => {
    const { rows } = await observer.query<StoredStandard>(sql`
        SELECT "id", "slug", "name", "status"::text AS "status", "is_default", "iso_based", "version_number", "document_code", "revision", "basis",
               "aql"::text AS "aql", "default_level"::text AS "default_level", "full_inspection_limit",
               to_char("effective_from", 'YYYY-MM-DD') AS "effective_from", "notes", "created_by", "published_by",
               "published_at" IS NOT NULL AS "has_published_at"
          FROM "qc_sampling_standards"
         ORDER BY "version_number" NULLS FIRST, "id"`);
    return rows;
};

const settingsOf = (standard: StoredStandard) => ({
    document_code: standard.document_code,
    revision: standard.revision,
    default_level: standard.default_level,
    full_inspection_limit: standard.full_inspection_limit,
    basis: standard.basis,
    aql: Number(standard.aql),
    notes: standard.notes,
});

/** The ranges of a standard in lot order, each with its cells in level order: one statement. */
const storedMatrix = async (standardId: string): Promise<MatrixRange[]> => {
    const { rows } = await observer.query<MatrixRange>(sql`
        SELECT r."lot_min", r."lot_max",
               coalesce(json_agg(json_build_object('level', c."level", 'sample_size', c."sample_size", 'ac', c."ac") ORDER BY c."level")
                          FILTER (WHERE c."range_id" IS NOT NULL), '[]') AS "cells"
          FROM "qc_sampling_ranges" r
          LEFT JOIN "qc_sampling_cells" c ON c."range_id" = r."id"
         WHERE r."standard_id" = ${standardId}
         GROUP BY r."id", r."lot_min", r."lot_max"
         ORDER BY r."lot_min"`);
    return rows;
};

const boundsOf = (ranges: readonly MatrixRange[]) => ranges.map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max }));
const cellsOf = (ranges: readonly MatrixRange[]) => ranges.flatMap((range) => range.cells.map((cell) => ({ lot_min: range.lot_min, ...cell })));

/** The answer form of a matrix: every cell carries Re = Ac + 1 (BR1). */
const withRe = (ranges: readonly MatrixRange[]) =>
    ranges.map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map((cell) => ({ ...cell, re: cell.ac + 1 })) }));


const eventCount = async (): Promise<number> => {
    const { rows } = await observer.query<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events"`);
    return rows[0]!.total;
};

// ─── Held table lock (plan N3) ───────────────────────────────────────────────

type Settled<T> = { value: T } | { error: unknown };

/** Resolves a running call to its answer or its refusal, so a wait never leaves a rejection unhandled. */
const settle = <T>(pending: Promise<T>): Promise<Settled<T>> => pending.then((value) => ({ value }), (error: unknown) => ({ error }));

const valueOf = <T>(settled: Settled<T>): T => {
    if ("error" in settled) throw settled.error;
    return settled.value;
};

/** A wait for the table lock of `qc_sampling_standards`, with the lock mode that the waiting session asks for. */
type TableLockWait = LockWait & { mode: string };

/** Polls pg_locks until a session waits for the table lock and `matches` (N3, L153); never a fixed sleep. */
const waitForTableLock = async (matches: (wait: LockWait) => boolean, what: string): Promise<TableLockWait> => {
    const wait = await waitForLockWait(
        observer,
        (candidate) => candidate.locktype === "relation" && candidate.relation === "qc_sampling_standards" && matches(candidate),
        what,
    );
    const { rows } = await observer.query<{ mode: string }>(sql`
        SELECT "mode" FROM pg_locks
         WHERE "pid" = ${wait.pid} AND NOT "granted" AND "locktype" = 'relation' AND "relation" = 'qc_sampling_standards'::regclass`);
    return { ...wait, mode: rows[0]?.mode ?? "none" };
};

const waitsBehindHolder = (wait: LockWait): boolean => wait.blockers.includes(holderPid);

/**
 * The holder takes the table lock of the seed and of the create. `scenario` starts the runs through `track` and waits
 * until each one queues for that lock. Then the holder releases the lock, and every run settles before the result
 * returns. A failed wait releases the lock too, so no run outlives its test.
 */
async function withHeldTableLock<T>(scenario: (track: <R>(run: Promise<R>) => Promise<Settled<R>>) => Promise<T>): Promise<T> {
    const pending: Array<Promise<unknown>> = [];
    const track = <R>(run: Promise<R>): Promise<Settled<R>> => {
        const settled = settle(run);
        pending.push(settled);
        return settled;
    };
    await holder.query(sql`BEGIN`);
    await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE ROW EXCLUSIVE MODE`);
    try {
        return await scenario(track);
    } finally {
        await holder.query(sql`ROLLBACK`);
        await Promise.all(pending);
    }
}

/** "Buat Versi Baru" with the create body of api.md: its own name, AQL 4,0, and level II. */
const createDraft = () => service.create(createInputFor(), MANAGER);

// ─── T37.1 to T37.4: start states ────────────────────────────────────────────

/** The actor and scope of a seed event (data.md → Seed). */
const SEED_EVENT_ACTOR = { actor_id: "seed", actor_email: HEADER.actor_email, idempotency_scope: "QC_SAMPLING_STANDARD_SEED:seed" };

describe("T37.1 empty table (BR15, data.md → Seed)", () => {
    test("T37.1 an empty table: the step publishes version 1 and answers its slug", async () => {
        expect(await storedStandards()).toEqual([]);

        const result = await publishFirstSamplingStandard(prisma, HEADER);

        const standards = await storedStandards();
        expect(standards).toHaveLength(1);
        expect(result).toEqual({ outcome: "PUBLISHED", slug: standards[0]!.slug });
        expect(standards[0]).toMatchObject({
            status: "PUBLISHED",
            version_number: 1,
            created_by: HEADER.actor_email,
            published_by: HEADER.actor_email,
            has_published_at: true,
        });
    });

    test("T37.1 version 1 holds the given header with its past effective date, and the basis, AQL, and notes of the template", async () => {
        expect(HEADER.effective_from < jakartaToday()).toBe(true);

        await publishFirstSamplingStandard(prisma, HEADER);

        const [standard] = await storedStandards();
        expect(settingsOf(standard!)).toEqual(SEEDED_SETTINGS);
        expect(standard!.effective_from).toBe(HEADER.effective_from);
    });

    test("T37.1 version 1 holds the 15 ranges of the template", async () => {
        await publishFirstSamplingStandard(prisma, HEADER);

        const [standard] = await storedStandards();
        const matrix = await storedMatrix(standard!.id);
        expect(matrix).toHaveLength(15);
        expect(boundsOf(matrix)).toEqual(boundsOf(templateRanges()));
    });

    test("T37.1 version 1 holds the 105 cells of the template", async () => {
        await publishFirstSamplingStandard(prisma, HEADER);

        const [standard] = await storedStandards();
        const cells = cellsOf(await storedMatrix(standard!.id));
        expect(cells).toHaveLength(105);
        expect(cells).toEqual(cellsOf(templateRanges()));
    });

    test("T43.2 the step writes the events CREATED and PUBLISHED of version 1 with the seed actor (S14)", async () => {
        const result = await publishFirstSamplingStandard(prisma, HEADER);

        expect(await eventCount()).toBe(2);
        const { rows } = await observer.query<{ event_type: string; standard_slug: string; actor_id: string; actor_email: string; idempotency_scope: string; status: string; version_number: number | null }>(sql`
            SELECT e."event_type"::text AS "event_type", e."standard_slug", e."actor_id", e."actor_email", e."idempotency_scope",
                   e."result"->>'status' AS "status", (e."result"->>'version_number')::int AS "version_number"
              FROM "qc_sampling_standard_events" e ORDER BY e."created_at", e."event_type"`);
        const slug = result.outcome === "PUBLISHED" ? result.slug : "";
        expect(rows).toEqual([
            { event_type: "CREATED", standard_slug: slug, ...SEED_EVENT_ACTOR, status: "DRAFT", version_number: null },
            { event_type: "PUBLISHED", standard_slug: slug, ...SEED_EVENT_ACTOR, status: "PUBLISHED", version_number: 1 },
        ]);
    });
});

describe("T43.1 the development seed runs the step only on opt-in (AGENTS.md → Project)", () => {
    test("T43.1 without SEED_QC_SAMPLING_STANDARD=1 the seed answers SKIPPED and writes no row", async () => {
        const before = await samplingState(observer);

        for (const flag of [undefined, "", "0", "true"]) {
            expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: flag })).toBe("SKIPPED");
        }

        expect(await samplingState(observer)).toBe(before);
    });

    test("T43.1 with SEED_QC_SAMPLING_STANDARD=1 the seed publishes version 1, and a second run changes nothing", async () => {
        expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: "1" })).toBe("PUBLISHED");
        const before = await samplingState(observer);

        expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: "1" })).toBe("VERSION_EXISTS");

        expect(await samplingState(observer)).toBe(before);
        expect(await eventCount()).toBe(2);
    });
});

// ─── T7 of docs/plans/2026-12-09-qc-sampling-standard-simplify.md (note N2) ──

/** The name that the step derives from HEADER: the document code, "Rev", and the revision. */
const HEADER_NAME = "QC-T37.SEED Rev R7";

describe("T7 version 1 of the step is named, ISO based, and the default (BR1, BR9, BR19, plan N2)", () => {
    test("T7 a fresh development seed stores version 1 with the name IK.QC.01.01 Rev 00", async () => {
        expect(await seedQcSamplingStandard(prisma, HEADER.actor_email, { SEED_QC_SAMPLING_STANDARD: "1" })).toBe("PUBLISHED");

        const standards = await storedStandards();
        expect(standards.map(({ name, status, version_number }) => ({ name, status, version_number }))).toEqual([
            { name: "IK.QC.01.01 Rev 00", status: "PUBLISHED", version_number: 1 },
        ]);
    });

    test("T7 the step names version 1 from the document code and the revision of its header", async () => {
        await publishFirstSamplingStandard(prisma, HEADER);

        const [standard] = await storedStandards();
        expect(standard!.name).toBe(HEADER_NAME);
    });

    test("T7 version 1 is built from the ISO table and is the one default", async () => {
        await publishFirstSamplingStandard(prisma, HEADER);

        const standards = await storedStandards();
        expect(standards.map(({ iso_based, is_default }) => ({ iso_based, is_default }))).toEqual([{ iso_based: true, is_default: true }]);
    });

    test("T7 both events of the step have result_version 2 and a result of the new version shape (BR20)", async () => {
        await publishFirstSamplingStandard(prisma, HEADER);

        const { rows } = await observer.query<{ event_type: string; result_version: number; name: string; is_default: boolean; has_is_active: boolean }>(sql`
            SELECT e."event_type"::text AS "event_type", e."result_version", e."result"->>'name' AS "name",
                   (e."result"->>'is_default')::boolean AS "is_default", e."result" ? 'is_active' AS "has_is_active"
              FROM "qc_sampling_standard_events" e ORDER BY e."created_at", e."event_type"`);
        expect(rows).toEqual([
            { event_type: "CREATED", result_version: 2, name: HEADER_NAME, is_default: false, has_is_active: false },
            { event_type: "PUBLISHED", result_version: 2, name: HEADER_NAME, is_default: true, has_is_active: false },
        ]);
    });

    test("T7 the detail read of version 1 takes the default mark from the row and selects no version by date (BR11)", async () => {
        // An effective date after today: a read that selects the version in force by date finds none.
        const futureHeader = { ...HEADER, effective_from: "2099-12-31" };
        expect(futureHeader.effective_from > jakartaToday()).toBe(true);
        const result = await publishFirstSamplingStandard(prisma, futureHeader);
        const slug = result.outcome === "PUBLISHED" ? result.slug : "";

        const { result: detail, statements } = await traceStatements(() => service.detail(slug));

        expect(detail).toMatchObject({ slug, name: HEADER_NAME, status: "PUBLISHED", is_default: true, iso_based: true, effective_from: "2099-12-31" });
        expect(detail).not.toHaveProperty("is_active");
        // One read of the version row, by its slug; no statement filters on the effective date.
        expect(statements.filter((text) => readsFrom(text, "qc_sampling_standards"))).toHaveLength(1);
        expect(statements.filter((text) => text.includes(`"effective_from" <=`))).toEqual([]);
    });
});

describe("T37.2 a second run", () => {
    test("T37.2 a second run answers VERSION_EXISTS and changes no row", async () => {
        const first = await publishFirstSamplingStandard(prisma, HEADER);
        const before = await samplingState(observer);

        const second = await publishFirstSamplingStandard(prisma, HEADER);

        expect(first.outcome).toBe("PUBLISHED");
        expect(second).toEqual({ outcome: "VERSION_EXISTS" });
        expect(await samplingState(observer)).toBe(before);
    });
});

describe("T37.3 one draft, no published version", () => {
    /** The first draft of a deployment: the template without a document code or a revision (BR15). */
    const commitFirstDraft = () => commitTemplateDraft(observer, { document_code: "", revision: "" });

    test("T37.3 one draft, no published version: the step answers VERSION_EXISTS and changes no row", async () => {
        await commitFirstDraft();
        const before = await samplingState(observer);

        const result = await publishFirstSamplingStandard(prisma, HEADER);

        expect(result).toEqual({ outcome: "VERSION_EXISTS" });
        expect(await samplingState(observer)).toBe(before);
    });

    test("T37.3 the draft stays a draft, and no version is published", async () => {
        const draft = await commitFirstDraft();

        await publishFirstSamplingStandard(prisma, HEADER);

        const standards = await storedStandards();
        expect(standards.map(({ id, status, version_number }) => ({ id, status, version_number }))).toEqual([
            { id: draft.id, status: "DRAFT", version_number: null },
        ]);
    });
});

describe("T37.4 a published version with another header", () => {
    const OTHER_HEADER = { document_code: "IK.QC.02.07", revision: "03", default_level: "I", full_inspection_limit: 0, effective_from: "2026-08-01" } as const;

    test.each([["without a draft", false], ["with a draft", true]] as const)(
        "T37.4 a published version with another header, %s: the step answers VERSION_EXISTS and changes no row",
        async (_name, withDraft) => {
            await commitTemplateVersion(observer, 1, OTHER_HEADER);
            if (withDraft) await commitTemplateDraft(observer);
            const before = await samplingState(observer);

            const result = await publishFirstSamplingStandard(prisma, HEADER);

            expect(result).toEqual({ outcome: "VERSION_EXISTS" });
            expect(await samplingState(observer)).toBe(before);
        },
    );
});

// ─── T37.5 to T37.7: held table lock (plan N3) ───────────────────────────────

describe("T37.5 two runs at once (N3)", () => {
    const twoRuns = () => withHeldTableLock(async (track) => {
        const runs = [track(publishFirstSamplingStandard(prisma, HEADER)), track(publishFirstSamplingStandard(prisma, HEADER))] as const;
        const first = await waitForTableLock(waitsBehindHolder, "a run waits for the table lock of the holder");
        const second = await waitForTableLock((wait) => wait.pid !== first.pid && waitsBehindHolder(wait), "the other run waits for the table lock of the holder");
        return { waits: [first, second], runs };
    });

    test("T37.5 both runs wait for the SHARE ROW EXCLUSIVE table lock that the test connection holds", async () => {
        const { waits } = await twoRuns();

        expect(new Set(waits.map((wait) => wait.pid)).size).toBe(2);
        expect(waits.map((wait) => ({ mode: wait.mode, behind_holder: waitsBehindHolder(wait) }))).toEqual([
            { mode: "ShareRowExclusiveLock", behind_holder: true },
            { mode: "ShareRowExclusiveLock", behind_holder: true },
        ]);
    });

    test("T37.5 after the release one version 1 exists; the other run answers VERSION_EXISTS", async () => {
        const { runs } = await twoRuns();

        const results = (await Promise.all(runs)).map(valueOf);
        const standards = await storedStandards();
        expect(standards.map(({ status, version_number }) => ({ status, version_number }))).toEqual([{ status: "PUBLISHED", version_number: 1 }]);
        expect(results.map((result) => result.outcome).sort()).toEqual(["PUBLISHED", "VERSION_EXISTS"]);
        expect(results.find((result) => result.outcome === "PUBLISHED")).toEqual({ outcome: "PUBLISHED", slug: standards[0]!.slug });
    });
});

describe("T37.6 create first, then the step (N3, data.md → Seed)", () => {
    const createThenStep = () => withHeldTableLock(async (track) => {
        const creating = track(createDraft());
        const createWait = await waitForTableLock(waitsBehindHolder, "the create waits for the table lock of the holder");
        const stepping = track(publishFirstSamplingStandard(prisma, HEADER));
        const stepWait = await waitForTableLock(
            (wait) => wait.pid !== createWait.pid && wait.blockers.includes(createWait.pid),
            "the step waits for the table lock behind the create",
        );
        // Each one waits for its own LOCK TABLE, not for the lock of a later insert.
        expect([createWait.mode, stepWait.mode]).toEqual(["ShareRowExclusiveLock", "ShareRowExclusiveLock"]);
        return { creating, stepping };
    });

    test("T37.6 after the release one draft exists: the draft of the create, with the template matrix", async () => {
        const { creating } = await createThenStep();

        const created = valueOf(await creating);
        const standards = await storedStandards();
        expect(standards.map(({ slug, status }) => ({ slug, status }))).toEqual([{ slug: created.slug, status: "DRAFT" }]);
        expect(await storedMatrix(standards[0]!.id)).toEqual(templateRanges());
    });

    test("T37.6 after the release no version is published: the step answers VERSION_EXISTS and writes nothing", async () => {
        const { stepping } = await createThenStep();

        expect(valueOf(await stepping)).toEqual({ outcome: "VERSION_EXISTS" });
        expect((await storedStandards()).filter((standard) => standard.status === "PUBLISHED")).toEqual([]);
        // The one event row is the CREATED event of the create.
        expect(await eventCount()).toBe(1);
    });
});

describe("T37.7 the step first, then create (N3, data.md → Seed)", () => {
    const stepThenCreate = () => withHeldTableLock(async (track) => {
        const stepping = track(publishFirstSamplingStandard(prisma, HEADER));
        const stepWait = await waitForTableLock(waitsBehindHolder, "the step waits for the table lock of the holder");
        const creating = track(createDraft());
        const createWait = await waitForTableLock(
            (wait) => wait.pid !== stepWait.pid && wait.blockers.includes(stepWait.pid),
            "the create waits for the table lock behind the step",
        );
        // Each one waits for its own LOCK TABLE, not for the lock of a later insert.
        expect([stepWait.mode, createWait.mode]).toEqual(["ShareRowExclusiveLock", "ShareRowExclusiveLock"]);
        return { stepping, creating };
    });

    test("T37.7 after the release version 1 is published with the given header", async () => {
        const { stepping } = await stepThenCreate();

        const stepped = valueOf(await stepping);
        const published = (await storedStandards()).filter((standard) => standard.status === "PUBLISHED");
        expect(published.map((standard) => standard.version_number)).toEqual([1]);
        expect(stepped).toEqual({ outcome: "PUBLISHED", slug: published[0]!.slug });
        expect(settingsOf(published[0]!)).toEqual(SEEDED_SETTINGS);
    });

    test("T37.7 the draft of the create holds its request and the ISO matrix of AQL 4,0, not a copy of version 1 (plan 2026-12-09 BR1, BR4)", async () => {
        const { creating } = await stepThenCreate();

        const draft = valueOf(await creating);
        expect(draft.status).toBe("DRAFT");
        // createInputFor sends AQL 4,0 and Level II; the document fields stay empty (AC6).
        expect({
            document_code: draft.document_code,
            revision: draft.revision,
            default_level: draft.default_level,
            full_inspection_limit: draft.full_inspection_limit,
            basis: draft.basis,
            aql: draft.aql,
            notes: draft.notes,
        }).toEqual({ document_code: "", revision: "", default_level: "II", full_inspection_limit: SAMPLING_TEMPLATE.full_inspection_limit, basis: "", aql: 4, notes: "" });
        expect(answerMatrix(draft.ranges)).toEqual(withRe(templateRanges()));
        const standards = await storedStandards();
        expect(standards.map(({ status, version_number }) => ({ status, version_number }))).toEqual([
            { status: "DRAFT", version_number: null },
            { status: "PUBLISHED", version_number: 1 },
        ]);
        expect(standards[0]!.slug).toBe(draft.slug);
    });
});
