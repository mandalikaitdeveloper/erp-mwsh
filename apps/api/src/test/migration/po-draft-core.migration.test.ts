import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { createReplayDatabase, insertRow, migrationNames, type ReplayDatabase } from "./qc-migration-replay.js";

// bun run --cwd apps/api test:migration
// PU1 T9 (D11, D13, T11; BR8, BR12, BR13, BR19): the real SQL of the PU1 draft PO core migrations runs on a disposable database
// that holds every migration folder up to the last one. The test database itself is never changed.
// PO_DRAFT_CORE_LAST_MIGRATION (RED run only): the last folder to apply. A value before 20261230000200 builds the old schema.
const LAST = process.env.PO_DRAFT_CORE_LAST_MIGRATION ?? migrationNames().at(-1)!;
const SLOW = 600_000;

type DbError = { code?: string; constraint?: string; message: string };

let replay: ReplayDatabase;
const id = (): string => randomUUID();
const hash = (length: number): string => "a".repeat(length);

/**
 * Runs `body` in a transaction that always rolls back, so no row stays behind. Returns the error that Postgres raised, or null.
 * Foreign keys are off (replica role): the scratch rows skip the parents (PO, supplier, item). Every CHECK rule stays on.
 */
async function attempt<T>(body: () => Promise<T>): Promise<{ error: DbError | null; value: T | null }> {
    await replay.client.query("BEGIN");
    try {
        return { error: null, value: await body() };
    } catch (error) {
        return { error: error as DbError, value: null };
    } finally {
        await replay.client.query("ROLLBACK");
    }
}

const insertPo = async (): Promise<string> => {
    const po = id();
    await insertRow(replay.client, "purchase_orders", { id: po, slug: `po-${po}`, supplier_id: 1, exchange_rate: 1 });
    return po;
};

const insertLine = (po: string, over: Record<string, unknown>) =>
    insertRow(replay.client, "purchase_order_items", { id: id(), slug: `line-${id()}`, po_id: po, rm_id: `rm-${id().slice(0, 8)}`, ordered_qty: 10, unit_price: 1, rm_name_snapshot: "scratch", ...over });

const insertChange = (po: string, type: string, poItemId: string | null) =>
    insertRow(replay.client, "purchase_order_changes", { id: id(), po_id: po, po_item_id: poItemId, type, before: "{}", after: "{}", created_by: "t9@test.local" });

const insertBulk = (scope: string, key: string, requestHash: string) =>
    insertRow(replay.client, "purchase_order_bulk_requests", { id: id(), idempotency_scope: scope, idempotency_key: key, request_hash: requestHash });

beforeAll(async () => {
    replay = await createReplayDatabase("pudc", LAST);
    await replay.client.query("SET session_replication_role = replica");
}, SLOW);

afterAll(async () => {
    await replay?.drop();
}, SLOW);

describe("purchase_order_items (BR8, BR19)", () => {
    test("a line with ordered_qty = 0 inserts", async () => {
        const { error } = await attempt(async () => insertLine(await insertPo(), { ordered_qty: 0 }));
        expect(error?.message).toBeUndefined();
    });

    test("ordered_qty < 0 fails purchase_order_items_quantity_check", async () => {
        const { error } = await attempt(async () => insertLine(await insertPo(), { ordered_qty: -1 }));
        expect(error?.code).toBe("23514");
        expect(error?.constraint).toBe("purchase_order_items_quantity_check");
    });

    test("manual_qty > ordered_qty fails purchase_order_items_quantity_check", async () => {
        const { error } = await attempt(async () => insertLine(await insertPo(), { ordered_qty: 1, manual_qty: 2 }));
        expect(error?.code).toBe("23514");
        expect(error?.constraint).toBe("purchase_order_items_quantity_check");
    });

    test("manual_priority is nullable and has no default", async () => {
        const { rows } = await replay.client.query<{ is_nullable: string; column_default: string | null }>(
            `SELECT is_nullable, column_default FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'purchase_order_items' AND column_name = 'manual_priority'`,
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]!.is_nullable).toBe("YES");
        expect(rows[0]!.column_default).toBeNull();
    });
});

describe("purchase_order_changes (BR13)", () => {
    test("a DRAFT_UPDATED row with a po_item_id fails purchase_order_changes_draft_row_check", async () => {
        const { error } = await attempt(async () => {
            const po = await insertPo();
            const line = id();
            await insertLine(po, { id: line });
            await insertChange(po, "DRAFT_UPDATED", line);
        });
        expect(error?.code).toBe("23514");
        expect(error?.constraint).toBe("purchase_order_changes_draft_row_check");
    });

    test("a DRAFT_UPDATED row without a po_item_id inserts", async () => {
        const { error } = await attempt(async () => insertChange(await insertPo(), "DRAFT_UPDATED", null));
        expect(error?.message).toBeUndefined();
    });

    test("an old type with a po_item_id inserts", async () => {
        const { error } = await attempt(async () => {
            const po = await insertPo();
            const line = id();
            await insertLine(po, { id: line });
            await insertChange(po, "AMENDED", line);
        });
        expect(error?.message).toBeUndefined();
    });
});

describe("purchase_order_bulk_requests (BR12, N12)", () => {
    test("a row with response null inserts (the claim)", async () => {
        const { error, value } = await attempt(async () => {
            await insertBulk("scope-a", id(), hash(64));
            const { rows } = await replay.client.query<{ response: unknown }>(`SELECT "response" FROM "purchase_order_bulk_requests" WHERE "idempotency_scope" = 'scope-a'`);
            return rows[0]!.response;
        });
        expect(error?.message).toBeUndefined();
        expect(value).toBeNull();
    });

    test("a second row with the same scope and key fails the unique index", async () => {
        const key = id();
        const { error } = await attempt(async () => {
            await insertBulk("scope-b", key, hash(64));
            await insertBulk("scope-b", key, hash(64));
        });
        expect(error?.code).toBe("23505");
        expect(error?.constraint).toBe("purchase_order_bulk_requests_idempotency_scope_idempotency__key");
    });

    test("a 63-character request_hash fails purchase_order_bulk_requests_hash_check", async () => {
        const { error } = await attempt(async () => insertBulk("scope-c", id(), hash(63)));
        expect(error?.code).toBe("23514");
        expect(error?.constraint).toBe("purchase_order_bulk_requests_hash_check");
    });
});
