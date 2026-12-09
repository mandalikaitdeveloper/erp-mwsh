import { afterAll, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import type { Client } from "pg";
import prisma from "../../../config/prisma.js";
import type { QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import { readActiveSamplingStandard } from "../../../modules/application/qc/internal/sampling-standard.shared.js";
import type {
    RequestQCSamplingStandardSaveDTO,
    ResponseQCSamplingStandardDTO,
} from "../../../modules/application/qc/sampling-standard/sampling-standard.schema.js";
import * as service from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    answerMatrix,
    backendPidOf,
    commitTemplateDraft,
    connectTestClient,
    contiguousBounds,
    createInputFor,
    isRowLockWait,
    matrixOf,
    samplingState,
    saveInputFrom,
    sql,
    templateRanges,
    waitForLockWait,
    withCell,
    type VersionInput,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.publish.test.ts
// Cases T12.1 to T12.12 of docs/plans/2026-12-04-qc-sampling-standard.md: the publish of the stored draft, its
// refusals, its races, its event row, and its idempotency (BR2, BR5, BR6, S11, S14, AB2, AB8, D12, D14, L232).
// A held-lock case waits through pg_locks and pg_blocking_pids, never by a fixed sleep (plan N3).
// Each case starts from cleanupQcRows() and the file ends with it: a published version has no scoped delete (L494).

const MANAGER: QCActor = { id: TEST_SUPERADMIN_ID, email: "qc-sampling-manager@test.local", perms: [], is_system: false };
const OTHER_MANAGER: QCActor = { id: TEST_STAFF_ID, email: "qc-sampling-other@test.local", perms: [], is_system: false };
const PUBLISHED = { statusCode: 409, code: "SAMPLING_STANDARD_PUBLISHED" };
const STALE = { statusCode: 409, code: "STALE_VERSION" };
const IDEMPOTENCY_CONFLICT = { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" };

/** The header of AC26: IK.QC.01.01, Rev 00, Level III, full-inspection limit 3. */
const AC26_HEADER = { document_code: "IK.QC.01.01", revision: "00", default_level: "III", full_inspection_limit: 3 } as const;
/** An effective date after every clock of this file: a draft with it passes the date rule on any day. */
const FUTURE_DATE = "2099-01-01";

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
    setSystemTime();
    await cleanupQcRows();
});

afterAll(async () => {
    setSystemTime();
    await holder.query(sql`ROLLBACK`);
    await holder.end();
    await observer.end();
    await cleanupQcRows();
});

const newKey = (): string => crypto.randomUUID();
const createDraft = (actor: QCActor = MANAGER, key = newKey()) => service.create(createInputFor(key), actor);

/**
 * A template draft that passes every publish rule: the header of AC26, unless overridden. The save body has no
 * effective date; the draft keeps its creation date, today in Asia/Jakarta (api.md → Contract changes).
 */
const publishableDraft = async (overrides: Partial<RequestQCSamplingStandardSaveDTO> = {}, actor: QCActor = MANAGER): Promise<ResponseQCSamplingStandardDTO> => {
    const draft = await createDraft(actor);
    return service.save(draft.slug, saveInputFrom(draft, { ...AC26_HEADER, ...overrides }), actor);
};

const publishInput = (version: { version: number }, key = newKey()) => ({ expected_version: version.version, idempotency_key: key });
const publish = (version: { slug: string; version: number }, key = newKey(), actor: QCActor = MANAGER) =>
    service.publish(version.slug, publishInput(version, key), actor);

/** Runs `work` with the clock frozen at `instant`, so "today in Asia/Jakarta" is fixed; the clock runs again after it. */
const atInstant = async <T>(instant: string, work: () => Promise<T>): Promise<T> => {
    setSystemTime(new Date(instant));
    try {
        return await work();
    } finally {
        setSystemTime();
    }
};

const countOf = async (query: ReturnType<typeof sql>): Promise<number> => {
    const { rows } = await observer.query<{ total: number }>(query);
    return rows[0]!.total;
};
const draftCount = () => countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standards" WHERE "status" = 'DRAFT'`);
const publishedNumbers = async (): Promise<number[]> => {
    const { rows } = await observer.query<{ version_number: number }>(sql`
        SELECT "version_number" FROM "qc_sampling_standards" WHERE "status" = 'PUBLISHED' ORDER BY "version_number"`);
    return rows.map((row) => row.version_number);
};
const eventsOfKey = (key: string) =>
    countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key.toLowerCase()}::uuid`);
const publishEventCount = () => countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events" WHERE "event_type" = 'PUBLISHED'`);

type EventRow = {
    event_type: string; standard_id: string; standard_slug: string; actor_id: string; actor_email: string;
    idempotency_scope: string; idempotency_key: string; request_hash: string;
    before_state: object | null; after_state: object | null; result: object;
};
const eventOfKey = async (key: string): Promise<EventRow> => {
    const { rows } = await observer.query<EventRow>(sql`
        SELECT "event_type"::text AS "event_type", "standard_id"::text AS "standard_id", "standard_slug", "actor_id", "actor_email",
               "idempotency_scope", "idempotency_key"::text AS "idempotency_key", "request_hash", "before_state", "after_state", "result"
          FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key.toLowerCase()}::uuid`);
    expect(rows).toHaveLength(1);
    return rows[0]!;
};

/** The JSON form of an answer, as the event row stores it. */
const json = (value: object): object => {
    const parsed: object = JSON.parse(JSON.stringify(value));
    return parsed;
};
/** The state of a version in an event row: the version with its matrix, without the replay mark. */
const stateOf = (version: ResponseQCSamplingStandardDTO): object => {
    const { replayed: _replayed, ...state } = version;
    return json(state);
};
const answerOf = (version: ResponseQCSamplingStandardDTO): object => {
    const { replayed: _replayed, ...answer } = version;
    return json(answer);
};
/** n unit, Ac, and Re of one cell of a version, without its ISO fields. */
const cellOf = (version: { ranges: ResponseQCSamplingStandardDTO["ranges"] }, lotMin: number, level: string) =>
    answerMatrix(version.ranges).find((range) => range.lot_min === lotMin)?.cells.find((cell) => cell.level === level);

/** Resolves a running service call to its answer or its refusal, so a wait never leaves a rejection unhandled. */
const settle = <T>(pending: Promise<T>): Promise<{ value: T } | { error: unknown }> =>
    pending.then((value) => ({ value }), (error: unknown) => ({ error }));
const valueOf = <T>(settled: { value: T } | { error: unknown }): T => {
    if ("value" in settled) return settled.value;
    throw settled.error;
};
const errorOf = <T>(settled: { value: T } | { error: unknown }): unknown => {
    if ("error" in settled) return settled.error;
    throw new Error("the call passed, but a refusal was expected");
};
const refusalOf = async <T>(pending: Promise<T>): Promise<unknown> => errorOf(await settle(pending));

// ─── T12.1, T12.2: refused publish ───────────────────────────────────────────

const LAST_TEMPLATE_RANGE = templateRanges().length - 1;
const closedLastRange = templateRanges().map((range, index) => (index === LAST_TEMPLATE_RANGE ? { ...range, lot_max: 900_000 } : range));
const sixCellsInFirstRange = matrixOf([[2, 8], [9, null]]).map((range, index) =>
    (index === 0 ? { ...range, cells: range.cells.filter((cell) => cell.level !== "III") } : range));

type IncompleteRow = { name: string; draft: VersionInput; path: Array<string | number>; cause: string };

describe("T12.1 refused publish: 422 SAMPLING_STANDARD_INCOMPLETE with the first cause in details (BR5)", () => {
    // Every row starts from a draft that passes every other publish rule: the template matrix, the document code
    // IK.QC.01.01, the revision 00, and a future effective date. So each row has exactly one cause.
    // A matrix that is not the 15 ISO ranges is committed as a legacy draft (iso_based false, BR19), which keeps the
    // old range policy; an ISO draft needs the 15 ISO ranges (BR4).
    const rows: IncompleteRow[] = [
        { name: "an ISO draft with two contiguous ranges (BR4)", draft: { iso_based: true, ranges: matrixOf([[2, 8], [9, null]]) }, path: ["ranges"], cause: "15 rentang ISO" },
        { name: "a gap 2–8 and 10–15 (AC7)", draft: { ranges: matrixOf([[2, 8], [10, 15], [16, null]]) }, path: ["ranges", 1, "lot_min"], cause: "lot 9 tidak masuk" },
        { name: "a closed last range 500.001–900.000 (AC8)", draft: { ranges: closedLastRange }, path: ["ranges", LAST_TEMPLATE_RANGE, "lot_max"], cause: "500.001–900.000" },
    ];
    // The service rules of BR5 that the listed clauses do not name; the database guard refuses each of them too (T9.6).
    const otherRows: IncompleteRow[] = [
        { name: "an overlap 2–8 and 8–15", draft: { ranges: matrixOf([[2, 8], [8, 15], [16, null]]) }, path: ["ranges", 1, "lot_min"], cause: "tumpang tindih" },
        { name: "an open range that is not the last", draft: { ranges: matrixOf([[2, 8], [9, null], [20, null]]) }, path: ["ranges", 1, "lot_max"], cause: "Hanya rentang terakhir" },
        { name: "a range without its Level III cell", draft: { ranges: sixCellsInFirstRange }, path: ["ranges", 0, "cells"], cause: "Level III" },
        { name: "no range", draft: { ranges: [] }, path: ["ranges"], cause: "Belum ada rentang" },
        { name: "51 ranges", draft: { ranges: matrixOf(contiguousBounds(51)) }, path: ["ranges"], cause: "51" },
    ];

    // The code and the details are two assertions: the database guards answer with the same code but without the
    // cause, so only the details prove that the service rule answered first (L036).
    for (const row of rows) {
        test(`T12.1 ${row.name}: 422 with details on ${row.path.join(".")}; the row, its version, and the events do not change`, async () => {
            const draft = await commitTemplateDraft(observer, { effective_from: FUTURE_DATE, ...row.draft });
            const before = await samplingState(observer);

            const refusal = await refusalOf(service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, MANAGER));

            expect(refusal).toMatchObject({ statusCode: 422, code: "SAMPLING_STANDARD_INCOMPLETE" });
            expect(refusal).toMatchObject({ details: [{ path: row.path, message: expect.stringContaining(row.cause) }] });
            expect(await samplingState(observer)).toBe(before);
        });
    }

    for (const row of otherRows) {
        test(`T12.1 also ${row.name}: 422 with details on ${row.path.join(".")}; nothing stored`, async () => {
            const draft = await commitTemplateDraft(observer, { effective_from: FUTURE_DATE, ...row.draft });
            const before = await samplingState(observer);

            const refusal = await refusalOf(service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, MANAGER));

            expect(refusal).toMatchObject({ statusCode: 422, code: "SAMPLING_STANDARD_INCOMPLETE" });
            expect(refusal).toMatchObject({ details: [{ path: row.path, message: expect.stringContaining(row.cause) }] });
            expect(await samplingState(observer)).toBe(before);
        });
    }

    test("T12.1 the gap names the missing lots: 2–8 and 13–15 leave lot 9–12", async () => {
        const draft = await commitTemplateDraft(observer, { effective_from: FUTURE_DATE, ranges: matrixOf([[2, 8], [13, 15], [16, null]]) });

        await expect(service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, MANAGER)).rejects.toMatchObject({
            details: [{ path: ["ranges", 1, "lot_min"], message: expect.stringContaining("lot 9–12 tidak masuk") }],
        });
    });
});

describe("T12.2 effective date in Asia/Jakarta (BR5, api.md → Error cases)", () => {
    // 17:30 UTC on 2026-12-05 is 00:30 on 2026-12-06 in Asia/Jakarta (UTC+7): the UTC date and the Jakarta date differ.
    const JAKARTA_AFTER_MIDNIGHT = "2026-12-05T17:30:00.000Z";

    test("T12.2 a draft created the day before today in Asia/Jakarta is published with its date kept: no date rule (api.md → Error cases)", async () => {
        const draft = await commitTemplateDraft(observer, { effective_from: "2026-12-05" });

        const published = await atInstant(JAKARTA_AFTER_MIDNIGHT, () => service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, MANAGER));

        expect({ status: published.status, effective_from: published.effective_from }).toEqual({ status: "PUBLISHED", effective_from: "2026-12-05" });
    });

    test("T12.2 a draft that starts today in Asia/Jakarta is published and, as the first version, the default (BR9)", async () => {
        const draft = await commitTemplateDraft(observer, { effective_from: "2026-12-06" });

        const published = await atInstant(JAKARTA_AFTER_MIDNIGHT, () => service.publish(draft.slug, { expected_version: 1, idempotency_key: newKey() }, MANAGER));

        expect({ status: published.status, version_number: published.version_number, effective_from: published.effective_from, is_default: published.is_default })
            .toEqual({ status: "PUBLISHED", version_number: 1, effective_from: "2026-12-06", is_default: true });
    });
});

// ─── T12.3: publish ──────────────────────────────────────────────────────────

describe("T12.3 publish (AC26, BR6)", () => {
    const INSTANT = "2026-12-05T03:00:00.000Z";
    const TODAY = "2026-12-05";

    test("T12.3 the draft of AC26 becomes version 1: PUBLISHED, published_by, published_at, its creation date kept, and the default", async () => {
        await atInstant(INSTANT, async () => {
            // Created at INSTANT, so its effective date is TODAY: the creation date in Asia/Jakarta.
            const draft = await publishableDraft();

            const published = await publish(draft);

            expect(published).toMatchObject({
                slug: draft.slug, status: "PUBLISHED", version_number: 1, is_default: true, replayed: false,
                published_by: MANAGER.email, published_at: new Date(INSTANT), version: draft.version + 1,
                document_code: "IK.QC.01.01", revision: "00", default_level: "III", full_inspection_limit: 3, effective_from: TODAY,
            });
            expect(published.ranges).toEqual(draft.ranges);
            const { replayed: _replayed, ...stored } = published;
            expect(await service.detail(draft.slug)).toEqual(stored);
            expect((await readActiveSamplingStandard(prisma, TODAY))?.slug).toBe(draft.slug);
        });
    });

    test("T12.3 the next publish gives version_number 2 and leaves the default on version 1 (AC8, BR9)", async () => {
        const first = await publish(await publishableDraft());
        const next = await publishableDraft({ notes: "Versi kedua" });

        const published = await publish(next);

        expect(published.version_number).toBe(2);
        expect(published.is_default).toBe(false);
        expect(await publishedNumbers()).toEqual([1, 2]);
        expect((await service.detail(first.slug)).is_default).toBe(true);
    });

    test("T12.3 Umum AQL 4,0 at AQL 4,0, Level II, with an empty document code and revision is published (AC6, BR8)", async () => {
        const draft = await publishableDraft({ name: "Umum AQL 4,0", default_level: "II", document_code: "", revision: "" });

        const published = await publish(draft);

        expect(published).toMatchObject({ name: "Umum AQL 4,0", aql: 4, default_level: "II", document_code: "", revision: "", status: "PUBLISHED", is_default: true });
    });

    test("T12.3 a corrected cell keeps its mark after the publish (AC3, BR5)", async () => {
        const draft = await createDraft();
        const corrected = withCell(answerMatrix(draft.ranges).map((range) => ({ ...range, cells: range.cells.map(({ level, sample_size, ac }) => ({ level, sample_size, ac })) })), 281, "III", { sample_size: 50, ac: 5 });
        const saved = await service.save(draft.slug, saveInputFrom(draft, { ranges: corrected }), MANAGER);

        const published = await publish(saved);

        const cell = published.ranges.find((range) => range.lot_min === 281)?.cells.find((candidate) => candidate.level === "III");
        expect(cell).toEqual({ level: "III", sample_size: 50, ac: 5, re: 6, iso_sample_size: 80, iso_ac: 7, is_corrected: true });
        expect((await service.detail(saved.slug)).ranges).toEqual(published.ranges);
    });
});

// ─── T12.4, T12.5: stale and published ───────────────────────────────────────

describe("T12.4 stale publish (D12)", () => {
    test("T12.4 a draft that passes every publish rule, with only expected_version old, answers 409 STALE_VERSION; the state before and after is equal", async () => {
        const draft = await publishableDraft();
        const detailBefore = await service.detail(draft.slug);
        const before = await samplingState(observer);

        await expect(service.publish(draft.slug, { expected_version: draft.version - 1, idempotency_key: newKey() }, MANAGER)).rejects.toMatchObject(STALE);

        const detailAfter = await service.detail(draft.slug);
        expect({ status: detailAfter.status, version: detailAfter.version, version_number: detailAfter.version_number })
            .toEqual({ status: "DRAFT", version: draft.version, version_number: null });
        expect(detailAfter).toEqual(detailBefore);
        expect(await samplingState(observer)).toBe(before);
    });
});

describe("T12.5 a published version stays as it is (BR2, AC33)", () => {
    test("T12.5 a publish of a published version answers 409 SAMPLING_STANDARD_PUBLISHED; nothing stored", async () => {
        const published = await publish(await publishableDraft());
        const before = await samplingState(observer);

        await expect(publish(published)).rejects.toMatchObject(PUBLISHED);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T12.5 a save of a draft that another session published (AC33) answers 409 SAMPLING_STANDARD_PUBLISHED; nothing stored", async () => {
        const draft = await publishableDraft();
        await publish(draft, newKey(), OTHER_MANAGER);
        const before = await samplingState(observer);

        await expect(service.save(draft.slug, saveInputFrom(draft, { notes: "Ubah setelah terbit" }), MANAGER)).rejects.toMatchObject(PUBLISHED);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T12.5 (T01) a publish of an unknown slug answers 404 SAMPLING_STANDARD_NOT_FOUND; nothing stored", async () => {
        await publishableDraft();
        const before = await samplingState(observer);

        await expect(service.publish("qcs-unknown-slug", { expected_version: 2, idempotency_key: newKey() }, MANAGER))
            .rejects.toMatchObject({ statusCode: 404, code: "SAMPLING_STANDARD_NOT_FOUND" });

        expect(await samplingState(observer)).toBe(before);
    });
});

// ─── T12.6, T12.7: publish races (AB2) ───────────────────────────────────────

describe("T12.6 two parallel publishes with two keys (AB2)", () => {
    test("T12.6 one version is published; the other publish answers 409 SAMPLING_STANDARD_PUBLISHED", async () => {
        const draft = await publishableDraft();

        const results = await Promise.allSettled([publish(draft), publish(draft, newKey(), OTHER_MANAGER)]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(refused).toHaveLength(1);
        expect(refused[0]!.reason).toMatchObject(PUBLISHED);
        expect(await publishedNumbers()).toEqual([1]);
        expect(await publishEventCount()).toBe(1);
    });
});

describe("T12.7 save races publish, held lock (AB2, N3)", () => {
    test("T12.7 the save waits behind the publish, then answers 409 SAMPLING_STANDARD_PUBLISHED; the published matrix holds no value of the save", async () => {
        const draft = await publishableDraft();
        // The save changes the notes and the cell 501–1.200 × II to n 90, Ac 8: a value that no template cell holds.
        const change = saveInputFrom(draft, { notes: "Simpan sesi lain", ranges: withCell(saveInputFrom(draft).ranges, 501, "II", { sample_size: 90, ac: 8 }) });
        // The holder takes the table lock of another standard write. Plan 2026-12-09 flow.md → Locks: the publish waits
        // for the table lock before its row lock, and the save queues behind the publish for the same table lock.
        await holder.query(sql`BEGIN`);
        await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE ROW EXCLUSIVE MODE`);

        const publishing = settle(publish(draft));
        const publishWait = await waitForLockWait(observer,
            (wait) => wait.locktype === "relation" && wait.relation === "qc_sampling_standards" && wait.blockers.includes(holderPid),
            "the publish waits for the table lock");
        const saving = settle(service.save(draft.slug, change, OTHER_MANAGER));
        await waitForLockWait(observer,
            (wait) => wait.pid !== publishWait.pid && wait.locktype === "relation" && wait.relation === "qc_sampling_standards" && wait.blockers.includes(publishWait.pid),
            "the save waits for the table lock behind the publish");
        await holder.query(sql`ROLLBACK`);
        const [published, saved] = await Promise.all([publishing, saving]);

        expect(valueOf(published).status).toBe("PUBLISHED");
        expect(errorOf(saved)).toMatchObject(PUBLISHED);
        const stored = await service.detail(draft.slug);
        expect({ status: stored.status, notes: stored.notes }).toEqual({ status: "PUBLISHED", notes: draft.notes });
        expect(stored.ranges).toEqual(draft.ranges);
        expect(cellOf(stored, 501, "II")).not.toMatchObject({ sample_size: 90, ac: 8 });
    });
});

// ─── T12.8: events (S14) ─────────────────────────────────────────────────────

describe("T12.8 the publish event (S14)", () => {
    test("T12.8 the event holds before_state and after_state with the whole matrix, the actor, the key, and the first answer", async () => {
        const draft = await publishableDraft();
        const key = newKey();

        const published = await publish(draft, key.toUpperCase());
        const event = await eventOfKey(key);

        expect(event).toMatchObject({
            event_type: "PUBLISHED", standard_slug: draft.slug, actor_id: MANAGER.id, actor_email: MANAGER.email,
            idempotency_scope: `QC_SAMPLING_STANDARD_PUBLISH:${MANAGER.id}`, idempotency_key: key.toLowerCase(),
        });
        expect(event.request_hash).toMatch(/^[0-9a-f]{64}$/);
        expect(event.before_state).toEqual(stateOf(draft));
        expect(event.after_state).toEqual(stateOf(published));
        const [beforeState, afterState] = [event.before_state as { status: string; ranges: unknown[] }, event.after_state as { status: string; version_number: number; ranges: unknown[] }];
        expect([beforeState.status, beforeState.ranges.length]).toEqual(["DRAFT", 15]);
        expect([afterState.status, afterState.version_number, afterState.ranges.length]).toEqual(["PUBLISHED", 1, 15]);
        expect(event.result).toEqual(answerOf(published));
    });

    test("T12.8 both states are read under the row lock: a matrix change that commits while the publish waits for the lock is in before_state", async () => {
        const draft = await publishableDraft();
        const key = newKey();
        await holder.query(sql`BEGIN`);
        await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${draft.slug} FOR UPDATE`);
        await holder.query(sql`
            UPDATE "qc_sampling_cells" c SET "sample_size" = 90, "ac" = 8
              FROM "qc_sampling_ranges" r JOIN "qc_sampling_standards" s ON s."id" = r."standard_id"
             WHERE c."range_id" = r."id" AND s."slug" = ${draft.slug} AND r."lot_min" = 501 AND c."level" = 'II'`);

        const publishing = settle(publish(draft, key));
        await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), "the publish waits for the row lock of the holder");
        await holder.query(sql`COMMIT`);
        const published = valueOf(await publishing);
        const event = await eventOfKey(key);

        const changed = { level: "II", sample_size: 90, ac: 8, re: 9 } as const;
        expect(cellOf(draft, 501, "II")).not.toEqual(changed);
        expect(cellOf(event.before_state as ResponseQCSamplingStandardDTO, 501, "II")).toEqual(changed);
        expect(cellOf(event.after_state as ResponseQCSamplingStandardDTO, 501, "II")).toEqual(changed);
        expect(cellOf(published, 501, "II")).toEqual(changed);
    });
});

// ─── T12.9 to T12.12: idempotency (S11, AB8) ─────────────────────────────────

describe("T12.9 key lock for publish (AB8, N3)", () => {
    test("T12.9 the first send waits for the held row lock, the second for the key lock; one version, one event, the stored first result", async () => {
        const draft = await publishableDraft();
        const key = newKey();
        await holder.query(sql`BEGIN`);
        await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${draft.slug} FOR UPDATE`);

        const first = settle(publish(draft, key));
        const firstWait = await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), "the first publish waits for the row lock");
        const second = settle(publish(draft, key));
        await waitForLockWait(observer, (wait) => wait.locktype === "advisory" && wait.blockers.includes(firstWait.pid), "the second publish waits for the key lock");
        await holder.query(sql`ROLLBACK`);
        const [firstAnswer, secondAnswer] = [valueOf(await first), valueOf(await second)];

        expect(firstAnswer.replayed).toBe(false);
        expect(secondAnswer).toEqual({ ...firstAnswer, replayed: true });
        expect(await publishedNumbers()).toEqual([1]);
        expect(await eventsOfKey(key)).toBe(1);
    });
});

describe("T12.10 replay before the state guards (AB8, L232)", () => {
    test("T12.10 a publish resend returns the first result with replayed true, not 409 SAMPLING_STANDARD_PUBLISHED; one version, one event", async () => {
        const draft = await publishableDraft();
        const key = newKey();
        const first = await publish(draft, key);

        const resend = await publish(draft, key);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await publishedNumbers()).toEqual([1]);
        expect(await eventsOfKey(key)).toBe(1);
    });
});

describe("T12.11 key conflict and scope (AB8, T08)", () => {
    test("T12.11 one key with another slug answers 409 IDEMPOTENCY_CONFLICT before any state rule; the other draft stays a draft", async () => {
        const first = await publishableDraft();
        const input = publishInput(first);
        await service.publish(first.slug, input, MANAGER);
        // The second draft passes every publish rule and has the same row version, so without the key check it would publish.
        const other = await publishableDraft();
        expect(other.version).toBe(input.expected_version);
        const before = await samplingState(observer);

        await expect(service.publish(other.slug, input, MANAGER)).rejects.toMatchObject(IDEMPOTENCY_CONFLICT);

        expect(await samplingState(observer)).toBe(before);
        expect((await service.detail(other.slug)).status).toBe("DRAFT");
    });

    test("T12.11 one key with another expected_version answers 409 IDEMPOTENCY_CONFLICT, not 409 SAMPLING_STANDARD_PUBLISHED; nothing stored", async () => {
        const draft = await publishableDraft();
        const input = publishInput(draft);
        await service.publish(draft.slug, input, MANAGER);
        const before = await samplingState(observer);

        await expect(service.publish(draft.slug, { ...input, expected_version: input.expected_version + 1 }, MANAGER)).rejects.toMatchObject(IDEMPOTENCY_CONFLICT);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T12.11 the key of actor A sent by actor B is a first send of B: the published refusal of B, not the replay of A", async () => {
        const draft = await publishableDraft();
        const input = publishInput(draft);
        await service.publish(draft.slug, input, MANAGER);

        await expect(service.publish(draft.slug, input, OTHER_MANAGER)).rejects.toMatchObject(PUBLISHED);

        expect(await eventsOfKey(input.idempotency_key)).toBe(1);
    });
});

describe("T12.12 create replay after a publish and after a delete (AC29)", () => {
    test("T12.12 the create resend after another session published the draft returns the first draft; no second draft exists", async () => {
        const key = newKey();
        const first = await createDraft(MANAGER, key);
        const saved = await service.save(first.slug, saveInputFrom(first, { ...AC26_HEADER }), OTHER_MANAGER);
        await publish(saved, newKey(), OTHER_MANAGER);

        const resend = await createDraft(MANAGER, key);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(0);
        expect(await publishedNumbers()).toEqual([1]);
        expect((await service.detail(first.slug)).status).toBe("PUBLISHED");
    });

    test("T12.12 the create resend after another session deleted the draft returns the first draft; no draft exists", async () => {
        const key = newKey();
        const first = await createDraft(MANAGER, key);
        await service.remove(first.slug, { expected_version: first.version, idempotency_key: newKey() }, OTHER_MANAGER);

        const resend = await createDraft(MANAGER, key);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(0);
        await expect(service.detail(first.slug)).rejects.toMatchObject({ statusCode: 404, code: "SAMPLING_STANDARD_NOT_FOUND" });
    });
});
