import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import { qcRequestHash, qcScope, type QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import type { ResponseQCSamplingStandardDTO } from "../../../modules/application/qc/sampling-standard/sampling-standard.schema.js";
import * as service from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    backendPidOf,
    checkViolation,
    commitTemplateVersion,
    connectTestClient,
    createInputFor,
    eventInsert,
    isRowLockWait,
    outcome,
    publishUpdate,
    samplingState,
    saveInputFrom,
    sql,
    waitForLockWait,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.idempotency.test.ts
// Cases T11.16 to T11.19 of docs/plans/2026-12-04-qc-sampling-standard.md: the key lock, the replay before the state
// guards, the key conflict and scope, and the event rows of create, save, and delete (S11, S14, AB8, AB14, L232, L469).
// A held-lock case waits through pg_locks and pg_blocking_pids, never by a fixed sleep (plan N3).
// Each case starts from cleanupQcRows() and the file ends with it: a published version has no scoped delete (L494).

const MANAGER: QCActor = { id: TEST_SUPERADMIN_ID, email: "qc-sampling-manager@test.local", perms: [], is_system: false };
const OTHER_MANAGER: QCActor = { id: TEST_STAFF_ID, email: "qc-sampling-other@test.local", perms: [], is_system: false };
const IDEMPOTENCY_CONFLICT = { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" };
const APPEND_ONLY = "qc_sampling_standard_events_append_only";

let observer: Client;
let holder: Client;
let holderPid: number;

beforeAll(async () => {
    observer = await connectTestClient();
    holder = await connectTestClient();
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
const createDraft = (key = newKey(), actor: QCActor = MANAGER) => service.create(createInputFor(key), actor);
const deleteInput = (version: { version: number }, key = newKey()) => ({ expected_version: version.version, idempotency_key: key });

const countOf = async (query: ReturnType<typeof sql>): Promise<number> => {
    const { rows } = await observer.query<{ total: number }>(query);
    return rows[0]!.total;
};
const draftCount = () => countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standards" WHERE "status" = 'DRAFT'`);
const eventCount = () => countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events"`);
const eventsOfKey = (key: string) =>
    countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key.toLowerCase()}::uuid`);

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

/** Fills the two document fields of a template draft, so another session can publish it. */
const makePublishable = async (draft: ResponseQCSamplingStandardDTO, actor: QCActor = OTHER_MANAGER) =>
    service.save(draft.slug, saveInputFrom(draft, { document_code: "IK.QC.01.01", revision: "01" }), actor);
const publishBySql = async (slug: string, versionNumber = 1): Promise<void> => {
    const { rows } = await observer.query<{ id: string }>(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${slug}`);
    await observer.query(publishUpdate(rows[0]!.id, versionNumber));
};

const settle = <T>(pending: Promise<T>): Promise<{ value: T } | { error: unknown }> =>
    pending.then((value) => ({ value }), (error: unknown) => ({ error }));
const valueOf = <T>(settled: { value: T } | { error: unknown }): T => {
    if ("value" in settled) return settled.value;
    throw settled.error;
};

// ─── T11.16 key lock (AB8, N3) ───────────────────────────────────────────────

describe("T11.16 key lock: two sends of one key, the second one waits on the advisory lock (AB8, N3)", () => {
    test("T11.16 create: the first send waits for the held table lock, the second for the key lock; one draft, one event, the stored first result", async () => {
        const key = newKey();
        await holder.query(sql`BEGIN`);
        await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE ROW EXCLUSIVE MODE`);

        const first = settle(createDraft(key));
        const firstWait = await waitForLockWait(observer, (wait) => wait.locktype === "relation" && wait.blockers.includes(holderPid), "the first create waits for the table lock");
        const second = settle(createDraft(key));
        await waitForLockWait(observer, (wait) => wait.locktype === "advisory" && wait.blockers.includes(firstWait.pid), "the second create waits for the key lock");
        await holder.query(sql`ROLLBACK`);
        const [firstAnswer, secondAnswer] = [valueOf(await first), valueOf(await second)];

        expect(firstAnswer.replayed).toBe(false);
        expect(secondAnswer).toEqual({ ...firstAnswer, replayed: true });
        expect(await draftCount()).toBe(1);
        expect(await eventsOfKey(key)).toBe(1);
    });

    test("T11.16 save: the first send waits for the held row lock, the second for the key lock; one change, one event, the stored first result", async () => {
        const draft = await createDraft();
        const key = newKey();
        const input = saveInputFrom(draft, { notes: "Simpan sekali", idempotency_key: key });
        await holder.query(sql`BEGIN`);
        await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${draft.slug} FOR UPDATE`);

        const first = settle(service.save(draft.slug, input, MANAGER));
        const firstWait = await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), "the first save waits for the row lock");
        const second = settle(service.save(draft.slug, input, MANAGER));
        await waitForLockWait(observer, (wait) => wait.locktype === "advisory" && wait.blockers.includes(firstWait.pid), "the second save waits for the key lock");
        await holder.query(sql`ROLLBACK`);
        const [firstAnswer, secondAnswer] = [valueOf(await first), valueOf(await second)];

        expect(firstAnswer.replayed).toBe(false);
        expect(secondAnswer).toEqual({ ...firstAnswer, replayed: true });
        expect((await service.detail(draft.slug)).version).toBe(draft.version + 1);
        expect(await eventsOfKey(key)).toBe(1);
    });

    test("T11.16 delete: the first send waits for the held row lock, the second for the key lock; one delete, one event, the stored first result", async () => {
        const draft = await createDraft();
        const key = newKey();
        await holder.query(sql`BEGIN`);
        await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${draft.slug} FOR UPDATE`);

        const first = settle(service.remove(draft.slug, deleteInput(draft, key), MANAGER));
        const firstWait = await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), "the first delete waits for the row lock");
        const second = settle(service.remove(draft.slug, deleteInput(draft, key), MANAGER));
        await waitForLockWait(observer, (wait) => wait.locktype === "advisory" && wait.blockers.includes(firstWait.pid), "the second delete waits for the key lock");
        await holder.query(sql`ROLLBACK`);
        const [firstAnswer, secondAnswer] = [valueOf(await first), valueOf(await second)];

        expect(firstAnswer.replayed).toBe(false);
        expect(secondAnswer).toEqual({ ...firstAnswer, replayed: true });
        expect(await draftCount()).toBe(0);
        expect(await eventsOfKey(key)).toBe(1);
    });
});

// ─── T11.17 replay before the state guards (AB8, AC29, L232) ─────────────────

describe("T11.17 a plain resend returns the first result with replayed true and has one effect", () => {
    test("T11.17 create: the resend returns the first draft; one draft, one event", async () => {
        const key = newKey();
        const first = await createDraft(key);

        const resend = await createDraft(key);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(1);
        expect(await eventsOfKey(key)).toBe(1);
    });

    test("T11.17 save: the resend returns the first save; the version rose once, one event", async () => {
        const draft = await createDraft();
        const input = saveInputFrom(draft, { notes: "Simpan sekali" });
        const first = await service.save(draft.slug, input, MANAGER);

        const resend = await service.save(draft.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect((await service.detail(draft.slug)).version).toBe(draft.version + 1);
        expect(await eventsOfKey(input.idempotency_key)).toBe(1);
    });

    test("T11.17 delete: the resend returns the first delete; one event", async () => {
        const draft = await createDraft();
        const input = deleteInput(draft);
        const first = await service.remove(draft.slug, input, MANAGER);

        const resend = await service.remove(draft.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(0);
        expect(await eventsOfKey(input.idempotency_key)).toBe(1);
    });
});

describe("T11.17 another session changes the state after the first send; the resend still returns the first result", () => {
    test("T11.17 create, then another session saves the draft, which stays DRAFT: no 409 SAMPLING_STANDARD_DRAFT_EXISTS", async () => {
        const key = newKey();
        const first = await createDraft(key);
        await service.save(first.slug, saveInputFrom(first, { notes: "Sesi lain" }), OTHER_MANAGER);

        const resend = await createDraft(key);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(1);
    });

    test("T11.17 create, then another session publishes the draft: no second draft", async () => {
        const key = newKey();
        const first = await createDraft(key);
        await makePublishable(first);
        await publishBySql(first.slug);

        const resend = await createDraft(key);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(0);
    });

    test("T11.17 create, then another session deletes the draft: no second draft", async () => {
        const key = newKey();
        const first = await createDraft(key);
        await service.remove(first.slug, deleteInput(first), OTHER_MANAGER);

        const resend = await createDraft(key);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(0);
    });

    test("T11.17 save, then another session saves again, so expected_version is old: no 409 STALE_VERSION", async () => {
        const draft = await createDraft();
        const input = saveInputFrom(draft, { notes: "Simpan pertama" });
        const first = await service.save(draft.slug, input, MANAGER);
        await service.save(draft.slug, saveInputFrom(first, { notes: "Sesi lain" }), OTHER_MANAGER);

        const resend = await service.save(draft.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect((await service.detail(draft.slug)).notes).toBe("Sesi lain");
    });

    test("T11.17 save, then another session publishes the draft: no 409 SAMPLING_STANDARD_PUBLISHED", async () => {
        const draft = await createDraft();
        const input = saveInputFrom(draft, { document_code: "IK.QC.01.01", revision: "01" });
        const first = await service.save(draft.slug, input, MANAGER);
        await publishBySql(draft.slug);

        const resend = await service.save(draft.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect((await service.detail(draft.slug)).status).toBe("PUBLISHED");
    });

    test("T11.17 save, then another session deletes the draft: no 404 SAMPLING_STANDARD_NOT_FOUND", async () => {
        const draft = await createDraft();
        const input = saveInputFrom(draft, { notes: "Simpan pertama" });
        const first = await service.save(draft.slug, input, MANAGER);
        await service.remove(draft.slug, deleteInput(first), OTHER_MANAGER);

        const resend = await service.save(draft.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(0);
    });

    test("T11.17 delete, and the first delete removed the slug: no 404 SAMPLING_STANDARD_NOT_FOUND", async () => {
        const draft = await createDraft();
        const input = deleteInput(draft);
        const first = await service.remove(draft.slug, input, MANAGER);

        const resend = await service.remove(draft.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
    });

    test("T11.17 delete, then another session creates a new draft with another slug: no 404 SAMPLING_STANDARD_NOT_FOUND, and the new draft stays", async () => {
        const draft = await createDraft();
        const input = deleteInput(draft);
        const first = await service.remove(draft.slug, input, MANAGER);
        const next = await createDraft(newKey(), OTHER_MANAGER);

        const resend = await service.remove(draft.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect((await service.detail(next.slug)).status).toBe("DRAFT");
        expect(await draftCount()).toBe(1);
    });
});

// ─── T11.18 key conflict and scope (AB8, T08) ────────────────────────────────

describe("T11.18 key conflict and scope (AB8, T08)", () => {
    test("T11.18 one key with another body on save answers 409 IDEMPOTENCY_CONFLICT before the stale refusal; nothing stored", async () => {
        const draft = await createDraft();
        const input = saveInputFrom(draft, { notes: "Isi pertama" });
        await service.save(draft.slug, input, MANAGER);
        const before = await samplingState(observer);

        // expected_version is old now, so a state check would answer 409 STALE_VERSION.
        await expect(service.save(draft.slug, { ...input, notes: "Isi lain" }, MANAGER)).rejects.toMatchObject(IDEMPOTENCY_CONFLICT);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11.18 one key with another slug on save answers 409 IDEMPOTENCY_CONFLICT before the published refusal; nothing stored", async () => {
        const published = await commitTemplateVersion(observer, 1);
        const draft = await createDraft();
        const input = saveInputFrom(draft, { notes: "Isi pertama" });
        await service.save(draft.slug, input, MANAGER);
        const before = await samplingState(observer);

        await expect(service.save(published.slug, input, MANAGER)).rejects.toMatchObject(IDEMPOTENCY_CONFLICT);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11.18 one key with another slug on delete answers 409 IDEMPOTENCY_CONFLICT before the published refusal; nothing stored", async () => {
        const published = await commitTemplateVersion(observer, 1);
        const draft = await createDraft();
        const input = deleteInput(draft);
        await service.remove(draft.slug, input, MANAGER);
        const before = await samplingState(observer);

        await expect(service.remove(published.slug, input, MANAGER)).rejects.toMatchObject(IDEMPOTENCY_CONFLICT);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11.18 one key with another expected_version in the delete query answers 409 IDEMPOTENCY_CONFLICT before the not-found refusal", async () => {
        const draft = await createDraft();
        const input = deleteInput(draft);
        await service.remove(draft.slug, input, MANAGER);
        const before = await samplingState(observer);

        await expect(service.remove(draft.slug, { ...input, expected_version: input.expected_version + 1 }, MANAGER)).rejects.toMatchObject(IDEMPOTENCY_CONFLICT);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11.18 create: one key in upper case and in lower case is one key", async () => {
        const key = newKey();
        const first = await createDraft(key.toUpperCase());

        const resend = await createDraft(key.toLowerCase());

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await draftCount()).toBe(1);
        expect((await eventOfKey(key)).idempotency_key).toBe(key.toLowerCase());
    });

    test("T11.18 save: one key in upper case and in lower case is one key", async () => {
        const draft = await createDraft();
        const key = newKey();
        const input = saveInputFrom(draft, { notes: "Huruf besar", idempotency_key: key.toUpperCase() });
        const first = await service.save(draft.slug, input, MANAGER);

        const resend = await service.save(draft.slug, { ...input, idempotency_key: key.toLowerCase() }, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await eventsOfKey(key)).toBe(1);
    });

    test("T11.18 delete: one key in upper case and in lower case is one key", async () => {
        const draft = await createDraft();
        const key = newKey();
        const first = await service.remove(draft.slug, deleteInput(draft, key.toUpperCase()), MANAGER);

        const resend = await service.remove(draft.slug, deleteInput(draft, key.toLowerCase()), MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await eventsOfKey(key)).toBe(1);
    });

    // The key column is a UUID, so the database folds the case of the read and of the stored row by itself. The key
    // lock hashes text, so only a parallel pair proves that the lock uses the one lower-case form too (L469).
    test("T11.18 create: an upper-case send and a lower-case send of one key take one key lock; the second waits for it and replays", async () => {
        const key = newKey();
        await holder.query(sql`BEGIN`);
        await holder.query(sql`LOCK TABLE "qc_sampling_standards" IN SHARE ROW EXCLUSIVE MODE`);

        const first = settle(createDraft(key.toUpperCase()));
        const firstWait = await waitForLockWait(observer, (wait) => wait.locktype === "relation" && wait.blockers.includes(holderPid), "the upper-case create waits for the table lock");
        const second = settle(createDraft(key.toLowerCase()));
        await waitForLockWait(observer, (wait) => wait.locktype === "advisory" && wait.blockers.includes(firstWait.pid), "the lower-case create waits for the key lock of the upper-case create");
        await holder.query(sql`ROLLBACK`);
        const [firstAnswer, secondAnswer] = [valueOf(await first), valueOf(await second)];

        expect(secondAnswer).toEqual({ ...firstAnswer, replayed: true });
        expect(await draftCount()).toBe(1);
        expect(await eventsOfKey(key)).toBe(1);
    });

    test("T11.18 create: the key of actor A sent by actor B is a first send of B, not a replay", async () => {
        const key = newKey();
        const ofA = await createDraft(key, MANAGER);
        await service.remove(ofA.slug, deleteInput(ofA), MANAGER);

        const ofB = await createDraft(key, OTHER_MANAGER);

        expect(ofB.replayed).toBe(false);
        expect(ofB.slug).not.toBe(ofA.slug);
        expect(ofB.created_by).toBe(OTHER_MANAGER.email);
        expect(await eventsOfKey(key)).toBe(2);
    });

    test("T11.18 save: the key of actor A sent by actor B is a first send of B: the stale refusal of B, not the replay of A", async () => {
        const draft = await createDraft();
        const input = saveInputFrom(draft, { notes: "Aktor A" });
        await service.save(draft.slug, input, MANAGER);

        await expect(service.save(draft.slug, input, OTHER_MANAGER)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });

    test("T11.18 delete: the key of actor A sent by actor B is a first send of B: the not-found refusal of B, not the replay of A", async () => {
        const draft = await createDraft();
        const input = deleteInput(draft);
        await service.remove(draft.slug, input, MANAGER);

        await expect(service.remove(draft.slug, input, OTHER_MANAGER)).rejects.toMatchObject({ statusCode: 404, code: "SAMPLING_STANDARD_NOT_FOUND" });
    });
});

// ─── T11.19 events (S14, AB14) ───────────────────────────────────────────────

describe("T11.19 events (S14)", () => {
    test("T11.19 create stores after_state with the matrix and no before_state, with the actor, the key, and the first answer", async () => {
        const key = newKey();
        const draft = await createDraft(key.toUpperCase());

        const event = await eventOfKey(key);

        expect(event).toMatchObject({
            event_type: "CREATED", standard_slug: draft.slug, actor_id: MANAGER.id, actor_email: MANAGER.email,
            idempotency_scope: `QC_SAMPLING_STANDARD_CREATE:${MANAGER.id}`, idempotency_key: key.toLowerCase(), before_state: null,
        });
        expect(event.request_hash).toMatch(/^[0-9a-f]{64}$/);
        expect(event.after_state).toEqual(stateOf(draft));
        expect(event.result).toEqual(answerOf(draft));
    });

    test("T11.19 save stores before_state with the old header and matrix, and after_state with the new ones", async () => {
        const draft = await createDraft();
        const input = saveInputFrom(draft, {
            notes: "Catatan baru", default_level: "III",
            ranges: saveInputFrom(draft).ranges.map((range) => ({ ...range, cells: range.cells.map((cell) => ({ ...cell, sample_size: cell.sample_size + 1 })) })),
        });

        const saved = await service.save(draft.slug, input, MANAGER);
        const event = await eventOfKey(input.idempotency_key);

        expect(event.event_type).toBe("UPDATED");
        expect(event.idempotency_scope).toBe(`QC_SAMPLING_STANDARD_SAVE:${MANAGER.id}`);
        expect(event.before_state).toEqual(stateOf(draft));
        expect(event.after_state).toEqual(stateOf(saved));
        expect(event.result).toEqual(answerOf(saved));
    });

    test("T11.19 delete stores before_state with the matrix and no after_state", async () => {
        const draft = await createDraft();
        const saved = await service.save(draft.slug, saveInputFrom(draft, { notes: "Sebelum hapus" }), MANAGER);
        const input = deleteInput(saved);

        const deleted = await service.remove(draft.slug, input, MANAGER);
        const event = await eventOfKey(input.idempotency_key);

        expect(event).toMatchObject({ event_type: "DELETED", standard_slug: draft.slug, after_state: null, idempotency_scope: `QC_SAMPLING_STANDARD_DELETE:${MANAGER.id}` });
        expect(event.before_state).toEqual(stateOf(saved));
        expect((event.before_state as { ranges: unknown[] }).ranges).toHaveLength(15);
        expect(event.result).toEqual(answerOf(deleted));
    });

    const refusals: Array<{ name: string; refuse: (draft: ResponseQCSamplingStandardDTO, published: string) => Promise<unknown> }> = [
        { name: "a second create", refuse: () => createDraft() },
        { name: "a stale save", refuse: (draft) => service.save(draft.slug, saveInputFrom({ ...draft, version: draft.version + 1 }), MANAGER) },
        { name: "a save of a published version", refuse: (draft, published) => service.save(published, saveInputFrom(draft), MANAGER) },
        { name: "a stale delete", refuse: (draft) => service.remove(draft.slug, { expected_version: draft.version + 1, idempotency_key: newKey() }, MANAGER) },
        { name: "a delete of an unknown slug", refuse: () => service.remove("qcs-unknown-slug", { expected_version: 1, idempotency_key: newKey() }, MANAGER) },
    ];
    for (const row of refusals) {
        test(`T11.19 a refused write stores no event: ${row.name}`, async () => {
            const published = await commitTemplateVersion(observer, 1);
            const draft = await createDraft();
            const events = await eventCount();

            await expect(row.refuse(draft, published.slug)).rejects.toMatchObject({ statusCode: expect.any(Number) });

            expect(await eventCount()).toBe(events);
        });
    }

    test("T11.19 after a refused direct update and delete of the event row, a replay still returns the first result (AB14)", async () => {
        const key = newKey();
        const first = await createDraft(key);

        const update = await outcome(observer, sql`UPDATE "qc_sampling_standard_events" SET "result" = '{"slug":"forged"}'::jsonb WHERE "idempotency_key" = ${key}::uuid`);
        const remove = await outcome(observer, sql`DELETE FROM "qc_sampling_standard_events" WHERE "idempotency_key" = ${key}::uuid`);
        const resend = await createDraft(key);

        expect(update).toMatchObject(checkViolation(APPEND_ONLY));
        expect(remove).toMatchObject(checkViolation(APPEND_ONLY));
        expect(resend).toEqual({ ...first, replayed: true });
        expect(await eventsOfKey(key)).toBe(1);
    });
});

// ─── Plan 2026-12-09 T9 (N7): idempotency of set default, archive, restore; BR20 ─

// Plan 2026-12-21 T11: "Jadikan Default Uji Khusus" (special-test BR6) is the fourth transition, with the body of set default.
type Transition = "setDefault" | "archive" | "restore" | "setSpecialDefault";
type TransitionInput = { expected_version: number; idempotency_key: string };
const transitionInput = (version: { version: number }, key = newKey()): TransitionInput => ({ expected_version: version.version, idempotency_key: key });
const transitionOf = (action: Transition) => (slug: string, input: TransitionInput, actor: QCActor) => service[action](slug, input, actor);

/**
 * Version 1 is the default; version 2 is the target: PUBLISHED for set default and archive, ARCHIVED for restore.
 * Returns the target with its row version.
 */
const transitionTarget = async (action: Transition): Promise<ResponseQCSamplingStandardDTO> => {
    await commitTemplateVersion(observer, 1);
    const target = await commitTemplateVersion(observer, 2);
    if (action === "restore") await observer.query(sql`UPDATE "qc_sampling_standards" SET "status" = 'ARCHIVED' WHERE "id" = ${target.id}`);
    return service.detail(target.slug);
};

const EFFECTS: Record<Transition, { event: string; state: (version: ResponseQCSamplingStandardDTO) => [string, boolean] }> = {
    setDefault: { event: "DEFAULT_SET", state: (version) => [version.status, version.is_default] },
    archive: { event: "ARCHIVED", state: (version) => [version.status, version.is_default] },
    restore: { event: "RESTORED", state: (version) => [version.status, version.is_default] },
    setSpecialDefault: { event: "SPECIAL_DEFAULT_SET", state: (version) => [version.status, version.is_special_default === true] },
};
const EXPECTED_STATE: Record<Transition, [string, boolean]> = {
    setDefault: ["PUBLISHED", true],
    archive: ["ARCHIVED", false],
    restore: ["PUBLISHED", false],
    setSpecialDefault: ["PUBLISHED", true],
};
const eventsOfType = (type: string) => countOf(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standard_events" WHERE "event_type"::text = ${type}`);

for (const action of ["setDefault", "archive", "restore", "setSpecialDefault"] as const) {
    const write = transitionOf(action);

    describe(`T9 ${action}: idempotency (AB9, S11, T08)`, () => {
        test(`T9 ${action}: the first send waits for the held row lock, the resend for the key lock; the resend gets the first result, one effect (AB9)`, async () => {
            const target = await transitionTarget(action);
            const key = newKey();
            await holder.query(sql`BEGIN`);
            await holder.query(sql`SELECT "id" FROM "qc_sampling_standards" WHERE "slug" = ${target.slug} FOR UPDATE`);

            const first = settle(write(target.slug, transitionInput(target, key), MANAGER));
            const firstWait = await waitForLockWait(observer, (wait) => isRowLockWait(wait) && wait.blockers.includes(holderPid), `the first ${action} waits for the row lock`);
            const second = settle(write(target.slug, transitionInput(target, key), MANAGER));
            await waitForLockWait(observer, (wait) => wait.locktype === "advisory" && wait.blockers.includes(firstWait.pid), `the resend of ${action} waits for the key lock`);
            await holder.query(sql`ROLLBACK`);
            const [firstAnswer, secondAnswer] = [valueOf(await first), valueOf(await second)];

            expect(firstAnswer.replayed).toBe(false);
            expect(EFFECTS[action].state(firstAnswer)).toEqual(EXPECTED_STATE[action]);
            expect(secondAnswer).toEqual({ ...firstAnswer, replayed: true });
            expect(await eventsOfKey(key)).toBe(1);
            expect(await eventsOfType(EFFECTS[action].event)).toBe(1);
        });

        test(`T9 ${action}: the same key with another expected_version answers 409 IDEMPOTENCY_CONFLICT before any state rule; nothing stored`, async () => {
            const target = await transitionTarget(action);
            const key = newKey();
            await write(target.slug, transitionInput(target, key), MANAGER);
            const before = await samplingState(observer);

            await expect(write(target.slug, { expected_version: target.version + 5, idempotency_key: key }, MANAGER)).rejects.toMatchObject(IDEMPOTENCY_CONFLICT);

            expect(await samplingState(observer)).toBe(before);
        });

        test(`T9 ${action}: the key of actor A sent by actor B is a first send of B, not the replay of A`, async () => {
            const target = await transitionTarget(action);
            const key = newKey();
            const first = await write(target.slug, transitionInput(target, key), MANAGER);

            const refusal = await settle(write(target.slug, transitionInput(target, key), OTHER_MANAGER));

            // B sends the old row version of A's first send: a first send of B meets the changed row.
            expect(refusal).toMatchObject({ error: { statusCode: 409 } });
            expect(first.replayed).toBe(false);
            expect(await eventsOfKey(key)).toBe(1);
        });

        test(`T9 ${action}: two identical parallel sends give one effect and the same answer`, async () => {
            const target = await transitionTarget(action);
            const key = newKey();

            const answers = await Promise.all([write(target.slug, transitionInput(target, key), MANAGER), write(target.slug, transitionInput(target, key), MANAGER)]);

            expect(answers.map((answer) => answer.replayed).sort()).toEqual([false, true]);
            const { replayed: _first, ...one } = answers[0]!;
            const { replayed: _second, ...other } = answers[1]!;
            expect(one).toEqual(other);
            expect(await eventsOfKey(key)).toBe(1);
            expect(await eventsOfType(EFFECTS[action].event)).toBe(1);
        });
    });
}

describe("T11 setSpecialDefault: the replay lookup runs before the state guards (special-test BR6, S11, L232)", () => {
    test("T11 a mark, then another session moves the mark on: the resend returns the first result with replayed true, not 409 STALE_VERSION", async () => {
        const target = await transitionTarget("setSpecialDefault");
        const other = await service.detail((await commitTemplateVersion(observer, 3)).slug);
        const input = transitionInput(target);
        const first = await service.setSpecialDefault(target.slug, input, MANAGER);
        await service.setSpecialDefault(other.slug, transitionInput(other), OTHER_MANAGER);

        const resend = await service.setSpecialDefault(target.slug, input, MANAGER);

        expect(resend).toEqual({ ...first, replayed: true });
        expect(await eventsOfKey(input.idempotency_key)).toBe(1);
        expect((await service.detail(other.slug)).is_special_default).toBe(true);
    });

    test("T11 after the replay lookup finds no event, a new key with the old row version answers 409 STALE_VERSION; nothing stored", async () => {
        const target = await transitionTarget("setSpecialDefault");
        await service.setSpecialDefault(target.slug, transitionInput(target), MANAGER);
        const before = await samplingState(observer);

        await expect(service.setSpecialDefault(target.slug, transitionInput(target), MANAGER)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await samplingState(observer)).toBe(before);
    });

    test("T11 the stored event and the replay answer are the first answer; the event holds the request hash of slug and row version", async () => {
        const target = await transitionTarget("setSpecialDefault");
        const input = transitionInput(target);

        const first = await service.setSpecialDefault(target.slug, input, MANAGER);

        const event = await eventOfKey(input.idempotency_key);
        expect(event).toMatchObject({
            event_type: "SPECIAL_DEFAULT_SET",
            standard_slug: target.slug,
            actor_id: MANAGER.id,
            actor_email: MANAGER.email,
            idempotency_scope: qcScope("QC_SAMPLING_STANDARD_SET_SPECIAL_DEFAULT", MANAGER.id),
            request_hash: qcRequestHash({ slug: target.slug, expected_version: target.version }),
            result: answerOf(first),
            after_state: stateOf(first),
        });
    });
});

describe("T9 a resend of a write from before the deploy is not replayed (AC32, AC33, BR20)", () => {
    const REPLAY_UNAVAILABLE = { statusCode: 409, code: "IDEMPOTENCY_REPLAY_UNAVAILABLE" };
    const VALIDATION = { statusCode: 422, code: "VALIDATION_ERROR" };
    /** One event of `operation` for MANAGER, stored before plan 2026-12-09: result_version 1. */
    const oldEvent = (operation: string, key: string, standard: { id: string; slug: string }, requestHash = "a".repeat(64)) =>
        observer.query(eventInsert({
            event_type: operation === "QC_SAMPLING_STANDARD_CREATE" ? "CREATED" : "PUBLISHED",
            standard,
            idempotency_scope: qcScope(operation, MANAGER.id),
            idempotency_key: key,
            request_hash: requestHash,
            ...(operation !== "QC_SAMPLING_STANDARD_CREATE" && { before_state: { status: "DRAFT" } }),
            after_state: { status: operation === "QC_SAMPLING_STANDARD_CREATE" ? "DRAFT" : "PUBLISHED" },
            result_version: 1,
        }));

    test("T9 a Terbitkan resend with the hash of its first send answers 409 IDEMPOTENCY_REPLAY_UNAVAILABLE; the version is published once (AC32)", async () => {
        const version = await commitTemplateVersion(observer, 1);
        const key = newKey();
        await oldEvent("QC_SAMPLING_STANDARD_PUBLISH", key, version, qcRequestHash({ slug: version.slug, expected_version: 1 }));
        const before = await samplingState(observer);

        await expect(service.publish(version.slug, { expected_version: 1, idempotency_key: key }, MANAGER)).rejects.toMatchObject(REPLAY_UNAVAILABLE);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T9 an old Buat Versi Baru body (only the key) whose event is result_version 1 answers 409 IDEMPOTENCY_REPLAY_UNAVAILABLE; one draft stays (AC33)", async () => {
        const draft = await createDraft();
        const key = newKey();
        await oldEvent("QC_SAMPLING_STANDARD_CREATE", key, { id: crypto.randomUUID(), slug: draft.slug });
        const before = await samplingState(observer);

        await expect(service.createLegacy({ idempotency_key: key }, MANAGER)).rejects.toMatchObject(REPLAY_UNAVAILABLE);
        await expect(service.create(createInputFor(key), MANAGER)).rejects.toMatchObject(REPLAY_UNAVAILABLE);

        expect(await samplingState(observer)).toBe(before);
        expect(await draftCount()).toBe(1);
    });

    test("T9 the old create body with a key that has no event answers 422 VALIDATION_ERROR and writes nothing (AC33)", async () => {
        const before = await samplingState(observer);

        await expect(service.createLegacy({ idempotency_key: newKey() }, MANAGER)).rejects.toMatchObject(VALIDATION);

        expect(await samplingState(observer)).toBe(before);
        expect(await draftCount()).toBe(0);
    });

    test("T9 the old create body with the key of a new event answers 422 VALIDATION_ERROR, not its replay", async () => {
        const key = newKey();
        await createDraft(key);
        const before = await samplingState(observer);

        await expect(service.createLegacy({ idempotency_key: key }, MANAGER)).rejects.toMatchObject(VALIDATION);

        expect(await samplingState(observer)).toBe(before);
    });

    test("T9 the old save body (with effective_from, without name) answers 409 IDEMPOTENCY_REPLAY_UNAVAILABLE with a result_version 1 event, else 422; it writes nothing", async () => {
        const draft = await createDraft();
        const { name: _name, ...newBody } = saveInputFrom(draft);
        const oldBody = { ...newBody, aql: 2.5, effective_from: "2026-12-09" };
        const replayKey = newKey();
        await oldEvent("QC_SAMPLING_STANDARD_SAVE", replayKey, { id: crypto.randomUUID(), slug: draft.slug });
        const before = await samplingState(observer);

        await expect(service.saveLegacy(draft.slug, { ...oldBody, idempotency_key: replayKey }, MANAGER)).rejects.toMatchObject(REPLAY_UNAVAILABLE);
        await expect(service.saveLegacy(draft.slug, { ...oldBody, idempotency_key: newKey() }, MANAGER)).rejects.toMatchObject(VALIDATION);

        expect(await samplingState(observer)).toBe(before);
    });
});
