import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { createReplayDatabase, insertRow, readMigration, type ReplayDatabase } from "./qc-migration-replay.js";

// bun run --cwd apps/api test:migration
// T13 (BR13, BR17; D01, D11, D13, T04; R3, R4, R5): M1 `20261231080000_purchase_estimate_enum_values` and M2
// `20261231080100_purchase_estimate_legacy_move`. A disposable database gets every migration before M1 and two old legacy rows,
// then the real M1 and M2 run on it (the test database is never changed). The cases run in one transaction that always rolls back.
// Each refusal runs in a savepoint (L480) and each case asserts the SQLSTATE and the constraint name (L641).
// Parent rows (sign-off, Prodev Projection, account) are written with foreign keys off: `session_replication_role = replica`
// switches off only the foreign key triggers; CHECK rules and unique indexes stay on.
const BEFORE_M1 = "20261231070200_po_transaction_control_notification_source";
const M1 = "20261231080000_purchase_estimate_enum_values";
const M2 = "20261231080100_purchase_estimate_legacy_move";
const SLOW = 240_000;
const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";

const OLD_EVENT_TYPES = [
    "DRAFT_PO_CREATED",
    "PO_ALLOCATED",
    "DRAFT_PO_DELETED",
    "WO_MOVED_OUT",
    "WO_MOVED_IN",
    "DRAFT_PO_SUPPLIER_CHANGED",
    "DRAFT_PO_MERGED",
    "DRAFT_PO_SPLIT",
    "DRAFT_PO_WO_RETURNED",
    "DRAFT_PO_ADJUSTED",
] as const;
const PO_EVENT_TYPES: ReadonlySet<string> = new Set(OLD_EVENT_TYPES.filter((type) => !type.startsWith("WO_MOVED")));
const PO_EVENT = { po_slug: "pe-po", po_number: "POL20261201001", supplier_name: "Supplier", sign_off_id: "pe-sign-off" };

type Refusal = { code?: string; message: string; constraint?: string };

let replay: ReplayDatabase;
let client: Client;
let oldLegacyRows: { id: string; moved_at: Date | null }[] = [];

/** Runs `action` in a savepoint. Returns the refusal of the database, or null when the statement passed. */
async function attempt(action: () => Promise<unknown>): Promise<Refusal | null> {
    await client.query("SAVEPOINT attempt_probe");
    try {
        await action();
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT attempt_probe");
        const failure = error as Refusal;
        return { message: failure.message, ...(failure.code !== undefined && { code: failure.code }), ...(failure.constraint !== undefined && { constraint: failure.constraint }) };
    }
    await client.query("RELEASE SAVEPOINT attempt_probe");
    return null;
}

async function expectRefused(action: () => Promise<unknown>, code: string, constraint: string): Promise<void> {
    const refused = await attempt(action);

    expect(refused?.constraint).toBe(constraint);
    expect(refused?.code).toBe(code);
}

type Shape = { scope: "RM_GROUP" | "PRODEV" | "DISCONTINUE"; planning_group: string | null; prodev_projection_id: string | null };
const RM_GROUP = (group: string): Shape => ({ scope: "RM_GROUP", planning_group: group, prodev_projection_id: null });
const PRODEV = (projection: string): Shape => ({ scope: "PRODEV", planning_group: null, prodev_projection_id: projection });
const DISCONTINUE: Shape = { scope: "DISCONTINUE", planning_group: null, prodev_projection_id: null };

const insertEvent = (type: string, shape: Shape, over: Record<string, unknown> = {}): Promise<void> =>
    insertRow(client, "recommendation_unit_events", { id: randomUUID(), event_type: type, ...shape, month: 11, year: 2026, actor_email: "pe@test.local", ...over });

const insertSignOff = (role: "MAKER" | "APPROVER", over: Record<string, unknown> = {}): Promise<void> =>
    insertRow(client, "recommendation_sign_offs", {
        id: randomUUID(),
        ...RM_GROUP("FFO"),
        month: 11,
        year: 2026,
        role,
        ended_at: new Date(),
        ended_by: "pe@test.local",
        end_reason: "LEGACY_MOVED",
        end_note: null,
        ...over,
    });

async function enumLabels(typeName: string): Promise<string[]> {
    const { rows } = await client.query<{ enumlabel: string }>(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = $1 ORDER BY e.enumsortorder`,
        [typeName],
    );
    return rows.map((row) => row.enumlabel);
}

beforeAll(async () => {
    replay = await createReplayDatabase("pe_move", BEFORE_M1);
    client = replay.client;
    // Two old legacy rows (one per scope shape) exist before M2 runs.
    await insertRow(client, "recommendation_legacy_units", { id: randomUUID(), ...RM_GROUP("FFO"), month: 11, year: 2026 });
    await insertRow(client, "recommendation_legacy_units", { id: randomUUID(), ...DISCONTINUE, month: 11, year: 2026 });
    expect(await enumLabels("RecommendationUnitEventType")).not.toContain("LEGACY_MOVED");
    // One simple query for each migration, no transaction from the harness: M1 commits before M2 uses the new value.
    await client.query(readMigration(M1));
    await client.query(readMigration(M2));
    oldLegacyRows = (await client.query<{ id: string; moved_at: Date | null }>(`SELECT id, moved_at FROM recommendation_legacy_units ORDER BY id`)).rows;
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica");
}, SLOW);

beforeEach(async () => {
    await client.query("SAVEPOINT test_case");
});

afterEach(async () => {
    await client.query("ROLLBACK TO SAVEPOINT test_case");
    await client.query("RELEASE SAVEPOINT test_case");
});

afterAll(async () => {
    try {
        await client?.query("ROLLBACK");
    } finally {
        await replay?.drop();
    }
}, SLOW);

describe("M1: the two enum types gain LEGACY_MOVED and no other value", () => {
    test("RecommendationSignOffEndReason ends with LEGACY_MOVED", async () => {
        expect(await enumLabels("RecommendationSignOffEndReason")).toEqual(["REVOKED", "REPLACED_STALE", "REJECTED", "REVISED", "EMPTY_ENDED", "LEGACY_MOVED"]);
    });

    test("RecommendationUnitEventType ends with LEGACY_MOVED", async () => {
        expect(await enumLabels("RecommendationUnitEventType")).toEqual([...OLD_EVENT_TYPES, "LEGACY_MOVED"]);
    });
});

describe("M2: moved_at (BR13)", () => {
    test("is a nullable column without a default", async () => {
        const { rows } = await client.query<{ is_nullable: string; column_default: string | null; data_type: string }>(
            `SELECT is_nullable, column_default, data_type FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'recommendation_legacy_units' AND column_name = 'moved_at'`,
        );

        expect(rows).toEqual([{ is_nullable: "YES", column_default: null, data_type: "timestamp without time zone" }]);
    });

    test("every old row stays null after M2", () => {
        expect(oldLegacyRows).toHaveLength(2);
        expect(oldLegacyRows.every((row) => row.moved_at === null)).toBe(true);
    });

    test("a new legacy row without moved_at is null", async () => {
        await insertRow(client, "recommendation_legacy_units", { id: "pe-new-legacy", ...RM_GROUP("TESTER"), month: 12, year: 2026 });
        const { rows } = await client.query<{ moved_at: Date | null }>(`SELECT moved_at FROM recommendation_legacy_units WHERE id = 'pe-new-legacy'`);

        expect(rows).toEqual([{ moved_at: null }]);
    });
});

describe("M2: recommendation_unit_events_legacy_move_event_check (R4, BR17)", () => {
    const BARE: [string, Record<string, unknown>][] = [
        ["work_order_id", { work_order_id: 1 }],
        ["po_slug", { po_slug: "pe-po" }],
        ["po_number", { po_number: "POL20261201001" }],
        ["supplier_name", { supplier_name: "Supplier" }],
        ["sign_off_id", { sign_off_id: "pe-sign-off" }],
        ["note", { note: "moved" }],
    ];

    test("a LEGACY_MOVED event with only the unit identity inserts", async () => {
        expect(await attempt(() => insertEvent("LEGACY_MOVED", RM_GROUP("FFO")))).toBeNull();
    });

    for (const [column, over] of BARE) {
        test(`a LEGACY_MOVED event with ${column} fails the check`, async () => {
            await expectRefused(() => insertEvent("LEGACY_MOVED", RM_GROUP("FFO"), over), CHECK_VIOLATION, "recommendation_unit_events_legacy_move_event_check");
        });
    }

    test("every old event type still inserts with its own shape", async () => {
        for (const type of OLD_EVENT_TYPES) {
            const over = PO_EVENT_TYPES.has(type) ? PO_EVENT : { work_order_id: 7 };
            expect(await attempt(() => insertEvent(type, RM_GROUP("FFO"), over))).toBeNull();
        }
    });
});

describe("M2: one LEGACY_MOVED event per unit (R3, N2)", () => {
    test("a second event of one RM group unit fails the RM group partial unique", async () => {
        await insertEvent("LEGACY_MOVED", RM_GROUP("FFO"));

        await expectRefused(() => insertEvent("LEGACY_MOVED", RM_GROUP("FFO")), UNIQUE_VIOLATION, "recommendation_unit_events_legacy_move_rm_group_key");
    });

    test("a second event of one Prodev unit fails the Prodev partial unique", async () => {
        await insertEvent("LEGACY_MOVED", PRODEV("pe-projection"));

        await expectRefused(() => insertEvent("LEGACY_MOVED", PRODEV("pe-projection")), UNIQUE_VIOLATION, "recommendation_unit_events_legacy_move_prodev_key");
    });

    test("a second event of the Discontinue unit fails the Discontinue partial unique", async () => {
        await insertEvent("LEGACY_MOVED", DISCONTINUE);

        await expectRefused(() => insertEvent("LEGACY_MOVED", DISCONTINUE), UNIQUE_VIOLATION, "recommendation_unit_events_legacy_move_discontinue_key");
    });

    test("another month, another group, and another projection insert beside the first event", async () => {
        await insertEvent("LEGACY_MOVED", RM_GROUP("FFO"));
        await insertEvent("LEGACY_MOVED", PRODEV("pe-projection"));

        expect(await attempt(() => insertEvent("LEGACY_MOVED", RM_GROUP("FFO"), { month: 12 }))).toBeNull();
        expect(await attempt(() => insertEvent("LEGACY_MOVED", RM_GROUP("FP_LOCAL")))).toBeNull();
        expect(await attempt(() => insertEvent("LEGACY_MOVED", PRODEV("pe-other-projection")))).toBeNull();
    });

    test("one Discontinue event and four RM group events of one month insert together (G3)", async () => {
        await insertEvent("LEGACY_MOVED", DISCONTINUE);
        for (const group of ["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"]) await insertEvent("LEGACY_MOVED", RM_GROUP(group));
        const { rows } = await client.query<{ count: string }>(`SELECT count(*)::text AS count FROM recommendation_unit_events WHERE event_type = 'LEGACY_MOVED' AND month = 11 AND year = 2026`);

        expect(rows[0]!.count).toBe("5");
    });

    test("a LEGACY_MOVED event does not collide with an event of another type on the same unit", async () => {
        await insertEvent("WO_MOVED_OUT", DISCONTINUE, { work_order_id: 7 });

        expect(await attempt(() => insertEvent("LEGACY_MOVED", DISCONTINUE))).toBeNull();
    });
});

describe("recommendation_sign_offs end shape with LEGACY_MOVED (R5)", () => {
    test("an end_note on a LEGACY_MOVED end fails recommendation_sign_offs_end_note_check", async () => {
        await expectRefused(() => insertSignOff("MAKER", { end_note: "moved" }), CHECK_VIOLATION, "recommendation_sign_offs_end_note_check");
    });

    test("a MAKER end LEGACY_MOVED without end_note inserts", async () => {
        expect(await attempt(() => insertSignOff("MAKER"))).toBeNull();
    });

    test("an APPROVER end LEGACY_MOVED without end_note inserts", async () => {
        expect(await attempt(() => insertSignOff("APPROVER"))).toBeNull();
    });
});
