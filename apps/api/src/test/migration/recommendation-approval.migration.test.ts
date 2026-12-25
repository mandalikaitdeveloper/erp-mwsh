import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Client, DatabaseError } from "pg";
import { env } from "../../config/env.js";
import { runLegacyBackfill } from "../../../scripts/recommendation-legacy-backfill.js";
import { unitsOfWorkOrders, type WorkOrderRef } from "../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { createReplayDatabase, insertRow, migrationNames } from "./qc-migration-replay.js";

// T49 of docs/plans/2026-12-24-recommendation-approval.md: the contract of migrations A and B, and of the backfill script
// (docs/modules/forecast/recommendation-approval/data.md → Models, Data rules, Migration notes; BR20, A20, A27, R17, D13).
//   NODE_ENV=test bun test --serial src/test/migration/recommendation-approval.migration.test.ts
// Every case runs on a disposable database that holds the real migrations in order, up to the one before A (the helper of
// the QC back-merge tests). A fixture of the old flow is written before A and B run; a constraint case runs after A and B
// in one transaction that rolls back. Foreign keys are off in those transactions (replication role replica): the CHECKs and
// the unique indexes stay on. Each refused row names the constraint that refused it, so a case proves exactly one rule.
//
// RECOMMENDATION_MIGRATION_A_SQL and RECOMMENDATION_MIGRATION_B_SQL (plan N18 mutation check only): a path to a copy of the
// file. The mutation runs read the copy instead of the real file, so the real file is never edited.
const API_DIR = fileURLToPath(new URL("../../../", import.meta.url));
const MIGRATIONS_DIR = `${API_DIR}prisma/migrations/`;
const A_NAME = "20261230000000_recommendation_enums";
const B_NAME = "20261230000100_recommendation_approval";
const D9_NAME = "20261224120000_po_allocation_cancel_unit";
const A_FILE = process.env.RECOMMENDATION_MIGRATION_A_SQL ?? `${MIGRATIONS_DIR}${A_NAME}/migration.sql`;
const B_FILE = process.env.RECOMMENDATION_MIGRATION_B_SQL ?? `${MIGRATIONS_DIR}${B_NAME}/migration.sql`;
const BEFORE = migrationNames().filter((name) => name < A_NAME).at(-1) as string;
const SLOW = 180_000;

const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";
const refused = (constraint: string, code: string = CHECK_VIOLATION) => ({ code, constraint });

type Schema = { client: Client; name: string; url: string; drop: () => Promise<void> };
type Over = Record<string, unknown>;

const urlOf = (name: string): string => {
    const url = new URL(env.DATABASE_URL);
    url.pathname = `/${name}`;
    return url.toString();
};

const applyFile = async (client: Client, file: string): Promise<void> => {
    await client.query(await Bun.file(file).text());
};

/** A disposable database with the real migrations up to the one before A; `through` also applies A, or A and B. */
const openSchema = async (label: string, through: "BEFORE" | "A" | "AB"): Promise<Schema> => {
    const replay = await createReplayDatabase(label, BEFORE);
    try {
        const { rows } = await replay.client.query<{ name: string }>("SELECT current_database() AS name");
        const name = (rows[0] as { name: string }).name;
        if (through !== "BEFORE") await applyFile(replay.client, A_FILE);
        if (through === "AB") await applyFile(replay.client, B_FILE);
        return { client: replay.client, name, url: urlOf(name), drop: replay.drop };
    } catch (error) {
        await replay.drop();
        throw error;
    }
};

/** One transaction with foreign keys off; the work rolls back. */
const rolledBack = async <T>(client: Client, run: () => Promise<T>): Promise<T> => {
    await client.query("BEGIN");
    try {
        await client.query("SET LOCAL session_replication_role = replica");
        return await run();
    } finally {
        await client.query("ROLLBACK");
    }
};

/** Inserts one row inside a savepoint: null when the database accepts it, else the SQLSTATE and the constraint that refused it. */
const attempt = async (client: Client, table: string, over: Over): Promise<{ code: string | undefined; constraint: string | undefined } | null> => {
    await client.query("SAVEPOINT attempt");
    try {
        await insertRow(client, table, over);
        await client.query("RELEASE SAVEPOINT attempt");
        return null;
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT attempt");
        if (error instanceof DatabaseError) return { code: error.code, constraint: error.constraint };
        throw error;
    }
};

const waitFor = async (probe: () => Promise<boolean>, what: string, timeoutMs = 10_000): Promise<void> => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
        if (await probe()) return;
        await Bun.sleep(25);
    }
    throw new Error(`timed out waiting for ${what}`);
};

const prismaOn = (url: string): PrismaClient => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

// ---------------------------------------------------------------------------------------------------------------------
// Fixtures of the old flow (the rows that exist when A and B run).

const signOff = (client: Client, over: Over) =>
    insertRow(client, "recommendation_sign_offs", { id: randomUUID(), scope: "RM_GROUP", role: "MAKER", month: 11, year: 2026, planning_group: "FFO", ...over });
const ended = (reason: string, extra: Over = {}): Over => ({ ended_at: "2026-11-20 10:00:00", ended_by: "ender@example.com", end_reason: reason, ...extra });

let nextWorkOrderId = 1000;
/** Inserts a Work Order and returns its id. */
const workOrder = async (client: Client, over: Over): Promise<number> => {
    const id = nextWorkOrderId++;
    await insertRow(client, "rm_work_orders", { id, month: 11, year: 2026, quantity: 10, status: "DRAFT", source: "GENERAL", ...over });
    return id;
};
const allocation = (client: Client, workOrderId: number) =>
    insertRow(client, "po_work_order_allocations", { id: randomUUID(), work_order_id: workOrderId, po_item_id: `poi-${workOrderId}`, allocated_qty: 5 });

const FFO_CATEGORY_ID = 9001;
const OTHER_CATEGORY_ID = 9002;
const seedItems = async (client: Client): Promise<{ ffo: string; imported: string }> => {
    await insertRow(client, "item_categories", { id: FFO_CATEGORY_ID, slug: "fragrance-oil", name: "Fragrance Oil" });
    await insertRow(client, "item_categories", { id: OTHER_CATEGORY_ID, slug: "packaging-t49", name: "Packaging T49" });
    const ffo = randomUUID();
    const imported = randomUUID();
    await insertRow(client, "items", { id: ffo, sku: "T49-FFO", type: "RM", name: "T49 FFO item", category_id: FFO_CATEGORY_ID, unit_id: 1 });
    await insertRow(client, "items", { id: imported, sku: "T49-IMP", type: "RM", name: "T49 import item", category_id: OTHER_CATEGORY_ID, unit_id: 1 });
    return { ffo, imported };
};
const generalWorkOrder = (client: Client, itemId: string, month: number, year: number, over: Over = {}) =>
    workOrder(client, { item_id: itemId, item_type: "RM", month, year, source: "GENERAL", ...over });

/** The legacy fixtures of the Prodev and Discontinue scopes, one unit per membership reason (data.md:249-253). */
const seedProdevAndDiscontinue = async (client: Client): Promise<void> => {
    // Prodev (projection, November 2026): P1 active sign-off only, P2 APPROVED WO only, P3 DRAFT WO with an allocation only,
    // P4 all three reasons, P5 no reason (an ended sign-off and a DRAFT WO).
    await signOff(client, { id: "so-seq-b", scope: "PRODEV", planning_group: null, prodev_projection_id: "proj-1", signed_at: "2026-11-01 10:00:00" });
    await workOrder(client, { rm_id: "rm-p2", source: "PRODEV", prodev_projection_id: "proj-2", status: "APPROVED", approved_at: "2026-11-02 10:00:00" });
    await allocation(client, await workOrder(client, { rm_id: "rm-p3", source: "PRODEV", prodev_projection_id: "proj-3" }));
    await signOff(client, { id: "so-seq-d", scope: "PRODEV", planning_group: null, prodev_projection_id: "proj-4", signed_at: "2026-10-30 09:00:00" });
    await allocation(client, await workOrder(client, { rm_id: "rm-p4", source: "PRODEV", prodev_projection_id: "proj-4", status: "APPROVED", approved_at: "2026-11-02 10:00:00" }));
    await signOff(client, { id: "so-seq-e", scope: "PRODEV", planning_group: null, prodev_projection_id: "proj-5", signed_at: "2026-11-05 10:00:00", ...ended("REVOKED") });
    await workOrder(client, { rm_id: "rm-p5", source: "PRODEV", prodev_projection_id: "proj-5" });
    // Discontinue (month, 2026): D1 January active sign-off only, D2 February APPROVED WO only, D3 March DRAFT WO with an
    // allocation only, D4 April all three reasons, D5 May no reason.
    await signOff(client, { id: "so-seq-a", scope: "DISCONTINUE", planning_group: null, month: 1, signed_at: "2026-11-01 10:00:00" });
    await workOrder(client, { rm_id: "rm-d2", source: "DISCONTINUE", month: 2, status: "APPROVED", approved_at: "2026-11-02 10:00:00" });
    await allocation(client, await workOrder(client, { rm_id: "rm-d3", source: "DISCONTINUE", month: 3 }));
    await signOff(client, { id: "so-seq-c", scope: "DISCONTINUE", planning_group: null, month: 4, signed_at: "2026-11-03 10:00:00" });
    await allocation(client, await workOrder(client, { rm_id: "rm-d4", source: "DISCONTINUE", month: 4, status: "APPROVED", approved_at: "2026-11-02 10:00:00" }));
    await signOff(client, { id: "so-seq-f", scope: "DISCONTINUE", planning_group: null, month: 5, signed_at: "2026-11-06 10:00:00", ...ended("REPLACED_STALE") });
    await workOrder(client, { rm_id: "rm-d5", source: "DISCONTINUE", month: 5 });
    // A General sign-off (ended, so it names no legacy unit: the General fixtures of the script own that case) and a General
    // APPROVED WO in the old-rows test: SQL cannot name their unit, so migration B must not insert them.
    await signOff(client, { id: "so-seq-g", month: 12, signed_at: "2026-11-07 10:00:00", ...ended("REVOKED") });
};

/** The seq order that B must give: signed_at, then id. The fixtures tie so-seq-a and so-seq-b on signed_at. */
const EXPECTED_SEQ_ORDER = ["so-seq-d", "so-seq-a", "so-seq-b", "so-seq-c", "so-seq-e", "so-seq-f", "so-seq-g"];

/** The General fixtures of the backfill script: item units of November, December, and October 2026, and January 2027. */
const seedGeneralUnits = async (client: Client, items: { ffo: string; imported: string }): Promise<void> => {
    const released = await client.query<{ released_at: Date }>(`SELECT released_at FROM recommendation_release_settings WHERE id = 1`);
    const releasedAt = (released.rows[0] as { released_at: Date }).released_at;
    const before = new Date(releasedAt.getTime() - 86_400_000);
    const after = new Date(releasedAt.getTime() + 86_400_000);
    // AC27b: FFO November 2026 has a WO approved before the release time and no sign-off.
    await generalWorkOrder(client, items.ffo, 11, 2026, { status: "APPROVED", approved_at: before });
    // G2: FP_IMPORT November 2026 has an active sign-off only (no WO).
    await signOff(client, { planning_group: "FP_IMPORT", month: 11 });
    // G3: FFO December 2026 has a DRAFT WO that holds an allocation only.
    await allocation(client, await generalWorkOrder(client, items.ffo, 12, 2026));
    // G4: FP_IMPORT December 2026 has all three reasons.
    await signOff(client, { planning_group: "FP_IMPORT", month: 12 });
    await allocation(client, await generalWorkOrder(client, items.imported, 12, 2026, { status: "APPROVED", approved_at: after }));
    // G5: no reason. FFO January 2027 has a DRAFT WO only; FP_IMPORT January 2027 has an ended sign-off only.
    await generalWorkOrder(client, items.ffo, 1, 2027);
    await signOff(client, { planning_group: "FP_IMPORT", month: 1, year: 2027, ...ended("REVOKED") });
    // G6 (AC27d): FFO October 2026 was DIAJUKAN, its WO was approved after the old release, then the maker revoked.
    await signOff(client, { planning_group: "FFO", month: 10, ...ended("REVOKED") });
    await generalWorkOrder(client, items.ffo, 10, 2026, { status: "APPROVED", approved_at: after });
};

const GENERAL_LEGACY_UNITS = [
    "RM_GROUP:FFO:2026-10",
    "RM_GROUP:FFO:2026-11",
    "RM_GROUP:FFO:2026-12",
    "RM_GROUP:FP_IMPORT:2026-11",
    "RM_GROUP:FP_IMPORT:2026-12",
];
const PRODEV_AND_DISCONTINUE_LEGACY_UNITS = [
    "DISCONTINUE:2026-01",
    "DISCONTINUE:2026-02",
    "DISCONTINUE:2026-03",
    "DISCONTINUE:2026-04",
    "PRODEV:proj-1:2026-11",
    "PRODEV:proj-2:2026-11",
    "PRODEV:proj-3:2026-11",
    "PRODEV:proj-4:2026-11",
];

type LegacyRow = { id: string; scope: string; planning_group: string | null; prodev_projection_id: string | null; month: number; year: number; created_at: Date };
const legacyRows = async (client: Client): Promise<LegacyRow[]> =>
    (await client.query<LegacyRow>(
        `SELECT id, scope::text AS scope, planning_group::text AS planning_group, prodev_projection_id, month::int AS month, year::int AS year, created_at
           FROM recommendation_legacy_units ORDER BY scope, planning_group, prodev_projection_id, year, month`,
    )).rows;
const legacyLabel = (row: LegacyRow): string => {
    const period = `${row.year}-${String(row.month).padStart(2, "0")}`;
    if (row.scope === "RM_GROUP") return `RM_GROUP:${row.planning_group}:${period}`;
    if (row.scope === "PRODEV") return `PRODEV:${row.prodev_projection_id}:${period}`;
    return `DISCONTINUE:${period}`;
};
const legacyLabels = async (client: Client): Promise<string[]> => (await legacyRows(client)).map(legacyLabel).sort();
/** The release time as an ISO string in UTC. The column is a timestamp without a zone, and pg reads it in local time, so the SQL formats it. */
/** The database clock in the same format as `approvalReleasedAt`: both are UTC ISO strings, so they compare as text. */
const databaseNow = async (client: Client): Promise<string> =>
    ((await client.query<{ at: string }>(`SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at`)).rows[0] as { at: string }).at;
const approvalReleasedAt = async (client: Client): Promise<string | null> =>
    ((await client.query<{ at: string | null }>(
        `SELECT to_char(approval_released_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at FROM recommendation_release_settings WHERE id = 1`,
    )).rows[0] as { at: string | null }).at;

// ---------------------------------------------------------------------------------------------------------------------

describe("the migration order", () => {
    test("A sorts before B, and both sort after the D9 migration", () => {
        const names = migrationNames();

        expect(A_NAME < B_NAME).toBe(true);
        expect(D9_NAME < A_NAME).toBe(true);
        expect(names.indexOf(A_NAME)).toBeGreaterThan(-1);
        expect(names.indexOf(A_NAME)).toBeLessThan(names.indexOf(B_NAME));
        expect(BEFORE < A_NAME).toBe(true);
    });

    test("B refuses to run before A, and A then B runs (B names the values that A adds)", async () => {
        const schema = await openSchema("t49order", "BEFORE");
        try {
            const failure = await applyFile(schema.client, B_FILE).then(() => null, (error: unknown) => (error instanceof DatabaseError ? error.code : String(error)));
            await schema.client.query("ROLLBACK");
            expect(failure).toBe("22P02");

            await applyFile(schema.client, A_FILE);
            await applyFile(schema.client, B_FILE);
            const { rows } = await schema.client.query(`SELECT 1 FROM information_schema.tables WHERE table_name = 'recommendation_legacy_units'`);
            expect(rows).toHaveLength(1);
        } finally {
            await schema.drop();
        }
    }, SLOW);
});

describe("migration A: the new enum values", () => {
    let schema: Schema;
    const labels = async (type: string): Promise<string[]> =>
        (await schema.client.query<{ label: string }>(
            `SELECT e.enumlabel AS label FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = $1 ORDER BY e.enumsortorder`,
            [type],
        )).rows.map((row) => row.label);
    let before: { endReason: string[]; changeType: string[] };
    let after: { endReason: string[]; changeType: string[] };

    beforeAll(async () => {
        schema = await openSchema("t49enum", "BEFORE");
        before = { endReason: await labels("RecommendationSignOffEndReason"), changeType: await labels("RMWorkOrderChangeType") };
        await applyFile(schema.client, A_FILE);
        after = { endReason: await labels("RecommendationSignOffEndReason"), changeType: await labels("RMWorkOrderChangeType") };
    }, SLOW);
    afterAll(async () => {
        await schema.drop();
    }, SLOW);

    test("the values are absent before A", () => {
        expect(before.endReason).toEqual(["REVOKED", "REPLACED_STALE"]);
        expect(before.changeType).not.toContain("PRIORITY_UPDATED");
    });

    test.each(["REJECTED", "REVISED", "EMPTY_ENDED"])("RecommendationSignOffEndReason has %s after A (P4-R19-F6)", (value) => {
        expect(after.endReason).toContain(value);
    });

    test("RMWorkOrderChangeType has PRIORITY_UPDATED after A (P4-R19-F6)", () => {
        expect(after.changeType).toContain("PRIORITY_UPDATED");
    });

    test("A adds these four values and no other", () => {
        const added = [...after.endReason.filter((value) => !before.endReason.includes(value)), ...after.changeType.filter((value) => !before.changeType.includes(value))];

        expect(added.sort()).toEqual(["EMPTY_ENDED", "PRIORITY_UPDATED", "REJECTED", "REVISED"]);
    });
});

describe("migration B on rows of the old flow: seq and the legacy fill", () => {
    let schema: Schema;
    let seqRows: Array<{ id: string; seq: number }>;
    let afterB: string[];
    let releaseSettings: { approval_released_at: Date | null; rows: number };
    let priorities: string[];
    let nextSeq: number;

    beforeAll(async () => {
        schema = await openSchema("t49old", "BEFORE");
        await schema.client.query("SET session_replication_role = replica");
        await seedProdevAndDiscontinue(schema.client);
        await generalWorkOrder(schema.client, randomUUID(), 11, 2026, { status: "APPROVED", approved_at: "2026-11-02 10:00:00" });
        await applyFile(schema.client, A_FILE);
        await applyFile(schema.client, B_FILE);
        seqRows = (await schema.client.query<{ id: string; seq: number }>(`SELECT id, seq::int AS seq FROM recommendation_sign_offs ORDER BY seq`)).rows;
        afterB = await legacyLabels(schema.client);
        const settings = await schema.client.query<{ approval_released_at: Date | null }>(`SELECT approval_released_at FROM recommendation_release_settings`);
        releaseSettings = { approval_released_at: settings.rows[0]?.approval_released_at ?? null, rows: settings.rows.length };
        priorities = (await schema.client.query<{ priority: string }>(`SELECT DISTINCT priority::text AS priority FROM rm_work_orders`)).rows.map((row) => row.priority);
        await schema.client.query("BEGIN");
        await signOff(schema.client, { id: "so-seq-new", scope: "DISCONTINUE", planning_group: null, month: 8 });
        nextSeq = ((await schema.client.query<{ seq: number }>(`SELECT seq::int AS seq FROM recommendation_sign_offs WHERE id = 'so-seq-new'`)).rows[0] as { seq: number }).seq;
        await schema.client.query("ROLLBACK");
    }, SLOW);
    afterAll(async () => {
        await schema.drop();
    }, SLOW);

    test("the old sign-off rows get seq 1..n in the order of signed_at, then id (R15)", () => {
        expect(seqRows.map((row) => row.id)).toEqual(EXPECTED_SEQ_ORDER);
        expect(seqRows.map((row) => row.seq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    });

    test("a row inserted after B gets a seq above the largest old value (R35)", () => {
        expect(nextSeq).toBe(8);
    });

    test("a Prodev unit with an active sign-off only is a legacy unit (P1, BR20)", () => {
        expect(afterB).toContain("PRODEV:proj-1:2026-11");
    });

    test("a Prodev unit with an APPROVED WO only is a legacy unit (P2, BR20)", () => {
        expect(afterB).toContain("PRODEV:proj-2:2026-11");
    });

    test("a Prodev unit with a DRAFT WO that holds an allocation only is a legacy unit (P3, BR20)", () => {
        expect(afterB).toContain("PRODEV:proj-3:2026-11");
    });

    test("a Discontinue unit with an active sign-off only is a legacy unit (D1, BR20)", () => {
        expect(afterB).toContain("DISCONTINUE:2026-01");
    });

    test("a Discontinue unit with an APPROVED WO only is a legacy unit (D2, BR20)", () => {
        expect(afterB).toContain("DISCONTINUE:2026-02");
    });

    test("a Discontinue unit with a DRAFT WO that holds an allocation only is a legacy unit (D3, BR20)", () => {
        expect(afterB).toContain("DISCONTINUE:2026-03");
    });

    test("a unit with several reasons is inserted once, and a unit with no reason is not inserted (P4, P5, D4, D5)", () => {
        expect(afterB).toEqual(PRODEV_AND_DISCONTINUE_LEGACY_UNITS);
    });

    test("B names no General unit: the planning group needs the script (A27)", () => {
        expect(afterB.filter((label) => label.startsWith("RM_GROUP"))).toEqual([]);
    });

    test("B does not store the release time, and keeps the one release row", () => {
        expect(releaseSettings).toEqual({ approval_released_at: null, rows: 1 });
    });

    test("an old Work Order gets the priority NON_PRIORITY (BR2)", () => {
        expect(priorities).toEqual(["NON_PRIORITY"]);
    });
});

describe("migration B: the constraints", () => {
    let schema: Schema;
    let client: Client;
    beforeAll(async () => {
        schema = await openSchema("t49chk", "AB");
        client = schema.client;
    }, SLOW);
    afterAll(async () => {
        await schema.drop();
    }, SLOW);

    const inTx = <T>(run: () => Promise<T>) => rolledBack(client, run);
    const signOffAttempt = (over: Over) => attempt(client, "recommendation_sign_offs", { id: randomUUID(), scope: "RM_GROUP", role: "MAKER", month: 11, year: 2026, planning_group: "FFO", ...over });

    describe("recommendation_sign_offs_end_reason_role_check", () => {
        const ROLE = "recommendation_sign_offs_end_reason_role_check";

        test("refuses REPLACED_STALE on an APPROVER row", async () => {
            expect(await inTx(() => signOffAttempt({ role: "APPROVER", ...ended("REPLACED_STALE") }))).toEqual(refused(ROLE));
        });

        test("refuses REJECTED on an APPROVER row, and accepts it on a MAKER row with a note", async () => {
            expect(await inTx(() => signOffAttempt({ role: "APPROVER", ...ended("REJECTED", { end_note: "Alasan" }) }))).toEqual(refused(ROLE));
            expect(await inTx(() => signOffAttempt({ role: "MAKER", ...ended("REJECTED", { end_note: "Alasan" }) }))).toBeNull();
        });

        test("refuses EMPTY_ENDED on a MAKER row and on an APPROVER row that is no empty confirmation", async () => {
            expect(await inTx(() => signOffAttempt({ role: "MAKER", ...ended("EMPTY_ENDED") }))).toEqual(refused(ROLE));
            expect(await inTx(() => signOffAttempt({ role: "APPROVER", ...ended("EMPTY_ENDED") }))).toEqual(refused(ROLE));
        });

        test("accepts EMPTY_ENDED on an APPROVER empty confirmation", async () => {
            expect(await inTx(() => signOffAttempt({ role: "APPROVER", is_empty_confirmation: true, ...ended("EMPTY_ENDED") }))).toBeNull();
        });

        test("accepts REVOKED and REVISED on both roles", async () => {
            const outcomes = await inTx(async () => [
                await signOffAttempt({ role: "MAKER", ...ended("REVOKED") }),
                await signOffAttempt({ role: "APPROVER", ...ended("REVOKED") }),
                await signOffAttempt({ role: "MAKER", ...ended("REVISED") }),
                await signOffAttempt({ role: "APPROVER", ...ended("REVISED") }),
            ]);

            expect(outcomes).toEqual([null, null, null, null]);
        });
    });

    describe("recommendation_sign_offs_end_note_check", () => {
        const END_NOTE = "recommendation_sign_offs_end_note_check";
        const rejected = (end_note: string | null) => signOffAttempt({ ...ended("REJECTED", { end_note }) });

        test("refuses an end note on a row with no end reason (NULL, 'abc') (SE1)", async () => {
            expect(await inTx(() => signOffAttempt({ end_note: "abc" }))).toEqual(refused(END_NOTE));
        });

        test("refuses an end note on a row that ended for another reason", async () => {
            expect(await inTx(() => signOffAttempt({ ...ended("REVOKED", { end_note: "abc" }) }))).toEqual(refused(END_NOTE));
        });

        test("refuses a REJECTED row without a note", async () => {
            expect(await inTx(() => rejected(null))).toEqual(refused(END_NOTE));
        });

        test("refuses a REJECTED note of spaces only", async () => {
            expect(await inTx(() => rejected("   "))).toEqual(refused(END_NOTE));
        });

        test("refuses a REJECTED note of only a tab or only a newline: btrim keeps them (L131, P4-R28-F3)", async () => {
            expect(await inTx(() => rejected("\t"))).toEqual(refused(END_NOTE));
            expect(await inTx(() => rejected("\n"))).toEqual(refused(END_NOTE));
        });

        test("accepts a REJECTED note of one character and of 500 characters", async () => {
            expect(await inTx(() => rejected("x"))).toBeNull();
            expect(await inTx(() => rejected("x".repeat(500)))).toBeNull();
        });

        test("accepts a row with no end reason and no note", async () => {
            expect(await inTx(() => signOffAttempt({}))).toBeNull();
        });
    });

    describe("recommendation_sign_offs_empty_confirmation_check", () => {
        const EMPTY = "recommendation_sign_offs_empty_confirmation_check";

        test("refuses an empty confirmation on a MAKER row", async () => {
            expect(await inTx(() => signOffAttempt({ role: "MAKER", is_empty_confirmation: true }))).toEqual(refused(EMPTY));
        });

        test("accepts an empty confirmation on an APPROVER row", async () => {
            expect(await inTx(() => signOffAttempt({ role: "APPROVER", is_empty_confirmation: true }))).toBeNull();
        });
    });

    describe("recommendation_sign_offs_maker_link_check", () => {
        const LINK = "recommendation_sign_offs_maker_link_check";

        test("refuses a maker link on a MAKER row", async () => {
            expect(await inTx(() => signOffAttempt({ role: "MAKER", maker_sign_off_id: "maker-1" }))).toEqual(refused(LINK));
        });

        test("refuses a maker link on an empty confirmation", async () => {
            expect(await inTx(() => signOffAttempt({ role: "APPROVER", is_empty_confirmation: true, maker_sign_off_id: "maker-1" }))).toEqual(refused(LINK));
        });

        test("accepts a maker link on a non-empty APPROVER row", async () => {
            expect(await inTx(() => signOffAttempt({ role: "APPROVER", maker_sign_off_id: "maker-1" }))).toBeNull();
        });
    });

    describe("the unique indexes of the sign-off rows", () => {
        test("recommendation_sign_offs_seq_key refuses a second row with the same seq", async () => {
            const outcomes = await inTx(async () => [
                await signOffAttempt({ seq: 900, ...ended("REVOKED") }),
                await signOffAttempt({ seq: 900, ...ended("REVOKED") }),
                await signOffAttempt({ seq: 901, ...ended("REVOKED") }),
            ]);

            expect(outcomes).toEqual([null, refused("recommendation_sign_offs_seq_key", UNIQUE_VIOLATION), null]);
        });

        test("recommendation_sign_offs_maker_sign_off_key refuses a second APPROVER row for one MAKER row (BR12)", async () => {
            const outcomes = await inTx(async () => [
                await signOffAttempt({ role: "APPROVER", maker_sign_off_id: "maker-1", ...ended("REVOKED") }),
                await signOffAttempt({ role: "APPROVER", maker_sign_off_id: "maker-1", ...ended("REVOKED") }),
                await signOffAttempt({ role: "APPROVER", maker_sign_off_id: "maker-2", ...ended("REVOKED") }),
                await signOffAttempt({ role: "APPROVER", ...ended("REVOKED") }),
                await signOffAttempt({ role: "APPROVER", ...ended("REVOKED") }),
            ]);

            expect(outcomes).toEqual([null, refused("recommendation_sign_offs_maker_sign_off_key", UNIQUE_VIOLATION), null, null, null]);
        });
    });

    describe("rm_work_order_changes_unit_shape_check", () => {
        const SHAPE = "rm_work_order_changes_unit_shape_check";
        const change = (unit: { scope: string | null; group?: string; projection?: string }) =>
            attempt(client, "rm_work_order_changes", {
                id: randomUUID(), rm_id: "rm-t49", month: 11, year: 2026, type: "CREATED", after: "{}", created_by: "tester@example.com",
                unit_scope: unit.scope, unit_planning_group: unit.group ?? null, unit_prodev_projection_id: unit.projection ?? null,
            });

        test("refuses a partial unit identity: a group or a Projection without a scope (SF2, P1-R29-F2, P3-R29-F2)", async () => {
            expect(await inTx(() => change({ scope: null, group: "FFO" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => change({ scope: null, projection: "proj-1" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => change({ scope: null, group: "FFO", projection: "proj-1" }))).toEqual(refused(SHAPE));
        });

        test("refuses a scope with the wrong identity columns", async () => {
            expect(await inTx(() => change({ scope: "RM_GROUP" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => change({ scope: "RM_GROUP", group: "FFO", projection: "proj-1" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => change({ scope: "PRODEV" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => change({ scope: "PRODEV", projection: "proj-1", group: "FFO" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => change({ scope: "DISCONTINUE", group: "FFO" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => change({ scope: "DISCONTINUE", projection: "proj-1" }))).toEqual(refused(SHAPE));
        });

        test("accepts no unit, and each full unit shape", async () => {
            const outcomes = await inTx(async () => [
                await change({ scope: null }),
                await change({ scope: "RM_GROUP", group: "FFO" }),
                await change({ scope: "PRODEV", projection: "proj-1" }),
                await change({ scope: "DISCONTINUE" }),
            ]);

            expect(outcomes).toEqual([null, null, null, null]);
        });
    });

    describe.each([
        { table: "recommendation_legacy_units", base: {} },
        // A move event is the valid event shape that needs no PO column.
        { table: "recommendation_unit_events", base: { actor_email: "tester@example.com", event_type: "WO_MOVED_OUT", work_order_id: 1 } },
    ])("the scope shape, month, and year CHECKs of $table", ({ table, base }) => {
        const prefix = table;
        const unit = (over: Over) => attempt(client, table, { id: randomUUID(), month: 11, year: 2026, ...base, ...over });
        const SHAPE = `${prefix}_scope_shape_check`;

        test("refuses a scope with the wrong identity columns", async () => {
            expect(await inTx(() => unit({ scope: "RM_GROUP" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => unit({ scope: "RM_GROUP", planning_group: "FFO", prodev_projection_id: "proj-1" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => unit({ scope: "PRODEV" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => unit({ scope: "PRODEV", prodev_projection_id: "proj-1", planning_group: "FFO" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => unit({ scope: "DISCONTINUE", planning_group: "FFO" }))).toEqual(refused(SHAPE));
            expect(await inTx(() => unit({ scope: "DISCONTINUE", prodev_projection_id: "proj-1" }))).toEqual(refused(SHAPE));
        });

        test("accepts one valid row per scope", async () => {
            const outcomes = await inTx(async () => [
                await unit({ scope: "RM_GROUP", planning_group: "FFO" }),
                await unit({ scope: "PRODEV", prodev_projection_id: "proj-1" }),
                await unit({ scope: "DISCONTINUE" }),
            ]);

            expect(outcomes).toEqual([null, null, null]);
        });

        test("refuses month 0 and month 13, and accepts the range limits", async () => {
            const MONTH = `${prefix}_month_check`;

            expect(await inTx(() => unit({ scope: "DISCONTINUE", month: 0 }))).toEqual(refused(MONTH));
            expect(await inTx(() => unit({ scope: "DISCONTINUE", month: 13 }))).toEqual(refused(MONTH));
            expect(await inTx(async () => [await unit({ scope: "DISCONTINUE", month: 1 }), await unit({ scope: "DISCONTINUE", month: 12, year: 2027 })])).toEqual([null, null]);
        });

        test("refuses year 1999 and year 2101, and accepts the range limits", async () => {
            const YEAR = `${prefix}_year_check`;

            expect(await inTx(() => unit({ scope: "DISCONTINUE", year: 1999 }))).toEqual(refused(YEAR));
            expect(await inTx(() => unit({ scope: "DISCONTINUE", year: 2101 }))).toEqual(refused(YEAR));
            expect(await inTx(async () => [await unit({ scope: "DISCONTINUE", year: 2000 }), await unit({ scope: "DISCONTINUE", year: 2100 })])).toEqual([null, null]);
        });
    });

    describe("the three partial unique indexes of recommendation_legacy_units (data.md:83)", () => {
        const unit = (over: Over) => attempt(client, "recommendation_legacy_units", { id: randomUUID(), month: 11, year: 2026, ...over });

        test("rm_group_key refuses a second unit of the same group and period", async () => {
            const outcomes = await inTx(async () => [
                await unit({ scope: "RM_GROUP", planning_group: "FFO" }),
                await unit({ scope: "RM_GROUP", planning_group: "FFO" }),
                await unit({ scope: "RM_GROUP", planning_group: "FP_LOCAL" }),
                await unit({ scope: "RM_GROUP", planning_group: "FFO", month: 12 }),
                await unit({ scope: "PRODEV", prodev_projection_id: "proj-1" }),
                await unit({ scope: "DISCONTINUE" }),
            ]);

            expect(outcomes).toEqual([null, refused("recommendation_legacy_units_rm_group_key", UNIQUE_VIOLATION), null, null, null, null]);
        });

        test("prodev_key refuses a second unit of the same Projection and period", async () => {
            const outcomes = await inTx(async () => [
                await unit({ scope: "PRODEV", prodev_projection_id: "proj-1" }),
                await unit({ scope: "PRODEV", prodev_projection_id: "proj-1" }),
                await unit({ scope: "PRODEV", prodev_projection_id: "proj-2" }),
                await unit({ scope: "PRODEV", prodev_projection_id: "proj-1", year: 2027 }),
                await unit({ scope: "RM_GROUP", planning_group: "FFO" }),
                await unit({ scope: "DISCONTINUE" }),
            ]);

            expect(outcomes).toEqual([null, refused("recommendation_legacy_units_prodev_key", UNIQUE_VIOLATION), null, null, null, null]);
        });

        test("discontinue_key refuses a second unit of the same period", async () => {
            const outcomes = await inTx(async () => [
                await unit({ scope: "DISCONTINUE" }),
                await unit({ scope: "DISCONTINUE" }),
                await unit({ scope: "DISCONTINUE", month: 12 }),
                await unit({ scope: "RM_GROUP", planning_group: "FFO" }),
                await unit({ scope: "PRODEV", prodev_projection_id: "proj-1" }),
            ]);

            expect(outcomes).toEqual([null, refused("recommendation_legacy_units_discontinue_key", UNIQUE_VIOLATION), null, null, null]);
        });
    });

    describe("po_work_order_allocations (BR11, BR12)", () => {
        const allocationAttempt = (over: Over) => attempt(client, "po_work_order_allocations", { id: randomUUID(), work_order_id: 1, po_item_id: randomUUID(), allocated_qty: 5, ...over });
        const PAIR = "po_work_order_allocations_recommendation_pair_check";

        test("the pair CHECK refuses a sign-off link without a priority, and a priority without a link", async () => {
            expect(await inTx(() => allocationAttempt({ recommendation_sign_off_id: "so-1" }))).toEqual(refused(PAIR));
            expect(await inTx(() => allocationAttempt({ work_order_priority: "PRIORITY" }))).toEqual(refused(PAIR));
        });

        test("the pair CHECK accepts both null and both set", async () => {
            expect(await inTx(async () => [
                await allocationAttempt({}),
                await allocationAttempt({ recommendation_sign_off_id: "so-1", work_order_priority: "NON_PRIORITY" }),
            ])).toEqual([null, null]);
        });

        test("work_order_sign_off_key refuses a second allocation of one WO for one APPROVER row", async () => {
            const link = { recommendation_sign_off_id: "so-1", work_order_priority: "PRIORITY" };
            const outcomes = await inTx(async () => [
                await allocationAttempt(link),
                await allocationAttempt(link),
                await allocationAttempt({ ...link, work_order_id: 2 }),
                await allocationAttempt({ ...link, recommendation_sign_off_id: "so-2" }),
                await allocationAttempt({}),
                await allocationAttempt({}),
            ]);

            expect(outcomes).toEqual([null, refused("po_work_order_allocations_work_order_sign_off_key", UNIQUE_VIOLATION), null, null, null, null]);
        });
    });

    describe("recommendation_unit_events (BR22, A25)", () => {
        const event = (over: Over) => attempt(client, "recommendation_unit_events", { id: randomUUID(), scope: "DISCONTINUE", month: 11, year: 2026, actor_email: "tester@example.com", ...over });
        const poEvent = (over: Over = {}) => event({ event_type: "DRAFT_PO_CREATED", po_slug: "po-1", supplier_name: "Supplier", sign_off_id: "so-1", ...over });
        const moveEvent = (over: Over = {}) => event({ event_type: "WO_MOVED_OUT", work_order_id: 1, ...over });
        const PO = "recommendation_unit_events_po_event_check";
        const MOVE = "recommendation_unit_events_move_event_check";

        // L2-R1-F3: each refusal case runs for every event type that the CHECK names, so a type dropped from the predicate fails a case.
        const PO_EVENT_TYPES = ["DRAFT_PO_CREATED", "PO_ALLOCATED", "DRAFT_PO_DELETED"] as const;
        const MOVE_EVENT_TYPES = ["WO_MOVED_OUT", "WO_MOVED_IN"] as const;

        test("a PO event needs po_slug, supplier_name, and sign_off_id, and no work_order_id, for each of the three PO event types", async () => {
            for (const event_type of PO_EVENT_TYPES) {
                expect(await inTx(() => poEvent({ event_type, po_slug: null })), `${event_type} without po_slug`).toEqual(refused(PO));
                expect(await inTx(() => poEvent({ event_type, supplier_name: null })), `${event_type} without supplier_name`).toEqual(refused(PO));
                expect(await inTx(() => poEvent({ event_type, sign_off_id: null })), `${event_type} without sign_off_id`).toEqual(refused(PO));
                expect(await inTx(() => poEvent({ event_type, work_order_id: 1 })), `${event_type} with work_order_id`).toEqual(refused(PO));
            }
        });

        test("a PO event accepts a null po_number, for each of the three PO event types", async () => {
            const outcomes = await inTx(async () => [
                await poEvent({ event_type: "DRAFT_PO_CREATED", po_number: null }),
                await poEvent({ event_type: "PO_ALLOCATED", po_number: null }),
                await poEvent({ event_type: "DRAFT_PO_DELETED", po_number: null, note: "Salah supplier" }),
            ]);

            expect(outcomes).toEqual([null, null, null]);
        });

        test("a move event needs work_order_id, and no PO field, sign_off_id, or note, for both move types", async () => {
            for (const event_type of MOVE_EVENT_TYPES) {
                expect(await inTx(() => moveEvent({ event_type, work_order_id: null })), `${event_type} without work_order_id`).toEqual(refused(MOVE));
                expect(await inTx(() => moveEvent({ event_type, po_slug: "po-1" })), `${event_type} with po_slug`).toEqual(refused(MOVE));
                expect(await inTx(() => moveEvent({ event_type, po_number: "PO-1" })), `${event_type} with po_number`).toEqual(refused(MOVE));
                expect(await inTx(() => moveEvent({ event_type, supplier_name: "Supplier" })), `${event_type} with supplier_name`).toEqual(refused(MOVE));
                expect(await inTx(() => moveEvent({ event_type, sign_off_id: "so-1" })), `${event_type} with sign_off_id`).toEqual(refused(MOVE));
                expect(await inTx(() => moveEvent({ event_type, note: "x" })), `${event_type} with note`).toEqual(refused(MOVE));
            }
        });

        test("a move event accepts its work_order_id alone, for both move types", async () => {
            expect(await inTx(async () => [await moveEvent({ event_type: "WO_MOVED_OUT" }), await moveEvent({ event_type: "WO_MOVED_IN" })])).toEqual([null, null]);
        });
    });

    describe("recommendation_action_requests (BR12)", () => {
        const request = (over: Over) =>
            attempt(client, "recommendation_action_requests", { id: randomUUID(), idempotency_scope: "recommendation:approve:user-1", idempotency_key: "11111111-1111-4111-8111-111111111111", request_hash: "a".repeat(64), result: "{}", ...over });

        test("the unique index refuses a second row with the same scope and key, and keeps other keys and scopes apart", async () => {
            const outcomes = await inTx(async () => [
                await request({}),
                await request({}),
                await request({ idempotency_key: "22222222-2222-4222-8222-222222222222" }),
                await request({ idempotency_scope: "recommendation:approve:user-2" }),
            ]);

            expect(outcomes).toEqual([null, refused("recommendation_action_requests_idempotency_scope_idempotenc_key", UNIQUE_VIOLATION), null, null]);
        });
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// The backfill script (BR20, A20, A27, R17). It runs after A and B only: the order D9, A, B, script is rehearsed in T81.

describe("recommendation:legacy-backfill", () => {
    type Run = { exitCode: number; stdout: string; stderr: string };
    const runScript = async (url: string): Promise<Run> => {
        // --silent: bun prints the script line on stderr otherwise. The package script is the entry the deploy runbook uses.
        const child = Bun.spawn([process.execPath, "run", "--silent", "recommendation:legacy-backfill"], { cwd: API_DIR, env: { ...process.env, DATABASE_URL: url }, stdout: "pipe", stderr: "pipe" });
        const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
        return { exitCode, stdout, stderr };
    };

    type WorkOrderRow = { id: number; rm_id: string | null; item_id: string | null; month: number; year: number; source: WorkOrderRef["source"]; prodev_projection_id: string | null };
    /** The two post-deploy checks of data.md → Migration notes 5; each returns the number of rows outside the legacy set. */
    const postDeployGaps = async (client: Client, db: PrismaClient): Promise<{ signOffsOutside: number; workOrdersOutside: number }> => {
        const signOffs = await client.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM recommendation_sign_offs s
              WHERE s.ended_at IS NULL AND NOT EXISTS (
                SELECT 1 FROM recommendation_legacy_units l
                 WHERE l.scope = s.scope AND l.month = s.month AND l.year = s.year
                   AND l.planning_group IS NOT DISTINCT FROM s.planning_group AND l.prodev_projection_id IS NOT DISTINCT FROM s.prodev_projection_id)`,
        );
        const workOrders = (await client.query<WorkOrderRow>(
            `SELECT wo.id, wo.rm_id, wo.item_id, wo.month::int AS month, wo.year::int AS year, wo.source::text AS source, wo.prodev_projection_id
               FROM rm_work_orders wo
              WHERE wo.status = 'APPROVED' OR EXISTS (SELECT 1 FROM po_work_order_allocations a WHERE a.work_order_id = wo.id)`,
        )).rows;
        const units = await unitsOfWorkOrders(db, workOrders);
        const legacy = new Set(await legacyLabels(client));
        const labelOf = (unit: NonNullable<(typeof units)[number]>): string => {
            const period = `${unit.year}-${String(unit.month).padStart(2, "0")}`;
            if (unit.scope === "RM_GROUP") return `RM_GROUP:${unit.group}:${period}`;
            if (unit.scope === "PRODEV") return `PRODEV:${unit.projectionId}:${period}`;
            return `DISCONTINUE:${period}`;
        };
        const outside = units.filter((unit) => unit === null || !legacy.has(labelOf(unit))).length;
        return { signOffsOutside: (signOffs.rows[0] as { n: number }).n, workOrdersOutside: outside };
    };

    describe("on the full deploy fixture (B ran before the script)", () => {
        let schema: Schema;
        let db: PrismaClient;
        let gapsBefore: { signOffsOutside: number; workOrdersOutside: number };
        let gapsAfter: { signOffsOutside: number; workOrdersOutside: number };
        let afterBLabels: string[];
        let afterScriptLabels: string[];
        let first: Run;
        let second: Run;
        let clockBeforeFirst: string;
        let clockAfterFirst: string;
        let snapshotAfterFirst: { rows: LegacyRow[]; releasedAt: string | null };
        let snapshotAfterSecond: { rows: LegacyRow[]; releasedAt: string | null };

        beforeAll(async () => {
            schema = await openSchema("t49script", "BEFORE");
            await schema.client.query("SET session_replication_role = replica");
            const items = await seedItems(schema.client);
            await seedProdevAndDiscontinue(schema.client);
            await seedGeneralUnits(schema.client, items);
            await applyFile(schema.client, A_FILE);
            await applyFile(schema.client, B_FILE);
            db = prismaOn(schema.url);
            afterBLabels = await legacyLabels(schema.client);
            gapsBefore = await postDeployGaps(schema.client, db);
            clockBeforeFirst = await databaseNow(schema.client);
            first = await runScript(schema.url);
            clockAfterFirst = await databaseNow(schema.client);
            afterScriptLabels = await legacyLabels(schema.client);
            gapsAfter = await postDeployGaps(schema.client, db);
            snapshotAfterFirst = { rows: await legacyRows(schema.client), releasedAt: await approvalReleasedAt(schema.client) };
            // AC27f: a new-flow unit (FFO February 2027) gets its WOs approved after the release; the script runs again.
            const febWorkOrder = await generalWorkOrder(schema.client, items.ffo, 2, 2027, { status: "APPROVED", approved_at: new Date() });
            await allocation(schema.client, febWorkOrder);
            await signOff(schema.client, { planning_group: "FFO", month: 2, year: 2027 });
            second = await runScript(schema.url);
            snapshotAfterSecond = { rows: await legacyRows(schema.client), releasedAt: await approvalReleasedAt(schema.client) };
        }, SLOW);
        afterAll(async () => {
            await db.$disconnect();
            await schema.drop();
        }, SLOW);

        test("before the script the General units are outside the legacy set (the post-deploy checks see a gap)", () => {
            expect(afterBLabels).toEqual(PRODEV_AND_DISCONTINUE_LEGACY_UNITS);
            expect(gapsBefore.signOffsOutside).toBeGreaterThan(0);
            expect(gapsBefore.workOrdersOutside).toBeGreaterThan(0);
        });

        test("the script exits 0 on its first run", () => {
            expect(first.stderr).toBe("");
            expect(first.exitCode).toBe(0);
            expect(first.stdout).toContain("5 General legacy unit(s) added");
        });

        test("AC27b: FFO November 2026 with a WO approved before the release time and no sign-off is a legacy unit", () => {
            expect(afterScriptLabels).toContain("RM_GROUP:FFO:2026-11");
        });

        test("a General unit with an active sign-off only is a legacy unit (BR20)", () => {
            expect(afterScriptLabels).toContain("RM_GROUP:FP_IMPORT:2026-11");
        });

        test("a General unit with a DRAFT WO that holds an allocation only is a legacy unit (BR20)", () => {
            expect(afterScriptLabels).toContain("RM_GROUP:FFO:2026-12");
        });

        test("a General unit with several reasons is stored once (BR20)", () => {
            expect(afterScriptLabels.filter((label) => label === "RM_GROUP:FP_IMPORT:2026-12")).toHaveLength(1);
        });

        test("AC27d: a General unit whose maker revoked while its WO stayed APPROVED is a legacy unit", () => {
            expect(afterScriptLabels).toContain("RM_GROUP:FFO:2026-10");
        });

        test("a General unit with no reason is not stored, and the Prodev and Discontinue units of B stay", () => {
            expect(afterScriptLabels).toEqual([...GENERAL_LEGACY_UNITS, ...PRODEV_AND_DISCONTINUE_LEGACY_UNITS].sort());
        });

        test("AC27d: after the script, both post-deploy checks return 0", () => {
            expect(gapsAfter).toEqual({ signOffsOutside: 0, workOrdersOutside: 0 });
        });

        test("the script stores the release time of its own run: between the database time before and after the first run (L2-R1-F5)", () => {
            expect(snapshotAfterFirst.releasedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
            expect((snapshotAfterFirst.releasedAt as string) >= clockBeforeFirst).toBe(true);
            expect((snapshotAfterFirst.releasedAt as string) <= clockAfterFirst).toBe(true);
        });

        test("the second run keeps the release time of the first run (L2-R1-F5)", () => {
            expect(snapshotAfterSecond.releasedAt).toBe(snapshotAfterFirst.releasedAt);
        });

        test("AC27f: a second run after the release exits 0 and changes no row", () => {
            expect(second.stderr).toBe("");
            expect(second.exitCode).toBe(0);
            expect(second.stdout).toContain("nothing changed");
            expect(snapshotAfterSecond).toEqual(snapshotAfterFirst);
        });

        test("AC27f: the new-flow unit of the second run is no legacy unit", () => {
            expect(snapshotAfterSecond.rows.map(legacyLabel)).not.toContain("RM_GROUP:FFO:2027-02");
        });
    });

    describe("the completeness check inside the transaction (BR20, A20, L2-R1-F1)", () => {
        let schema: Schema;
        let item: string;
        let workOrderId: number;
        let blocked: Run;
        let afterBlocked: { units: string[]; releasedAt: string | null };
        let settled: Run;
        let afterSettled: { units: string[]; releasedAt: string | null };

        beforeAll(async () => {
            schema = await openSchema("t49gap", "AB");
            await schema.client.query("SET session_replication_role = replica");
            const items = await seedItems(schema.client);
            item = items.ffo;
            // An APPROVED General WO without a PO. Its item went to Trash after the approval: the item Trash guard does not read WOs.
            workOrderId = await generalWorkOrder(schema.client, item, 3, 2027, { status: "APPROVED", approved_at: new Date() });
            await schema.client.query(`UPDATE items SET deleted_at = now() WHERE id = $1`, [item]);
            // L2-R2-F4: a second General WO, APPROVED, with an active item. Its unit (FP_IMPORT April 2027) is a unit that the script
            // does insert, so a rollback of the run has something to roll back. It must be absent after the blocked run.
            await generalWorkOrder(schema.client, items.imported, 4, 2027, { status: "APPROVED", approved_at: new Date() });
            blocked = await runScript(schema.url);
            afterBlocked = { units: await legacyLabels(schema.client), releasedAt: await approvalReleasedAt(schema.client) };
            // The operator restores the item, then runs the script again.
            await schema.client.query(`UPDATE items SET deleted_at = NULL WHERE id = $1`, [item]);
            settled = await runScript(schema.url);
            afterSettled = { units: await legacyLabels(schema.client), releasedAt: await approvalReleasedAt(schema.client) };
        }, SLOW);
        afterAll(async () => {
            await schema.drop();
        }, SLOW);

        test("an APPROVED General WO whose item is in Trash is a gap: the script exits non-zero and names the WO id", () => {
            expect(blocked.exitCode).not.toBe(0);
            expect(blocked.stderr).toContain(String(workOrderId));
            expect(blocked.stdout).not.toContain("released at");
        });

        test("the gap rolls back the whole run: the unit that the script inserted is gone, and there is no release time", () => {
            expect(afterBlocked).toEqual({ units: [], releasedAt: null });
        });


        test("after the item is restored, the next run stores the unit and the release time together", () => {
            expect(settled.stderr).toBe("");
            expect(settled.exitCode).toBe(0);
            expect(afterSettled.units).toEqual(["RM_GROUP:FFO:2027-03", "RM_GROUP:FP_IMPORT:2027-04"]);
            expect(afterSettled.releasedAt).not.toBeNull();
        });
    });

    describe("the completeness check sends no parameter per WO (L2-R2-F1)", () => {
        let schema: Schema;
        let db: PrismaClient;
        const MONTHS = 36;

        beforeAll(async () => {
            schema = await openSchema("t49width", "AB");
            await schema.client.query("SET session_replication_role = replica");
            const items = await seedItems(schema.client);
            // One APPROVED General WO per month of three years: 36 WOs, 36 units.
            for (let index = 0; index < MONTHS; index += 1) {
                await generalWorkOrder(schema.client, items.ffo, (index % 12) + 1, 2027 + Math.floor(index / 12), { status: "APPROVED", approved_at: new Date() });
            }
            db = prismaOn(schema.url);
        }, SLOW);
        afterAll(async () => {
            await db.$disconnect();
            await schema.drop();
        }, SLOW);

        test("the reads of the legacy unit table carry a constant number of bind parameters, whatever the number of WOs", async () => {
            const spy = spyOn(Client.prototype, "query");
            spy.mockClear();
            let run: Awaited<ReturnType<typeof runLegacyBackfill>>;
            let calls: unknown[][];
            try {
                run = await runLegacyBackfill(db);
                // Read the calls before the restore: a restore clears them.
                calls = spy.mock.calls.map((call) => [...call]);
            } finally {
                spy.mockRestore();
            }
            const reads = calls.flatMap(([query]) => {
                const config: unknown = query;
                if (typeof config !== "object" || config === null || !("text" in config) || typeof config.text !== "string") return [];
                const values = "values" in config && Array.isArray(config.values) ? config.values.length : 0;
                return /^\s*SELECT[\s\S]*"recommendation_legacy_units"/i.test(config.text) ? [values] : [];
            });

            expect(run.inserted_units).toBe(MONTHS);
            expect(reads.length).toBeGreaterThan(0);
            // A constant: the ORM adds one OFFSET parameter. Before the fix the read had four parameters per WO (144 here).
            expect(Math.max(...reads)).toBeLessThanOrEqual(2);
        }, SLOW);
    });

    describe("the release transaction (R17, PV4)", () => {
        let schema: Schema;
        let observer: Client;
        let first: PrismaClient;
        let second: PrismaClient;

        beforeAll(async () => {
            schema = await openSchema("t49race", "AB");
            await schema.client.query("SET session_replication_role = replica");
            const items = await seedItems(schema.client);
            await seedGeneralUnits(schema.client, items);
            observer = new Client({ connectionString: schema.url });
            await observer.connect();
            first = prismaOn(schema.url);
            second = prismaOn(schema.url);
        }, SLOW);
        afterAll(async () => {
            await first.$disconnect();
            await second.$disconnect();
            await observer.end();
            await schema.drop();
        }, SLOW);

        // L2-R1-F6: every case starts from the state before the release, so no case depends on the order of the others.
        beforeEach(async () => {
            await observer.query(`UPDATE recommendation_release_settings SET approval_released_at = NULL WHERE id = 1`);
            await observer.query(`DELETE FROM recommendation_legacy_units`);
        });

        const holdAfterInsert = () => {
            let open!: () => void;
            let reached!: () => void;
            const gate = new Promise<void>((resolve) => { open = resolve; });
            const holding = new Promise<void>((resolve) => { reached = resolve; });
            // `holds` tells whether the run reached the hold before it ended, so a run that never calls the hook fails an assertion, not a timeout.
            const holds = (run: Promise<unknown>): Promise<boolean> => Promise.race([holding.then(() => true), run.then(() => false, () => false)]);
            return { open, holds, hook: async () => { reached(); await gate; } };
        };

        test("a read from another connection sees no membership row and no release time while the backfill is held after its insert (PV4)", async () => {
            const held = holdAfterInsert();
            const run = runLegacyBackfill(first, { afterInsert: held.hook });
            expect(await held.holds(run)).toBe(true);

            const during = { units: await legacyLabels(observer), releasedAt: await approvalReleasedAt(observer) };
            held.open();
            const result = await run;
            const after = { units: await legacyLabels(observer), releasedAt: await approvalReleasedAt(observer) };

            expect(during).toEqual({ units: [], releasedAt: null });
            expect(result.outcome).toBe("RELEASED");
            expect(after.units).toEqual(GENERAL_LEGACY_UNITS);
            expect(after.releasedAt).toBe(result.approval_released_at.toISOString());
        }, SLOW);

        test("a backfill that fails between the insert and the release update leaves neither, and the next run stores both (PV4)", async () => {
            const failure = await runLegacyBackfill(first, { afterInsert: async () => { throw new Error("injected fault"); } }).then(() => null, (error: Error) => error.message);
            const afterFault = { units: await legacyLabels(observer), releasedAt: await approvalReleasedAt(observer) };
            const retry = await runLegacyBackfill(second);
            const afterRetry = { units: await legacyLabels(observer), releasedAt: await approvalReleasedAt(observer) };

            expect(failure).toContain("injected fault");
            expect(afterFault).toEqual({ units: [], releasedAt: null });
            expect(retry.outcome).toBe("RELEASED");
            expect(afterRetry.units).toEqual(GENERAL_LEGACY_UNITS);
            expect(afterRetry.releasedAt).toBe(retry.approval_released_at.toISOString());
        }, SLOW);

        test("two backfills race on the release row lock: the second waits, then ends with no second write (R17)", async () => {
            const held = holdAfterInsert();
            const winner = runLegacyBackfill(first, { afterInsert: held.hook });
            expect(await held.holds(winner)).toBe(true);

            const loser = runLegacyBackfill(second);
            // The loser must wait on the row lock of the winner before the test lets the winner finish.
            await waitFor(
                async () => ((await observer.query<{ n: number }>(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`)).rows[0] as { n: number }).n > 0,
                "the second backfill to wait on the release row lock",
            );
            const rowsWhileWaiting = await legacyRows(observer);
            held.open();
            const [won, lost] = await Promise.all([winner, loser]);
            const rowsAfter = await legacyRows(observer);

            expect(rowsWhileWaiting).toEqual([]);
            expect(won.outcome).toBe("RELEASED");
            expect(won.inserted_units).toBe(GENERAL_LEGACY_UNITS.length);
            expect(lost.outcome).toBe("ALREADY_RELEASED");
            expect(lost.inserted_units).toBe(0);
            expect(lost.approval_released_at).toEqual(won.approval_released_at);
            expect(rowsAfter.map(legacyLabel).sort()).toEqual(GENERAL_LEGACY_UNITS);
            expect(await approvalReleasedAt(observer)).toBe(won.approval_released_at.toISOString());
        }, SLOW);
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// The rollback of B (SF2, P1-R29-F3; LF2, P1-R30-F1, P2-R30-F2, P3-R30-F3, P4-R30-F2). One `client.query()` of the whole file
// runs as one implicit transaction, so it proves no wrapper. Two separate proofs: (a) the statements one by one on a scratch
// connection, (b) `prisma migrate deploy` with a failing copy of B.
// L2-R1-F2: only proof (a) proves the BEGIN and COMMIT wrapper. It sends one statement per call on purpose. Prisma 7.9.1 sends a
// migration file as one batch, so on a copy of B without BEGIN only proof (a) fails; proof (b) still shows what a deploy leaves
// behind: the migration recorded as failed (`finished_at` null) and the objects of B rolled back.

const B_COLUMNS: Record<string, string[]> = {
    rm_work_orders: ["priority"],
    recommendation_sign_offs: ["seq", "end_note", "is_empty_confirmation", "maker_sign_off_id"],
    rm_work_order_changes: ["unit_scope", "unit_planning_group", "unit_prodev_projection_id"],
    recommendation_release_settings: ["approval_released_at"],
    po_work_order_allocations: ["recommendation_sign_off_id", "work_order_priority"],
};
const B_TABLES = ["recommendation_legacy_units", "recommendation_unit_events", "recommendation_action_requests"];
const B_TYPES = ["RMWorkOrderPriority", "RecommendationUnitEventType"];
const B_CHECKS = [
    "recommendation_sign_offs_end_note_check", "recommendation_sign_offs_empty_confirmation_check", "recommendation_sign_offs_maker_link_check",
    "rm_work_order_changes_unit_shape_check", "po_work_order_allocations_recommendation_pair_check",
    ...["legacy_units", "unit_events"].flatMap((table) => ["scope_shape", "month", "year"].map((rule) => `recommendation_${table}_${rule}_check`)),
    "recommendation_unit_events_po_event_check", "recommendation_unit_events_move_event_check",
];
const B_INDEXES = [
    "rm_work_orders_year_month_priority_idx", "recommendation_sign_offs_seq_key", "recommendation_sign_offs_scope_year_month_seq_idx",
    "recommendation_sign_offs_maker_sign_off_id_idx", "recommendation_sign_offs_maker_sign_off_key", "rm_work_order_changes_unit_scope_year_month_created_at_idx",
    "recommendation_legacy_units_rm_group_key", "recommendation_legacy_units_prodev_key", "recommendation_legacy_units_discontinue_key",
    "po_work_order_allocations_recommendation_sign_off_id_idx", "po_work_order_allocations_work_order_sign_off_key",
    "recommendation_unit_events_scope_year_month_idx", "recommendation_unit_events_prodev_projection_id_idx", "recommendation_unit_events_sign_off_id_idx",
    "recommendation_action_requests_idempotency_scope_idempotenc_key",
];

/** The objects of B that exist in the public schema of a connection's database, by name. */
const factsOfB = async (client: Client) => {
    const columns = await client.query<{ item: string }>(
        `SELECT table_name || '.' || column_name AS item FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = ANY($1) AND column_name = ANY($2) ORDER BY 1`,
        [Object.keys(B_COLUMNS), Object.values(B_COLUMNS).flat()],
    );
    const relations = await client.query<{ item: string }>(
        `SELECT c.relname AS item FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname = ANY($1) ORDER BY 1`,
        [[...B_TABLES, "recommendation_sign_offs_seq_seq", ...B_INDEXES]],
    );
    const types = await client.query<{ item: string }>(
        `SELECT t.typname AS item FROM pg_type t WHERE t.typnamespace = 'public'::regnamespace AND t.typname = ANY($1) ORDER BY 1`,
        [B_TYPES],
    );
    const checks = await client.query<{ item: string }>(`SELECT conname AS item FROM pg_constraint WHERE contype = 'c' AND conname = ANY($1) ORDER BY 1`, [B_CHECKS]);
    const roleCheck = await client.query<{ definition: string }>(
        `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = 'recommendation_sign_offs_end_reason_role_check'`,
    );
    // Sorted in JavaScript: the collation of the database ignores underscores, and the expected lists are sorted here too.
    return {
        columns: columns.rows.map((row) => row.item).sort(),
        relations: relations.rows.map((row) => row.item).sort(),
        types: types.rows.map((row) => row.item).sort(),
        checks: checks.rows.map((row) => row.item).sort(),
        // L2-R1-F4: the full definition, or null when the CHECK is missing. "Restored" and "missing" are different states.
        roleCheckDefinition: roleCheck.rows[0]?.definition ?? null,
    };
};
/** The objects that B adds are all absent. `roleCheckDefinition` is the CHECK that B replaces: pass the definition that exists before B. */
const emptyFactsWith = (roleCheckDefinition: string | null) => ({ columns: [], relations: [], types: [], checks: [], roleCheckDefinition });
const statementsOf = (text: string): string[] =>
    text.replace(/--.*$/gm, "").split(";").map((statement) => statement.replace(/\s+/g, " ").trim()).filter((statement) => statement.length > 0);
const withFailureBeforeCommit = (sql: string): string => {
    const commitAt = sql.lastIndexOf("COMMIT;");
    if (commitAt < 0) throw new Error("migration B has no COMMIT");
    return `${sql.slice(0, commitAt)}SELECT 1 / 0;\n${sql.slice(commitAt)}`;
};

describe("the rollback of B, proof (a): the statements one by one", () => {
    let schema: Schema;
    beforeAll(async () => {
        schema = await openSchema("t49stmt", "A");
    }, SLOW);
    afterAll(async () => {
        await schema.drop();
    }, SLOW);

    const connect = async (): Promise<Client> => {
        const connection = new Client({ connectionString: schema.url });
        await connection.connect();
        return connection;
    };

    test("a failing statement before COMMIT leaves no object of B, and the same statements without it leave all of them", async () => {
        const failing = statementsOf(withFailureBeforeCommit(await Bun.file(B_FILE).text()));
        const complete = statementsOf(await Bun.file(B_FILE).text());
        const observer = await connect();
        try {
            const baseline = await factsOfB(observer);
            expect(baseline).toEqual(emptyFactsWith(baseline.roleCheckDefinition));
            // The CHECK that B replaces exists before B and does not name REJECTED yet.
            expect(baseline.roleCheckDefinition).not.toBeNull();
            expect(baseline.roleCheckDefinition).not.toContain("REJECTED");

            // Proof (a) sends the statements one by one on purpose: that is the only way to prove the BEGIN and COMMIT wrapper
            // of the file. Prisma 7.9.1 sends one file as one batch (T49 evidence), so a deploy shows only the end state of (b).
            // A failing statement stops the run, and the connection ends as it ends when a deploy fails: PostgreSQL rolls back
            // the open transaction.
            const runner = await connect();
            let failure: string | undefined;
            try {
                for (const statement of failing) await runner.query(statement);
            } catch (error) {
                failure = error instanceof DatabaseError ? error.code : String(error);
            }
            await runner.end();
            const afterFailure = await factsOfB(observer);

            expect(failure).toBe("22012");
            // The old CHECK is restored with its exact definition: neither dropped nor replaced.
            expect(afterFailure).toEqual(emptyFactsWith(baseline.roleCheckDefinition));

            // Control: the statements without the failure commit, so the facts query does see every object of B.
            const control = await connect();
            for (const statement of complete) await control.query(statement);
            await control.end();
            const afterControl = await factsOfB(observer);

            expect(afterControl.columns).toHaveLength(Object.values(B_COLUMNS).flat().length);
            expect(afterControl.relations.sort()).toEqual([...B_TABLES, "recommendation_sign_offs_seq_seq", ...B_INDEXES].sort());
            expect(afterControl.types).toEqual([...B_TYPES].sort());
            expect(afterControl.checks).toEqual([...B_CHECKS].sort());
            expect(afterControl.roleCheckDefinition).toContain("REJECTED");
            expect(afterControl.roleCheckDefinition).not.toBe(baseline.roleCheckDefinition);
        } finally {
            await observer.end();
        }
    }, SLOW);
});

describe("the rollback of B, proof (b): prisma migrate deploy with a failing copy of B", () => {
    let scratch: string;
    const created: string[] = [];
    /** The definition of the CHECK that B replaces, as it is after A and before B. */
    let roleCheckBeforeB: string | null;

    beforeAll(async () => {
        scratch = await mkdtemp(join(tmpdir(), "recommendation-b-deploy-"));
        const reference = await openSchema("t49refb", "A");
        try {
            roleCheckBeforeB = (await factsOfB(reference.client)).roleCheckDefinition;
        } finally {
            await reference.drop();
        }
    }, SLOW);
    afterAll(async () => {
        await rm(scratch, { recursive: true, force: true });
        const admin = new Client({ connectionString: env.DATABASE_URL });
        await admin.connect();
        for (const name of created) await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }, SLOW);

    /** A migrations folder with every real migration up to B, and the SQL of A and B as given; with a prisma config that points at it. */
    const prepare = async (label: string, bSql: string): Promise<{ config: string; databaseUrl: string; name: string }> => {
        const root = join(scratch, label);
        const migrations = join(root, "migrations");
        for (const name of migrationNames().filter((candidate) => candidate < A_NAME)) await cp(`${MIGRATIONS_DIR}${name}`, join(migrations, name), { recursive: true });
        await cp(`${MIGRATIONS_DIR}migration_lock.toml`, join(migrations, "migration_lock.toml"));
        await cp(`${MIGRATIONS_DIR}${A_NAME}`, join(migrations, A_NAME), { recursive: true });
        await writeFile(join(migrations, A_NAME, "migration.sql"), await Bun.file(A_FILE).text());
        await cp(`${MIGRATIONS_DIR}${B_NAME}`, join(migrations, B_NAME), { recursive: true });
        await writeFile(join(migrations, B_NAME, "migration.sql"), bSql);
        const config = join(root, "prisma.config.ts");
        await writeFile(
            config,
            `export default { schema: ${JSON.stringify(`${API_DIR}prisma/schema.prisma`)}, migrations: { path: ${JSON.stringify(migrations)} }, datasource: { url: process.env.DATABASE_URL } };\n`,
        );
        const name = `${new URL(env.DATABASE_URL).pathname.slice(1)}_replay_t49${label}_${randomUUID().slice(0, 8)}`;
        const admin = new Client({ connectionString: env.DATABASE_URL });
        await admin.connect();
        await admin.query(`CREATE DATABASE "${name}"`);
        await admin.end();
        created.push(name);
        return { config, databaseUrl: urlOf(name), name };
    };

    const deploy = async (config: string, databaseUrl: string) => {
        const child = Bun.spawn([process.execPath, "x", "prisma", "migrate", "deploy", "--config", config], {
            cwd: API_DIR, env: { ...process.env, DATABASE_URL: databaseUrl }, stdout: "pipe", stderr: "pipe",
        });
        const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
        return { stdout, stderr, exitCode };
    };

    type MigrationRecord = { migration_name: string; finished: boolean; rolled_back: boolean; steps: number };
    const records = async (databaseUrl: string): Promise<{ rows: MigrationRecord[]; facts: Awaited<ReturnType<typeof factsOfB>> }> => {
        const client = new Client({ connectionString: databaseUrl });
        await client.connect();
        try {
            const { rows } = await client.query<MigrationRecord>(
                `SELECT migration_name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS rolled_back, applied_steps_count::int AS steps
                   FROM _prisma_migrations WHERE migration_name >= $1 ORDER BY migration_name`,
                [A_NAME],
            );
            return { rows, facts: await factsOfB(client) };
        } finally {
            await client.end();
        }
    };

    test("a B that fails before COMMIT exits non-zero, is recorded as failed (finished_at null), and leaves no object of B", async () => {
        const target = await prepare("fail", withFailureBeforeCommit(await Bun.file(B_FILE).text()));

        const result = await deploy(target.config, target.databaseUrl);
        const state = await records(target.databaseUrl);

        // Prisma reports the aborted transaction, not the SQL error. A and the earlier migrations finished, so the failure is B's.
        expect(`${result.stdout}${result.stderr}`).toContain(`Applying migration \`${B_NAME}\``);
        expect(result.exitCode).not.toBe(0);
        expect(state.rows).toEqual([
            { migration_name: A_NAME, finished: true, rolled_back: false, steps: 1 },
            { migration_name: B_NAME, finished: false, rolled_back: false, steps: 0 },
        ]);
        // L2-R1-F4: the CHECK that B replaces is back with its old definition, so "restored" differs from "missing".
        expect(roleCheckBeforeB).not.toBeNull();
        expect(state.facts).toEqual(emptyFactsWith(roleCheckBeforeB));
    }, SLOW);

    test("the same deploy with the real B records A then B as finished and leaves every object of B (control)", async () => {
        const target = await prepare("pass", await Bun.file(B_FILE).text());

        const result = await deploy(target.config, target.databaseUrl);
        const state = await records(target.databaseUrl);

        expect(result.exitCode).toBe(0);
        expect(state.rows).toEqual([
            { migration_name: A_NAME, finished: true, rolled_back: false, steps: 1 },
            { migration_name: B_NAME, finished: true, rolled_back: false, steps: 1 },
        ]);
        expect(state.facts.checks).toEqual([...B_CHECKS].sort());
        expect(state.facts.roleCheckDefinition).toContain("REJECTED");
        expect(state.facts.roleCheckDefinition).not.toBe(roleCheckBeforeB);
    }, SLOW);
});
