import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import type { QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import * as service from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    asViolation,
    checkViolation,
    commitTemplateDraft,
    commitTemplateVersion,
    connectTestClient,
    createInputFor,
    insertDraftWithMatrix,
    insertPublishedStandard,
    isRowLockWait,
    ISO_BOUNDS,
    outcome,
    publishUpdate,
    saveInputFrom,
    sql,
    standardInsert,
    standardStatus,
    waitForLockWait,
    type LockWait,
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

/** Commits a draft with the 15 ISO ranges of seven cells: the only matrix that a new version publishes (BR4). */
const commitDraft = async (): Promise<Fixture> => {
    await observer.query(sql`BEGIN`);
    const draft = await insertDraftWithMatrix(observer, { slug: `${SLUG_PREFIX}${crypto.randomUUID()}`, bounds: ISO_BOUNDS });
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
        expect(await cellCount(draft.id)).toBe(105);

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

// ─── Plan 2026-12-09 T9 (N4): the lock protocol of the standard writes (flow.md → Locks, D14) ─

describe("T9 lock protocol: every standard write takes SHARE ROW EXCLUSIVE on the table before its row locks", () => {
    const MANAGER: QCActor = { id: TEST_SUPERADMIN_ID, email: "qc-sampling-manager@test.local", perms: [], is_system: false };
    const key = () => crypto.randomUUID();
    const transition = (version: { version: number }) => ({ expected_version: version.version, idempotency_key: key() });
    const isTableWait = (wait: LockWait) => wait.locktype === "relation" && wait.relation === "qc_sampling_standards" && wait.blockers.includes(holderPid);

    beforeEach(async () => {
        await cleanupQcRows();
    });

    afterAll(async () => {
        await cleanupQcRows();
    });

    /** The target of each write, and the write itself. Version 1 is the default; the draft and version 2 are targets. */
    type Write = { name: string; target: () => Promise<{ slug: string } | null>; run: (slug: string | null) => Promise<unknown> };
    const draftTarget = async () => service.detail((await commitTemplateDraft(observer)).slug);
    const publishedTarget = async () => {
        await commitTemplateVersion(observer, 1);
        return service.detail((await commitTemplateVersion(observer, 2)).slug);
    };
    const archivedTarget = async () => {
        const target = await publishedTarget();
        await observer.query(sql`UPDATE "qc_sampling_standards" SET "status" = 'ARCHIVED' WHERE "slug" = ${target.slug}`);
        return service.detail(target.slug);
    };
    const writes: Write[] = [
        { name: "create", target: async () => null, run: () => service.create(createInputFor(key()), MANAGER) },
        { name: "save", target: draftTarget, run: async (slug) => service.save(slug!, saveInputFrom(await service.detail(slug!)), MANAGER) },
        { name: "delete", target: draftTarget, run: (slug) => service.remove(slug!, { expected_version: 1, idempotency_key: key() }, MANAGER) },
        { name: "publish", target: draftTarget, run: (slug) => service.publish(slug!, { expected_version: 1, idempotency_key: key() }, MANAGER) },
        { name: "set default", target: publishedTarget, run: async (slug) => service.setDefault(slug!, transition(await service.detail(slug!)), MANAGER) },
        { name: "archive", target: publishedTarget, run: async (slug) => service.archive(slug!, transition(await service.detail(slug!)), MANAGER) },
        { name: "restore", target: archivedTarget, run: async (slug) => service.restore(slug!, transition(await service.detail(slug!)), MANAGER) },
        // Plan 2026-12-21 T11: "Jadikan Default Uji Khusus" (special-test BR6) follows the same lock order.
        {
            name: "set special default",
            target: publishedTarget,
            run: async (slug) => service.setSpecialDefault(slug!, transition(await service.detail(slug!)), MANAGER),
        },
    ];

    for (const write of writes) {
        test(`T9 ${write.name} waits for a held SHARE lock (the lock of a decision), holding no row lock of its target meanwhile, then passes`, async () => {
            const target = await write.target();
            await holder.query(sql`BEGIN`);
            await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE MODE`);

            const running = write.run(target?.slug ?? null).then(() => null, (error: unknown) => error);
            await waitForLockWait(observer, isTableWait, `the ${write.name} waits for the SHARE lock`);
            // Step 2 of flow.md → Locks: the table lock comes before the row lock, so the target row is free.
            let rowFree: SqlViolation | null = null;
            if (target) {
                await actor.query(sql`BEGIN`);
                rowFree = await outcome(actor, sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${target.slug} FOR UPDATE NOWAIT`);
                await actor.query(sql`ROLLBACK`);
            }
            await holder.query(sql`COMMIT`);

            expect(rowFree).toBeNull();
            expect(await running).toBeNull();
        });
    }

    test("T9 while a set default holds its table lock and waits for a row, a SHARE lock (the lock of a decision) is not available", async () => {
        const target = await publishedTarget();
        await holder.query(sql`BEGIN`);
        await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${target.slug} FOR UPDATE`);

        const moving = service.setDefault(target.slug, transition(target), MANAGER).then(() => null, (error: unknown) => error);
        await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), "the set default waits for the row lock");
        await actor.query(sql`BEGIN`);
        const share = await outcome(actor, sql`LOCK TABLE "qc_sampling_standards" IN SHARE MODE NOWAIT`);
        await actor.query(sql`ROLLBACK`);
        await holder.query(sql`ROLLBACK`);

        expect(share).toMatchObject(LOCK_NOT_AVAILABLE);
        expect(await moving).toBeNull();
        expect((await service.detail(target.slug)).is_default).toBe(true);
    });
});

// ─── Plan 2026-12-21 T11: two moves of the mark "Default Uji Khusus" (special-test BR6, D13, D14) ─

describe("T11 two different moves of the special default mark in parallel keep one mark", () => {
    const MANAGER: QCActor = { id: TEST_SUPERADMIN_ID, email: "qc-sampling-manager@test.local", perms: [], is_system: false };
    const OTHER_MANAGER: QCActor = { id: TEST_STAFF_ID, email: "qc-sampling-other@test.local", perms: [], is_system: false };
    const transition = (version: { version: number }) => ({ expected_version: version.version, idempotency_key: crypto.randomUUID() });
    const specialDefaults = async (): Promise<string[]> => {
        const { rows } = await observer.query<{ slug: string }>(sql`SELECT "slug" FROM "qc_sampling_standards" WHERE "is_special_default" ORDER BY "slug"`);
        return rows.map((row) => row.slug);
    };

    beforeEach(async () => {
        await cleanupQcRows();
    });

    afterAll(async () => {
        await cleanupQcRows();
    });

    test("T11 while A holds the marked row, moves to B and to C both wait; after the release both pass in turn and exactly one version holds the mark", async () => {
        await commitTemplateVersion(observer, 1);
        const marked = await commitTemplateVersion(observer, 2);
        await observer.query(sql`UPDATE "qc_sampling_standards" SET "is_special_default" = true WHERE "id" = ${marked.id}`);
        const toB = await service.detail((await commitTemplateVersion(observer, 3)).slug);
        const toC = await service.detail((await commitTemplateVersion(observer, 4)).slug);
        await holder.query(sql`BEGIN`);
        await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "id" = ${marked.id} FOR UPDATE`);

        const first = service.setSpecialDefault(toB.slug, transition(toB), MANAGER).then((value) => ({ value }), (error: unknown) => ({ error }));
        const firstWait = await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), "the move to B waits for the marked row");
        const second = service.setSpecialDefault(toC.slug, transition(toC), OTHER_MANAGER).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWait(observer, (wait) => wait.locktype === "relation" && wait.blockers.includes(firstWait.pid), "the move to C waits for the table lock of the move to B");
        await holder.query(sql`ROLLBACK`);
        const results = await Promise.all([first, second]);

        expect(results.map((result) => ("value" in result ? result.value.is_special_default : (result.error as { code: string }).code))).toEqual([true, true]);
        expect(await specialDefaults()).toEqual([toC.slug]);
        const { rows } = await observer.query<{ total: number }>(sql`
            SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events" WHERE "event_type" = 'SPECIAL_DEFAULT_SET'`);
        expect(rows[0]!.total).toBe(2);
    });

    test("T11 two moves to two versions sent at once leave exactly one marked version", async () => {
        await commitTemplateVersion(observer, 1);
        const toB = await service.detail((await commitTemplateVersion(observer, 2)).slug);
        const toC = await service.detail((await commitTemplateVersion(observer, 3)).slug);

        const results = await Promise.allSettled([
            service.setSpecialDefault(toB.slug, transition(toB), MANAGER),
            service.setSpecialDefault(toC.slug, transition(toC), OTHER_MANAGER),
        ]);

        expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
        const marks = await specialDefaults();
        expect(marks).toHaveLength(1);
        expect([toB.slug, toC.slug]).toContain(marks[0]!);
    });
});
