import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    asViolation,
    checkViolation,
    connectTestClient,
    insertDraftWithMatrix,
    insertPublishedStandard,
    outcome,
    publishUpdate,
    sql,
    standardInsert,
    standardStatus,
    type SqlViolation,
    type StandardRow,
    type RangeRow,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.locks.test.ts
// Cases T9.18 to T9.24 of docs/plans/2026-12-04-qc-sampling-standard.md (AB10, D14, L460, L468).
// Two connections: `holder` (A) and `actor` (B); `observer` commits the fixtures and reads pg_locks.
// A wait is proved through pg_locks and pg_blocking_pids of B, never by a fixed sleep (plan N3, L153).
// Committed drafts are deleted after each case: a draft delete cascades to its matrix (T9.23). A published
// version cannot be deleted (AB1). The preload reset runs once per bun test run, not once per file, so the
// version that T9.24 commits is removed by cleanupQcRows, the QC-wide cleanup that truncates (plan N2).

const SLUG_PREFIX = "qcs-lock-";
const READ_COMMITTED = "qc_sampling_read_committed";

let holder: Client;
let actor: Client;
let observer: Client;
let holderPid: number;
let actorPid: number;

const backendPid = async (client: Client): Promise<number> => {
    const { rows } = await client.query<{ pid: number }>(sql`SELECT pg_backend_pid() AS "pid"`);
    return rows[0]!.pid;
};

beforeAll(async () => {
    holder = await connectTestClient();
    actor = await connectTestClient();
    observer = await connectTestClient();
    // A guard that waits instead of failing at once ends here with 57014, never as a hung test.
    await holder.query(sql`SET statement_timeout = '10s'`);
    await actor.query(sql`SET statement_timeout = '10s'`);
    holderPid = await backendPid(holder);
    actorPid = await backendPid(actor);
});

afterAll(async () => {
    await holder.end();
    await actor.end();
    await observer.end();
});

afterEach(async () => {
    await holder.query(sql`ROLLBACK`);
    await actor.query(sql`ROLLBACK`);
    await observer.query(sql`DELETE FROM "qc_sampling_standards" WHERE "status" = 'DRAFT' AND "slug" LIKE ${`${SLUG_PREFIX}%`}`);
});

type Fixture = StandardRow & { ranges: RangeRow[] };

/** Commits a draft with two ranges of seven cells (2–6, 7–open). */
const commitDraft = async (): Promise<Fixture> => {
    await observer.query(sql`BEGIN`);
    const draft = await insertDraftWithMatrix(observer, { slug: `${SLUG_PREFIX}${crypto.randomUUID()}` });
    await observer.query(sql`COMMIT`);
    return draft;
};

/** Resolves with the refusal of a statement that is still running, or null when it passes. */
const settle = (pending: Promise<unknown>): Promise<SqlViolation | null> => pending.then(() => null, asViolation);

/** Waits until B has an ungranted lock and A is among the sessions that block it. */
const waitUntilActorWaitsForHolder = async (): Promise<void> => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
        const { rows } = await observer.query<{ waiting: number; blockers: number[] }>(sql`
            SELECT (SELECT count(*)::int FROM pg_locks WHERE "pid" = ${actorPid} AND NOT "granted") AS "waiting",
                   pg_blocking_pids(${actorPid}) AS "blockers"`);
        if (rows[0]!.waiting > 0 && rows[0]!.blockers.includes(holderPid)) return;
        await Bun.sleep(10);
    }
    throw new Error("connection B never waited for a lock of connection A");
};

const cellCount = async (standardId: string): Promise<number> => {
    const { rows } = await observer.query<{ total: number }>(sql`
        SELECT count(*)::int AS "total" FROM "qc_sampling_cells" c JOIN "qc_sampling_ranges" r ON r."id" = c."range_id"
         WHERE r."standard_id" = ${standardId}`);
    return rows[0]!.total;
};

const LOCK_NOT_AVAILABLE = { code: "55P03", constraint: null };

describe("T9.18 held parent lock (AB10)", () => {
    const cases: Array<{ name: string; prepare?: (draft: Fixture) => Promise<void>; query: (draft: Fixture) => ReturnType<typeof sql> }> = [
        {
            name: "a cell insert",
            // The second range has no III cell, so the insert breaks no other rule.
            prepare: async (draft) => {
                await observer.query(sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${draft.ranges[1]!.id} AND "level" = 'III'`);
            },
            query: (draft) => sql`INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac") VALUES (${draft.ranges[1]!.id}, 'III', 5, 0)`,
        },
        { name: "a cell update", query: (draft) => sql`UPDATE "qc_sampling_cells" SET "ac" = 1 WHERE "range_id" = ${draft.ranges[0]!.id} AND "level" = 'S1'` },
        { name: "a cell delete", query: (draft) => sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${draft.ranges[0]!.id} AND "level" = 'S1'` },
        {
            name: "a range insert",
            query: (draft) => sql`INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES (${crypto.randomUUID()}, ${draft.id}, 500, 600)`,
        },
    ];

    for (const row of cases) {
        test(`T9.18 ${row.name} on B fails with 55P03 in under two seconds while A holds FOR UPDATE on the draft row; no 40P01`, async () => {
            const draft = await commitDraft();
            await row.prepare?.(draft);
            const cellsBefore = await cellCount(draft.id);
            await holder.query(sql`BEGIN`);
            await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "id" = ${draft.id} FOR UPDATE`);

            const started = performance.now();
            const result = await outcome(actor, row.query(draft));
            const elapsed = performance.now() - started;

            expect(result).toMatchObject(LOCK_NOT_AVAILABLE);
            expect(result?.code).not.toBe("40P01");
            expect(elapsed).toBeLessThan(2000);
            await holder.query(sql`ROLLBACK`);
            expect(await cellCount(draft.id)).toBe(cellsBefore);
        });
    }
});

describe("T9.19 held publish", () => {
    test("T9.19 while A holds an open publish update, a cell update on B fails with 55P03", async () => {
        const draft = await commitDraft();
        await holder.query(sql`BEGIN`);
        expect(await outcome(holder, publishUpdate(draft.id, 1))).toBeNull();

        const result = await outcome(actor, sql`UPDATE "qc_sampling_cells" SET "ac" = 1 WHERE "range_id" = ${draft.ranges[0]!.id} AND "level" = 'S1'`);

        expect(result).toMatchObject(LOCK_NOT_AVAILABLE);
        await holder.query(sql`ROLLBACK`);
    });
});

describe("T9.20 and T9.21 reverse order: a matrix write first, then the publish", () => {
    test("T9.20 a publish that waits for an open cell update, which then deletes a cell and commits, is refused by the publish guard", async () => {
        const draft = await commitDraft();
        const range = draft.ranges[0]!;
        await holder.query(sql`BEGIN`);
        await holder.query(sql`UPDATE "qc_sampling_cells" SET "ac" = 1 WHERE "range_id" = ${range.id} AND "level" = 'S1'`);
        await actor.query(sql`BEGIN`);

        const publish = settle(actor.query(publishUpdate(draft.id, 1)));
        await waitUntilActorWaitsForHolder();
        await holder.query(sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${range.id} AND "level" = 'S2'`);
        await holder.query(sql`COMMIT`);
        const result = await publish;
        await actor.query(sql`ROLLBACK`);

        expect(result).toMatchObject(checkViolation("qc_sampling_standards_publish_ranges"));
        expect(result?.message).toContain("do not have seven cells");
        expect(await standardStatus(observer, draft.id)).toBe("DRAFT");
    });

    test("T9.21 a publish that waits for an open cell update, which then changes n unit and commits, passes with the value of A", async () => {
        const draft = await commitDraft();
        const range = draft.ranges[0]!;
        await holder.query(sql`BEGIN`);
        await holder.query(sql`UPDATE "qc_sampling_cells" SET "ac" = 1 WHERE "range_id" = ${range.id} AND "level" = 'S1'`);
        await actor.query(sql`BEGIN`);

        const publish = settle(actor.query(publishUpdate(draft.id, 1)));
        await waitUntilActorWaitsForHolder();
        await holder.query(sql`UPDATE "qc_sampling_cells" SET "sample_size" = 13 WHERE "range_id" = ${range.id} AND "level" = 'S2'`);
        await holder.query(sql`COMMIT`);
        const result = await publish;

        expect(result).toBeNull();
        const { rows } = await actor.query<{ status: string; sample_size: number }>(sql`
            SELECT s."status"::text AS "status", c."sample_size"
              FROM "qc_sampling_standards" s
              JOIN "qc_sampling_ranges" r ON r."standard_id" = s."id"
              JOIN "qc_sampling_cells" c ON c."range_id" = r."id"
             WHERE s."id" = ${draft.id} AND r."id" = ${range.id} AND c."level" = 'S2'`);
        expect(rows).toEqual([{ status: "PUBLISHED", sample_size: 13 }]);
        // B rolls back: a committed published version could not be removed by this file (AB1).
        await actor.query(sql`ROLLBACK`);
    });
});

describe("T9.22 open creating transaction (AB10, L468)", () => {
    // lot_min 500 is not a lot_min of A's ranges, so the insert never waits on the unique key of an open row.
    const rangeInsert = (standardId: string) =>
        sql`INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES (${crypto.randomUUID()}, ${standardId}, 500, NULL)`;

    test("T9.22 a range insert on B under a draft that A inserted and has not committed is refused by the matrix guard, not 23503", async () => {
        await holder.query(sql`BEGIN`);
        const { row, query } = standardInsert({ slug: `${SLUG_PREFIX}${crypto.randomUUID()}` });
        await holder.query(query);

        const started = performance.now();
        const result = await outcome(actor, rangeInsert(row.id));
        const elapsed = performance.now() - started;
        await holder.query(sql`ROLLBACK`);

        expect(result).toMatchObject(checkViolation("qc_sampling_matrix_draft_parent"));
        expect(result?.code).not.toBe("23503");
        expect(elapsed).toBeLessThan(2000);
    });

    test("T9.22 a range insert on B under a standard that A creates and publishes in its open transaction is refused by the matrix guard, not 23503", async () => {
        await holder.query(sql`BEGIN`);
        const published = await insertPublishedStandard(holder, 1, { slug: `${SLUG_PREFIX}${crypto.randomUUID()}` });

        const started = performance.now();
        const result = await outcome(actor, rangeInsert(published.id));
        const elapsed = performance.now() - started;
        await holder.query(sql`ROLLBACK`);

        expect(result).toMatchObject(checkViolation("qc_sampling_matrix_draft_parent"));
        expect(result?.code).not.toBe("23503");
        expect(elapsed).toBeLessThan(2000);
    });
});

describe("T9.23 draft delete", () => {
    test("T9.23 a delete of a draft removes its ranges and cells by the cascade", async () => {
        const draft = await commitDraft();
        expect(await cellCount(draft.id)).toBe(14);

        expect(await outcome(actor, sql`DELETE FROM "qc_sampling_standards" WHERE "id" = ${draft.id}`)).toBeNull();

        const { rows } = await observer.query<{ standards: number; ranges: number }>(sql`
            SELECT (SELECT count(*)::int FROM "qc_sampling_standards" WHERE "id" = ${draft.id}) AS "standards",
                   (SELECT count(*)::int FROM "qc_sampling_ranges" WHERE "standard_id" = ${draft.id}) AS "ranges"`);
        expect(rows).toEqual([{ standards: 0, ranges: 0 }]);
        const { rows: cells } = await observer.query<{ total: number }>(sql`
            SELECT count(*)::int AS "total" FROM "qc_sampling_cells" WHERE "range_id" = ANY(${draft.ranges.map((range) => range.id)}::uuid[])`);
        expect(cells).toEqual([{ total: 0 }]);
    });
});

describe("T9.24 isolation: every guarded event refuses a level other than read committed", () => {
    let published: Fixture;
    let draft: Fixture;

    beforeAll(async () => {
        await observer.query(sql`BEGIN`);
        published = await insertPublishedStandard(observer, 1, { slug: `${SLUG_PREFIX}published-${crypto.randomUUID()}` });
        await observer.query(sql`COMMIT`);
    });

    afterAll(async () => {
        await cleanupQcRows();
        expect(await standardStatus(observer, published.id)).toBeNull();
    });

    beforeEach(async () => {
        draft = await commitDraft();
    });

    const rows: Array<{ name: string; isolation?: "SERIALIZABLE"; query: () => ReturnType<typeof sql>; beforeStatement?: () => Promise<void> }> = [
        { name: "standard: a draft insert", query: () => standardInsert({ slug: `${SLUG_PREFIX}${crypto.randomUUID()}` }).query },
        { name: "standard: an update of a draft header", query: () => sql`UPDATE "qc_sampling_standards" SET "notes" = 'diubah' WHERE "id" = ${draft.id}` },
        {
            name: "standard: the publish update, after another session deleted a cell (AB10)",
            // B reads the matrix first, so its snapshot holds seven cells; then another session deletes one.
            beforeStatement: async () => {
                await actor.query(sql`SELECT count(*) FROM "qc_sampling_cells" WHERE "range_id" = ${draft.ranges[0]!.id}`);
                await observer.query(sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${draft.ranges[0]!.id} AND "level" = 'S1'`);
            },
            query: () => publishUpdate(draft.id, 2),
        },
        { name: "standard: an update of a published row", query: () => sql`UPDATE "qc_sampling_standards" SET "notes" = 'diubah' WHERE "id" = ${published.id}` },
        { name: "standard: a delete of a draft", query: () => sql`DELETE FROM "qc_sampling_standards" WHERE "id" = ${draft.id}` },
        { name: "standard: a delete of a published row", query: () => sql`DELETE FROM "qc_sampling_standards" WHERE "id" = ${published.id}` },
        {
            name: "range: an insert",
            query: () => sql`INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES (${crypto.randomUUID()}, ${draft.id}, 500, 600)`,
        },
        { name: "range: an update", query: () => sql`UPDATE "qc_sampling_ranges" SET "lot_max" = 5 WHERE "id" = ${draft.ranges[0]!.id}` },
        { name: "range: a delete", query: () => sql`DELETE FROM "qc_sampling_ranges" WHERE "id" = ${draft.ranges[0]!.id}` },
        {
            name: "cell: an insert",
            query: () => sql`INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac") VALUES (${draft.ranges[1]!.id}, 'III', 5, 0)`,
        },
        { name: "cell: an update", query: () => sql`UPDATE "qc_sampling_cells" SET "ac" = 1 WHERE "range_id" = ${draft.ranges[0]!.id} AND "level" = 'S1'` },
        { name: "cell: a delete", query: () => sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${draft.ranges[0]!.id} AND "level" = 'S1'` },
        {
            name: "cell: an update at SERIALIZABLE",
            isolation: "SERIALIZABLE",
            query: () => sql`UPDATE "qc_sampling_cells" SET "ac" = 1 WHERE "range_id" = ${draft.ranges[0]!.id} AND "level" = 'S1'`,
        },
    ];

    for (const row of rows) {
        test(`T9.24 ${row.name} in a ${row.isolation ?? "REPEATABLE READ"} transaction is refused by the isolation rule`, async () => {
            await actor.query(row.isolation === "SERIALIZABLE" ? sql`BEGIN ISOLATION LEVEL SERIALIZABLE` : sql`BEGIN ISOLATION LEVEL REPEATABLE READ`);
            await row.beforeStatement?.();

            const result = await outcome(actor, row.query());
            await actor.query(sql`ROLLBACK`);

            expect(result).toMatchObject(checkViolation(READ_COMMITTED));
            expect(await standardStatus(observer, draft.id)).toBe("DRAFT");
            expect(await standardStatus(observer, published.id)).toBe("PUBLISHED");
        });
    }
});
