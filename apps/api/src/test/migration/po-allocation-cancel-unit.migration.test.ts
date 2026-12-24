import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { createReplayDatabase, insertRow, migrationNames, refusal, type ReplayDatabase } from "./qc-migration-replay.js";

// bun run --cwd apps/api test:migration
// D9 T13 (BR12, D03, D11, D13, H07; AC24, AC25): the real SQL of <D9 migration folder> (plan N2: the one folder whose name ends in
// _po_allocation_cancel_unit, read from the checkout, never typed) runs on disposable databases. Each database holds every migration
// folder that sorts before it (the predecessor cutoff), the old rows that the old CHECK allows, and then the file runs as one simple query
// with no transaction from the harness: the file holds its own BEGIN; and COMMIT;.
// PO_CANCEL_UNIT_MIGRATION_SQL (plan N18 way (a), mutation checks only): a path to a mutated copy of the SQL. It replaces the real file.
// The test database itself is never changed. A crashed run leaves only databases named like <test database>_replay_* or _deploy_*.
const API_DIR = fileURLToPath(new URL("../../../", import.meta.url));
const MIGRATIONS_DIR = `${API_DIR}prisma/migrations/`;
const SCHEMA_PATH = `${API_DIR}prisma/schema.prisma`;
const RECOMMENDATION_FIRST = "20261230000000";
const SLOW = 600_000;

const D9_FOLDERS = readdirSync(MIGRATIONS_DIR).filter((name) => /^\d{14}_po_allocation_cancel_unit$/.test(name));
const D9 = D9_FOLDERS[0] ?? "";
const PREDECESSORS = migrationNames().filter((name) => name < D9);
const CUTOFF = PREDECESSORS.at(-1) ?? "";
const SQL_PATH = process.env.PO_CANCEL_UNIT_MIGRATION_SQL ?? `${MIGRATIONS_DIR}${D9}/migration.sql`;
const migrationSql = (): string => readFileSync(SQL_PATH, "utf8");

/**
 * The same SQL with a failure just before its last COMMIT;: the repair UPDATE and the audit insert already ran. A mutated copy
 * without COMMIT; (plan N18, M13-10) gets the failure at the end of the file, so the path still reaches Prisma and the
 * database state is read from a new connection (B3-R1-F6).
 */
function withInjectedFailure(sql: string): string {
    const at = sql.lastIndexOf("COMMIT;");
    if (at < 0) return `${sql}\nDO $$ BEGIN RAISE EXCEPTION 'injected failure after the repair'; END $$;\n`;
    return `${sql.slice(0, at)}DO $$ BEGIN RAISE EXCEPTION 'injected failure after the repair'; END $$;\n\n${sql.slice(at)}`;
}

const uuid = (tail: number): string => `d9c0ffee-0000-4000-9000-${String(tail).padStart(12, "0")}`;
// One PO line per case, one allocation each. Ids are fixed so that a test reads a row by name.
const L1 = { po: uuid(101), line: uuid(11), allocation: uuid(21) }; // 300 PCS on 3 ROLL, ratio 100/1, stored 1
const L2 = { po: uuid(102), line: uuid(12), allocation: uuid(22) }; // a line without a ratio (old RM line), stored 5
const L3 = { po: uuid(103), line: uuid(13), allocation: uuid(23) }; // 0.02 kg, ratio 11/10, stored 0.01 (exact 0.011, stored again 0.01)
const L4 = { po: uuid(104), line: uuid(14), allocation: uuid(24) }; // ratio 1/1 (a line of the item migration), stored 2
const L5 = { po: uuid(105), line: uuid(15), allocation: uuid(25) }; // ratio 100/1, nothing cancelled
const L6 = { po: uuid(106), line: uuid(16), allocation: uuid(26) }; // AC25 (1): stored 4 on 300 PCS, ratio 100/1
const L7 = { po: uuid(107), line: uuid(17), allocation: uuid(27) }; // AC25 (2): stored 0.01 on 0.01 kg, ratio 1001/1000
const ALL = [L1, L2, L3, L4, L5, L6, L7];

type Fixture = { line: typeof L1; ratio: [number, number] | null; allocated: number; cancelled: number; work_order_id: number };

/** Old rows. The old CHECK holds cancelled_qty <= allocated_qty (20260811160000_purchase_po_open_plan1/migration.sql:270-272), so every row is legal. */
async function writeOldRows(client: Client, rows: Fixture[]): Promise<void> {
    // The scratch rows skip the parents (PO, item, unit, work order): foreign keys and triggers are off only while they are written.
    await client.query("SET session_replication_role = replica");
    try {
        for (const row of rows) {
            // The allocation keeps a real work order: the backfill UPDATE of the file runs in the same transaction as the repair UPDATE, and
            // PostgreSQL checks the foreign key again for a row version that the transaction wrote itself.
            await insertRow(client, "rm_work_orders", { id: row.work_order_id, rm_id: `rm-wo-${row.work_order_id}`, month: 1, year: 2026, quantity: 1 });
            const ratio = row.ratio;
            await insertRow(client, "purchase_order_items", {
                id: row.line.line, slug: `d9-${row.line.line.slice(-4)}`, po_id: row.line.po, ordered_qty: 1000, unit_price: 1, rm_name_snapshot: "scratch",
                ...(ratio
                    ? { item_id: `item-${row.line.line.slice(-4)}`, item_type: "RM", unit_id: 1, item_unit_ratio_n: ratio[0], item_unit_ratio_d: ratio[1] }
                    : { rm_id: `rm-${row.line.line.slice(-4)}` }),
            });
            await insertRow(client, "po_work_order_allocations", {
                id: row.line.allocation, work_order_id: row.work_order_id, po_item_id: row.line.line, allocated_qty: row.allocated, cancelled_qty: row.cancelled, created_by: "d9@test.local",
            });
        }
    } finally {
        await client.query("SET session_replication_role = origin");
    }
}

const AC24_ROWS: Fixture[] = [
    { line: L1, ratio: [100, 1], allocated: 300, cancelled: 1, work_order_id: 1 },
    { line: L2, ratio: null, allocated: 10, cancelled: 5, work_order_id: 2 },
    { line: L3, ratio: [11, 10], allocated: 0.02, cancelled: 0.01, work_order_id: 3 },
    { line: L4, ratio: [1, 1], allocated: 5, cancelled: 2, work_order_id: 4 },
    { line: L5, ratio: [100, 1], allocated: 50, cancelled: 0, work_order_id: 5 },
];
const AC25_ABOVE_ALLOCATED: Fixture[] = [{ line: L6, ratio: [100, 1], allocated: 300, cancelled: 4, work_order_id: 6 }];
const AC25_ROUNDED_EQUAL: Fixture[] = [{ line: L7, ratio: [1001, 1000], allocated: 0.01, cancelled: 0.01, work_order_id: 7 }];

async function clearOldRows(client: Client): Promise<void> {
    await client.query(`DELETE FROM "po_work_order_allocations" WHERE "id" = ANY($1::text[])`, [ALL.map((row) => row.allocation)]);
    await client.query(`DELETE FROM "purchase_order_items" WHERE "id" = ANY($1::text[])`, [ALL.map((row) => row.line)]);
    await client.query(`DELETE FROM "rm_work_orders" WHERE "id" BETWEEN 1 AND 7`);
}

async function connectTo(database: string): Promise<Client> {
    const url = new URL(env.DATABASE_URL);
    url.pathname = `/${database}`;
    const client = new Client({ connectionString: url.toString() });
    await client.connect();
    return client;
}

async function currentDatabase(client: Client): Promise<string> {
    const { rows } = await client.query<{ name: string }>("SELECT current_database() AS name");
    return rows[0]!.name;
}

type State = { column: boolean; table: boolean; cancelled: Record<string, string> };

/** What a fresh connection sees: the column, the audit table, and every stored cancelled_qty. */
async function stateOf(database: string): Promise<State> {
    const second = await connectTo(database);
    try {
        const column = await second.query(
            `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'po_work_order_allocations' AND column_name = 'cancelled_line_qty'`,
        );
        const table = await second.query(`SELECT to_regclass('public.po_allocation_cancel_repairs') AS name`);
        const { rows } = await second.query<{ id: string; cancelled_qty: string }>(`SELECT "id", "cancelled_qty"::text AS cancelled_qty FROM "po_work_order_allocations" ORDER BY "id"`);
        return { column: column.rowCount === 1, table: table.rows[0].name !== null, cancelled: Object.fromEntries(rows.map((row) => [row.id, row.cancelled_qty])) };
    } finally {
        await second.end();
    }
}

async function dropDatabase(name: string): Promise<void> {
    const admin = new Client({ connectionString: env.DATABASE_URL });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.end();
}

type AllocationRow = { id: string; cancelled_qty: string; cancelled_line_qty: string };
const readAllocations = async (client: Client): Promise<Record<string, AllocationRow>> => {
    const { rows } = await client.query<AllocationRow>(
        `SELECT "id", "cancelled_qty"::text AS cancelled_qty, "cancelled_line_qty"::text AS cancelled_line_qty FROM "po_work_order_allocations" ORDER BY "id"`,
    );
    return Object.fromEntries(rows.map((row) => [row.id, row]));
};

beforeAll(() => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the PO allocation cancel unit migration test needs a _test database");
    if (D9_FOLDERS.length !== 1) throw new Error(`expected exactly one migration folder that ends in _po_allocation_cancel_unit, found ${D9_FOLDERS.length}`);
});

describe("the order and the structure of the migration (plan N2)", () => {
    test("(9) the folder sorts after every migration of the checkout except 20261230000000 and later, and before 20261230000000 (the staging lock order, BR12)", () => {
        const others = migrationNames().filter((name) => name !== D9);

        expect(D9 < RECOMMENDATION_FIRST).toBe(true);
        expect(others.filter((name) => name < RECOMMENDATION_FIRST && name > D9)).toEqual([]);
        expect(D9 > "20261223100000_qc_internal_delivery_note_repair").toBe(true);
        expect(D9 > "20261214140000_po_qc_item_key").toBe(true);
        expect(CUTOFF).not.toBe("");
    });

    test("(1) the first statement is BEGIN; and the last statement is COMMIT; (the file holds its own transaction, BR12)", () => {
        const statements = migrationSql()
            .split("\n")
            .filter((line) => !line.trim().startsWith("--") && line.trim() !== "");

        expect(statements[0]!.trim()).toBe("BEGIN;");
        expect(statements.at(-1)!.trim()).toBe("COMMIT;");
    });
});

describe("the real SQL on a database with the old rows (AC24)", () => {
    let replay: ReplayDatabase;
    let allocations: Record<string, AllocationRow>;

    beforeAll(async () => {
        replay = await createReplayDatabase("pocu", CUTOFF);
        await writeOldRows(replay.client, AC24_ROWS);
        replay.notices.length = 0;
        // One simple query, no transaction from the harness.
        await replay.client.query(migrationSql());
        allocations = await readAllocations(replay.client);
    }, SLOW);

    afterAll(async () => {
        await replay?.drop();
    }, SLOW);

    test("(2) the backfill: cancelled_line_qty is the old stored value on every row (BR2, BR12)", () => {
        expect(allocations[L1.allocation]!.cancelled_line_qty).toBe("1.00");
        expect(allocations[L2.allocation]!.cancelled_line_qty).toBe("5.00");
        expect(allocations[L3.allocation]!.cancelled_line_qty).toBe("0.01");
        expect(allocations[L4.allocation]!.cancelled_line_qty).toBe("2.00");
        expect(allocations[L5.allocation]!.cancelled_line_qty).toBe("0.00");
    });

    test("(3) the new CHECK refuses a negative cancelled_line_qty and names itself (D13)", async () => {
        await replay.client.query("BEGIN");
        const refused = await refusal(replay.client, `UPDATE "po_work_order_allocations" SET "cancelled_line_qty" = -0.01 WHERE "id" = '${L2.allocation}'`);
        await replay.client.query("ROLLBACK");

        expect(refused?.code).toBe("23514");
        expect(refused?.constraint).toBe("po_work_order_allocations_cancelled_line_check");
    });

    test("(4) AC24: the 300 PCS allocation stores 100.00, keeps 1.00, and has one audit row (old 1, new 100, ratio 100/1)", async () => {
        const { rows } = await replay.client.query(
            `SELECT "allocation_id", "work_order_id", "po_item_id", "old_cancelled_qty"::text AS old_qty, "new_cancelled_qty"::text AS new_qty, "ratio_n"::text AS ratio_n, "ratio_d"::text AS ratio_d
             FROM "po_allocation_cancel_repairs" WHERE "allocation_id" = $1`,
            [L1.allocation],
        );

        expect(allocations[L1.allocation]!.cancelled_qty).toBe("100.00");
        expect(rows).toEqual([{ allocation_id: L1.allocation, work_order_id: 1, po_item_id: L1.line, old_qty: "1.00", new_qty: "100.00", ratio_n: "100", ratio_d: "1" }]);
    });

    test("(4) AC24: the line without a ratio keeps 5 and 5, the 1/1 line keeps 2 and 2, and the cancelled-zero row stays 0", () => {
        expect(allocations[L2.allocation]).toMatchObject({ cancelled_qty: "5.00", cancelled_line_qty: "5.00" });
        expect(allocations[L4.allocation]).toMatchObject({ cancelled_qty: "2.00", cancelled_line_qty: "2.00" });
        expect(allocations[L5.allocation]).toMatchObject({ cancelled_qty: "0.00", cancelled_line_qty: "0.00" });
    });

    test("(4) AC24: the 11/10 row stays 0.01 (exact 0.011 rounds back to the stored value) with no audit row", async () => {
        const { rows } = await replay.client.query(`SELECT "allocation_id" FROM "po_allocation_cancel_repairs" ORDER BY "allocation_id"`);

        expect(allocations[L3.allocation]).toMatchObject({ cancelled_qty: "0.01", cancelled_line_qty: "0.01" });
        expect(rows).toEqual([{ allocation_id: L1.allocation }]);
    });

    test("(4) AC24: the notices count 2 eligible rows and 1 changed row, and 0 closed lines (Q-D9-2)", () => {
        expect(replay.notices.filter((message) => message.includes("po_allocation_cancel_unit"))).toEqual([
            "po_allocation_cancel_unit: 2 eligible rows, 1 changed rows",
            "po_allocation_cancel_unit: 0 closed lines, 0 changed rows",
        ]);
    });

    test("(8) D11: the statement of the draft delete removes the allocation and keeps its audit row (no foreign key)", async () => {
        const deleted = await replay.client.query(
            `DELETE FROM "po_work_order_allocations" WHERE "po_item_id" IN (SELECT "id" FROM "purchase_order_items" WHERE "po_id" = $1)`,
            [L1.po],
        );
        const left = await replay.client.query(`SELECT 1 FROM "po_work_order_allocations" WHERE "id" = $1`, [L1.allocation]);
        const audit = await replay.client.query(`SELECT 1 FROM "po_allocation_cancel_repairs" WHERE "allocation_id" = $1`, [L1.allocation]);

        expect(deleted.rowCount).toBe(1);
        expect(left.rowCount).toBe(0);
        expect(audit.rowCount).toBe(1);
    });
});

// D9 CODE review r1 (Q-D9-2, data.md → Repair steps 5 and 6): a closed line replays the close storage rule; every half-up rounding
// runs in whole cents with integer arithmetic; repaired_at is UTC. Each line has its own ids so that a test reads a row by name.
type AllocationSpec = { id: string; work_order_id: number; allocated: number | string; cancelled: number | string; created_at: string };
type LineSpec = {
    po: string;
    line: string;
    ratio: [number | string, number | string];
    ordered: number | string;
    line_cancelled: number | string;
    received?: number | string;
    // M-R2-F3: receipt items of the coverage reader. `count` marks a physical receipt of a COUNT incoming (it earns coverage only through a correction).
    receipts?: ReceiptSpec[];
    corrections?: Array<{ receipt: string; delta: number | string }>;
    allocations: AllocationSpec[];
};
type ReceiptSpec = { key: string; qty: number | string; type?: "RECEIPT" | "REVERSAL"; reversal_of?: string; missing?: number | string; count?: boolean };

async function writeLines(client: Client, lines: LineSpec[]): Promise<void> {
    await client.query("SET session_replication_role = replica");
    try {
        for (const spec of lines) {
            await insertRow(client, "purchase_order_items", {
                id: spec.line, slug: `d9r1-${spec.line.slice(-4)}`, po_id: spec.po, ordered_qty: spec.ordered, cancelled_qty: spec.line_cancelled, unit_price: 1,
                rm_name_snapshot: "scratch", item_id: `item-${spec.line.slice(-4)}`, item_type: "RM", unit_id: 1, item_unit_ratio_n: spec.ratio[0], item_unit_ratio_d: spec.ratio[1],
            });
            if (spec.received !== undefined) {
                await insertRow(client, "purchase_receipt_items", {
                    id: randomUUID(), slug: `d9r1-rcv-${spec.line.slice(-4)}`, receipt_id: randomUUID(), po_id: spec.po, po_item_id: spec.line, type: "RECEIPT", qty: spec.received, created_by: "d9@test.local",
                });
            }
            const receiptIds = new Map<string, string>();
            for (const receipt of spec.receipts ?? []) {
                const receiptId = randomUUID();
                receiptIds.set(receipt.key, receiptId);
                await insertRow(client, "purchase_receipt_items", {
                    id: receiptId, slug: `d9r1-${receipt.key}-${spec.line.slice(-4)}`, receipt_id: randomUUID(), po_id: spec.po, po_item_id: spec.line, type: receipt.type ?? "RECEIPT",
                    qty: receipt.qty, missing_qty: receipt.missing ?? 0, created_by: "d9@test.local",
                    ...(receipt.reversal_of !== undefined && { reversal_of_item_id: receiptIds.get(receipt.reversal_of) }),
                });
                if (receipt.count === true) {
                    const incomingId = randomUUID();
                    await insertRow(client, "qc_incomings", { id: incomingId, coverage_rule: "COUNT" });
                    await insertRow(client, "qc_lots", { incoming_id: incomingId, receipt_item_id: receiptId, po_item_id: spec.line, received_qty: receipt.qty, accepted_qty: receipt.qty, hold_qty: receipt.qty, item_id: `item-${spec.line.slice(-4)}`, item_type: "RM" });
                }
            }
            for (const [index, correction] of (spec.corrections ?? []).entries()) {
                await insertRow(client, "purchase_receipt_quantity_corrections", {
                    slug: `d9r1-corr-${index}-${spec.line.slice(-4)}`, po_id: spec.po, po_item_id: spec.line, receipt_item_id: receiptIds.get(correction.receipt),
                    source_kind: "COUNT", count_id: randomUUID(), delta_qty: correction.delta, created_by: "d9@test.local",
                });
            }
            for (const allocation of spec.allocations) {
                await insertRow(client, "rm_work_orders", { id: allocation.work_order_id, rm_id: `rm-wo-${allocation.work_order_id}`, month: 1, year: 2026, quantity: 1 });
                await insertRow(client, "po_work_order_allocations", {
                    id: allocation.id, work_order_id: allocation.work_order_id, po_item_id: spec.line, allocated_qty: allocation.allocated, cancelled_qty: allocation.cancelled,
                    created_by: "d9@test.local", created_at: allocation.created_at,
                });
            }
        }
    } finally {
        await client.query("SET session_replication_role = origin");
    }
}

const allocationAt = (tail: number, work_order_id: number, allocated: number | string, cancelled: number | string, second: number): AllocationSpec => ({
    id: uuid(tail), work_order_id, allocated, cancelled, created_at: `2026-01-01T00:00:${String(second).padStart(2, "0")}Z`,
});

// Q-D9-2 (the finding B3-R1-F1): 200 ROLL at 0.5 kg per ROLL, allocation 100 kg, the old dialog stored 100 + 100 and closed the line.
const CLOSED_FINDING: LineSpec = { po: uuid(201), line: uuid(31), ratio: [1, 2], ordered: 200, line_cancelled: 200, allocations: [allocationAt(41, 11, 100, 100, 1)] };
// RB1 with a receipt (the finding B1-R1-F3): ratio 0.4 kg per unit, close 0.09 of 0.20 after a receipt of 0.11. e = 0.025, 0.075, 0.10.
// P = 0.09. a1 closes, a2 is partly filled (f = 0.065, share 0.06, half_up2(0.06 * 0.4) = 0.02 kg), a3 stays after the stop; T = 0.01 goes to a1.
const CLOSED_RECEIPT: LineSpec = {
    po: uuid(202), line: uuid(32), ratio: [2, 5], ordered: "0.20", line_cancelled: "0.09", received: "0.11",
    allocations: [allocationAt(42, 12, "0.01", "0.01", 1), allocationAt(43, 13, "0.03", "0.03", 2), allocationAt(44, 14, "0.04", "0.02", 3)],
};
// G11: 0.02 unit at 3/2 kg per unit, three allocations of 0.01 kg, close 0.02: two of the three get 0.01 (the tie goes to the stable order).
const CLOSED_G11: LineSpec = {
    po: uuid(203), line: uuid(33), ratio: [3, 2], ordered: "0.02", line_cancelled: "0.02",
    allocations: [allocationAt(45, 15, "0.01", "0.01", 1), allocationAt(46, 16, "0.01", "0.01", 2), allocationAt(47, 17, "0.01", "0.01", 3)],
};
// An open line (open 2 ROLL) keeps the conversion of step 3: 1 ROLL cancelled on 300 PCS stores 100 PCS.
const OPEN_CONVERSION: LineSpec = { po: uuid(204), line: uuid(34), ratio: [100, 1], ordered: 3, line_cancelled: 1, allocations: [allocationAt(48, 18, 300, 1, 1)] };
// B1-R1-F1: exact 20000.005 - 1/2400000000200 rounds to 20000.00; ROUND of the numeric quotient gives 20000.005 and then 20000.01 (the allocation).
const JUST_BELOW_HALF_CENT: LineSpec = {
    po: uuid(205), line: uuid(35), ratio: ["12000003001", "12000000001"], ordered: 30000, line_cancelled: 20000, allocations: [allocationAt(49, 19, "20000.01", "20000.00", 1)],
};
// B3-R1-F2: exact 249999999.995 - 1/(200 * 99999999997) rounds to 249999999.99; the numeric quotient is rounded to 249999999.995 first.
const JUST_BELOW_HALF_CENT_LARGE: LineSpec = {
    po: uuid(206), line: uuid(36), ratio: ["99999999999", "99999999997"], ordered: 300000000, line_cancelled: "249999999.99",
    allocations: [allocationAt(50, 20, "250000000.00", "249999999.99", 1)],
};
// A closed line whose old stored value is above the allocation after the conversion (4 ROLL on 300 PCS): the replay takes it, the refusal of 3.2 does not.
const CLOSED_OVER_CONVERTED: LineSpec = { po: uuid(207), line: uuid(37), ratio: [100, 1], ordered: 4, line_cancelled: 4, allocations: [allocationAt(51, 21, 300, 4, 1)] };
// M-R2-F2: different fractional parts, an equal created_at on the largest ones, an insert order against the id order. Ratio 10 kg per unit, 0.02 unit
// ordered, 0.01 received, close 0.01 (P = 0.01). e = 0.001, 0.004, 0.004, 0.011 unit. The first three close, the fourth is partly filled (f = 0.001,
// share 0.00). T = 0.01 goes to the largest fractional part (0.004) with the smaller id: uuid(61), not uuid(62) and not the first allocation (0.001).
const CLOSED_FRACTIONS: LineSpec = {
    po: uuid(208), line: uuid(38), ratio: [10, 1], ordered: "0.02", line_cancelled: "0.01", received: "0.01",
    allocations: [
        { id: uuid(62), work_order_id: 23, allocated: "0.04", cancelled: "0.04", created_at: "2026-01-01T00:00:02Z" },
        { id: uuid(63), work_order_id: 24, allocated: "0.11", cancelled: "0.05", created_at: "2026-01-01T00:00:03Z" },
        { id: uuid(61), work_order_id: 22, allocated: "0.04", cancelled: "0.04", created_at: "2026-01-01T00:00:02Z" },
        { id: uuid(60), work_order_id: 25, allocated: "0.01", cancelled: "0.01", created_at: "2026-01-01T00:00:01Z" },
    ],
};
// M-R2-F3: the coverage reader on the receipt side. Each line is 10 ROLL at 100 PCS per ROLL with 4 ROLL cancelled and one allocation of 300 PCS (3 ROLL)
// that the old writer stored as 1. Open > 0 keeps the conversion (1 ROLL = 100 PCS, line total 1); open 0 takes the replay (all 300 PCS, line total 3).
const receiptLine = (tail: number, workOrder: number, extra: Pick<LineSpec, "receipts" | "corrections">): LineSpec => ({
    po: uuid(300 + tail), line: uuid(70 + tail), ratio: [100, 1], ordered: 10, line_cancelled: 4, ...extra, allocations: [allocationAt(80 + tail, workOrder, 300, 1, 1)],
});
// A physical receipt of a COUNT incoming earns no coverage before the QC count: open = 10 − 4 = 6, conversion.
const COUNT_BEFORE_COUNT = receiptLine(1, 31, { receipts: [{ key: "phys", qty: 6, count: true }] });
// After the count (a COUNT correction of 6) the receipt is covered: open = 10 − 4 − 6 = 0, replay.
const COUNT_AFTER_COUNT = receiptLine(2, 32, { receipts: [{ key: "phys", qty: 6, count: true }], corrections: [{ receipt: "phys", delta: 6 }] });
// A receipt of 6 and its reversal of 6 net to 0: open = 6, conversion.
const RECEIPT_REVERSED = receiptLine(3, 33, { receipts: [{ key: "rcv", qty: 6 }, { key: "rev", qty: 6, type: "REVERSAL", reversal_of: "rcv" }] });
// A legacy receipt of 2 that settled 4 as missing: open = 10 − 4 − 2 − 4 = 0, replay.
const LEGACY_MISSING = receiptLine(4, 34, { receipts: [{ key: "legacy", qty: 2, missing: 4 }] });
const R1_LINES = [
    CLOSED_FINDING, CLOSED_RECEIPT, CLOSED_G11, OPEN_CONVERSION, JUST_BELOW_HALF_CENT, JUST_BELOW_HALF_CENT_LARGE, CLOSED_OVER_CONVERTED,
    CLOSED_FRACTIONS, COUNT_BEFORE_COUNT, COUNT_AFTER_COUNT, RECEIPT_REVERSED, LEGACY_MISSING,
];

describe("a closed line replays the close rule and every rounding runs in whole cents (D9 CODE review r1)", () => {
    let replay: ReplayDatabase;
    let allocations: Record<string, AllocationRow>;
    let audit: Record<string, { old_qty: string; new_qty: string; old_line: string; new_line: string; recent_utc: boolean }>;

    beforeAll(async () => {
        replay = await createReplayDatabase("pocur1", CUTOFF);
        await writeLines(replay.client, R1_LINES);
        replay.notices.length = 0;
        // A session outside UTC: a repaired_at that relies on CURRENT_TIMESTAMP would shift by seven hours (B3-R1-F3).
        await replay.client.query("SET TIME ZONE 'Asia/Jakarta'");
        await replay.client.query(migrationSql());
        allocations = await readAllocations(replay.client);
        const { rows } = await replay.client.query<{ allocation_id: string; old_qty: string; new_qty: string; old_line: string; new_line: string; recent_utc: boolean }>(
            `SELECT "allocation_id", "old_cancelled_qty"::text AS old_qty, "new_cancelled_qty"::text AS new_qty,
                    "old_cancelled_line_qty"::text AS old_line, "new_cancelled_line_qty"::text AS new_line,
                    abs(extract(epoch FROM ("repaired_at" - (NOW() AT TIME ZONE 'UTC')))) < 600 AS recent_utc
             FROM "po_allocation_cancel_repairs"`,
        );
        audit = Object.fromEntries(rows.map((row) => [row.allocation_id, { old_qty: row.old_qty, new_qty: row.new_qty, old_line: row.old_line, new_line: row.new_line, recent_utc: row.recent_utc }]));
    }, SLOW);

    afterAll(async () => {
        await replay?.drop();
    }, SLOW);

    test("Q-D9-2: the finding case (200 ROLL at 0.5 kg, allocation 100 kg, old split 100 + 100) ends with 100 kg cancelled, so the reservation is 0", () => {
        expect(allocations[uuid(41)]).toMatchObject({ cancelled_qty: "100.00", cancelled_line_qty: "200.00" });
        // M-R2-F1: only the line-unit total changes here (100 → 200 ROLL), and the row still has its audit row.
        expect(audit[uuid(41)]).toMatchObject({ old_qty: "100.00", new_qty: "100.00", old_line: "100.00", new_line: "200.00" });
    });

    test("Q-D9-2: a closed line with a receipt ends with the RB1 partly filled allocation (0.06 unit, 0.02 kg) and the cent T on the closed allocation", () => {
        expect(allocations[uuid(42)]).toMatchObject({ cancelled_qty: "0.01", cancelled_line_qty: "0.03" });
        expect(allocations[uuid(43)]).toMatchObject({ cancelled_qty: "0.02", cancelled_line_qty: "0.06" });
        expect(audit[uuid(42)]).toMatchObject({ old_qty: "0.01", new_qty: "0.01", old_line: "0.01", new_line: "0.03" });
        expect(audit[uuid(43)]).toMatchObject({ old_qty: "0.03", new_qty: "0.02", old_line: "0.03", new_line: "0.06" });
    });

    test("Q-D9-2: an allocation after the stop of the walk ends with 0 in both columns and an audit row", () => {
        expect(allocations[uuid(44)]).toMatchObject({ cancelled_qty: "0.00", cancelled_line_qty: "0.00" });
        expect(audit[uuid(44)]).toMatchObject({ old_qty: "0.02", new_qty: "0.00", old_line: "0.02", new_line: "0.00" });
    });

    test("Q-D9-2: G11 closes all three allocations at 0.01 kg and the tie of the largest remainder goes to the stable order (0.01, 0.01, 0.00)", () => {
        expect(allocations[uuid(45)]).toMatchObject({ cancelled_qty: "0.01", cancelled_line_qty: "0.01" });
        expect(allocations[uuid(46)]).toMatchObject({ cancelled_qty: "0.01", cancelled_line_qty: "0.01" });
        expect(allocations[uuid(47)]).toMatchObject({ cancelled_qty: "0.01", cancelled_line_qty: "0.00" });
        // An allocation that keeps both values has no audit row; the one that loses its 0.01 total has one.
        expect(audit[uuid(45)]).toBeUndefined();
        expect(audit[uuid(46)]).toBeUndefined();
        expect(audit[uuid(47)]).toMatchObject({ old_qty: "0.01", new_qty: "0.01", old_line: "0.01", new_line: "0.00" });
    });

    test("M-R2-F2: the cent T goes to the largest fractional part (0.004), then to the smaller id when created_at is equal, whatever the insert order", () => {
        // e = 0.001 (uuid 60), 0.004 (61), 0.004 (62), 0.011 (63, partly filled with f 0.001 and share 0.00). P = 0.01, so T = 0.01.
        expect(allocations[uuid(61)]).toMatchObject({ cancelled_qty: "0.04", cancelled_line_qty: "0.01" });
        expect(allocations[uuid(62)]).toMatchObject({ cancelled_qty: "0.04", cancelled_line_qty: "0.00" });
        expect(allocations[uuid(60)]).toMatchObject({ cancelled_qty: "0.01", cancelled_line_qty: "0.00" });
        expect(allocations[uuid(63)]).toMatchObject({ cancelled_qty: "0.00", cancelled_line_qty: "0.00" });
        expect(audit[uuid(63)]).toMatchObject({ old_qty: "0.05", new_qty: "0.00", old_line: "0.05", new_line: "0.00" });
    });

    test("M-R2-F3: a physical COUNT receipt earns no coverage before the count (open 6, conversion) and does after the COUNT correction (open 0, replay)", () => {
        expect(allocations[uuid(81)]).toMatchObject({ cancelled_qty: "100.00", cancelled_line_qty: "1.00" });
        expect(allocations[uuid(82)]).toMatchObject({ cancelled_qty: "300.00", cancelled_line_qty: "3.00" });
    });

    test("M-R2-F3: a receipt with its reversal nets to 0 (open 6, conversion); a legacy receipt of 2 with missing_qty 4 leaves open 0 (replay)", () => {
        expect(allocations[uuid(83)]).toMatchObject({ cancelled_qty: "100.00", cancelled_line_qty: "1.00" });
        expect(allocations[uuid(84)]).toMatchObject({ cancelled_qty: "300.00", cancelled_line_qty: "3.00" });
    });

    test("Q-D9-2: a closed line is not in the refusal of step 3.2 and takes the replay (4 ROLL stored on 300 PCS ends closed at 300 PCS, 3 ROLL)", () => {
        expect(allocations[uuid(51)]).toMatchObject({ cancelled_qty: "300.00", cancelled_line_qty: "3.00" });
        expect(audit[uuid(51)]).toMatchObject({ old_qty: "4.00", new_qty: "300.00", old_line: "4.00", new_line: "3.00" });
    });

    test("Q-D9-2: an open line with a line cancel keeps the conversion of step 3 (1 ROLL stores 100 PCS)", () => {
        expect(allocations[uuid(48)]).toMatchObject({ cancelled_qty: "100.00", cancelled_line_qty: "1.00" });
        // The conversion keeps the line-unit total: old and new are the same value.
        expect(audit[uuid(48)]).toMatchObject({ old_qty: "1.00", new_qty: "100.00", old_line: "1.00", new_line: "1.00" });
    });

    test("B1-R1-F1: an exact value just below the half cent rounds down (20000.00, not the 20000.01 that closes the allocation)", () => {
        expect(allocations[uuid(49)]).toMatchObject({ cancelled_qty: "20000.00", cancelled_line_qty: "20000.00" });
        expect(audit[uuid(49)]).toBeUndefined();
    });

    test("B3-R1-F2: the same at a large quantity (249999999.99, not the 250000000.00 that closes the allocation)", () => {
        expect(allocations[uuid(50)]).toMatchObject({ cancelled_qty: "249999999.99", cancelled_line_qty: "249999999.99" });
        expect(audit[uuid(50)]).toBeUndefined();
    });

    test("every updated row has one audit row (M-R2-F1), and repaired_at is UTC in a session at Asia/Jakarta (B3-R1-F3)", () => {
        const updated = [41, 42, 43, 44, 47, 51, 60, 61, 62, 63, 82, 84, 48, 81, 83];
        expect(Object.keys(audit).sort()).toEqual(updated.map(uuid).sort());
        expect(Object.values(audit).every((row) => row.recent_utc)).toBe(true);
    });

    test("the notices count the updated allocations: 5 eligible rows and 3 changed by the conversion; 7 closed lines and 12 changed by the replay (15 audit rows)", () => {
        expect(replay.notices.filter((message) => message.includes("po_allocation_cancel_unit"))).toEqual([
            "po_allocation_cancel_unit: 5 eligible rows, 3 changed rows",
            "po_allocation_cancel_unit: 7 closed lines, 12 changed rows",
        ]);
    });
});

describe("a failed file changes nothing (AC25, BR12)", () => {
    let replay: ReplayDatabase;
    let database = "";

    beforeAll(async () => {
        replay = await createReplayDatabase("pocufail", CUTOFF);
        database = await currentDatabase(replay.client);
    }, SLOW);

    afterAll(async () => {
        await replay?.drop();
    }, SLOW);

    // A test that fails halfway leaves its old rows behind; the next test starts without them.
    afterEach(async () => {
        await replay.client.query("ROLLBACK").catch(() => undefined);
        await clearOldRows(replay.client);
    });

    /** The harness runs the SQL as one simple query. After the error the transaction of the file is aborted; the connection rolls back, as a closed one does. */
    async function runAndExpectFailure(sql: string): Promise<Error> {
        let failure: Error | undefined;
        try {
            await replay.client.query(sql);
        } catch (error) {
            failure = error as Error;
        }
        await replay.client.query("ROLLBACK");
        if (!failure) throw new Error("the migration SQL ran without an error");
        return failure;
    }

    test("(5) AC25: a stored 4 on 300 PCS (ratio 100) raises with the allocation id; a second connection sees no column, no table, and the old value", async () => {
        await writeOldRows(replay.client, AC25_ABOVE_ALLOCATED);
        const before = await stateOf(database);

        const failure = await runAndExpectFailure(migrationSql());
        const after = await stateOf(database);

        expect(failure.message).toContain(L6.allocation);
        expect((failure as Error & { code?: string }).code).toBe("23514");
        expect(before).toEqual({ column: false, table: false, cancelled: { [L6.allocation]: "4.00" } });
        expect(after).toEqual(before);
    }, SLOW);

    test("(5) AC25: a stored 0.01 on 0.01 kg (ratio 1001/1000, exact 0.01001, rounded 0.01) raises too, and nothing changes", async () => {
        await writeOldRows(replay.client, AC25_ROUNDED_EQUAL);
        const before = await stateOf(database);

        const failure = await runAndExpectFailure(migrationSql());
        const after = await stateOf(database);

        expect(failure.message).toContain(L7.allocation);
        expect(before).toEqual({ column: false, table: false, cancelled: { [L7.allocation]: "0.01" } });
        expect(after).toEqual(before);
    }, SLOW);

    test("(6) a failure after the repair UPDATE and the audit insert, before COMMIT;, leaves no column, no table, and the old values", async () => {
        await writeOldRows(replay.client, AC24_ROWS);
        const before = await stateOf(database);
        const injected = withInjectedFailure(migrationSql());

        const failure = await runAndExpectFailure(injected);
        const after = await stateOf(database);

        expect(failure.message).toContain("injected failure after the repair");
        expect(before.cancelled[L1.allocation]).toBe("1.00");
        expect(after).toEqual(before);
        expect(after.column).toBe(false);
        expect(after.table).toBe(false);
    }, SLOW);
});

describe("the deploy path with prisma migrate deploy (7)", () => {
    let database = "";
    let workDir = "";
    let configPath = "";
    let migrationFolder = "";

    beforeAll(async () => {
        const base = new URL(env.DATABASE_URL).pathname.slice(1);
        database = `${base}_deploy_${randomUUID().slice(0, 8)}`;
        const admin = new Client({ connectionString: env.DATABASE_URL });
        await admin.connect();
        await admin.query(`CREATE DATABASE "${database}"`);
        await admin.end();

        // A temporary migrations folder: every predecessor of the checkout, never the real folder of the repository.
        workDir = mkdtempSync(`${tmpdir()}/po-cancel-unit-deploy-`);
        const migrations = `${workDir}/migrations`;
        mkdirSync(migrations);
        for (const name of PREDECESSORS) cpSync(`${MIGRATIONS_DIR}${name}`, `${migrations}/${name}`, { recursive: true });
        cpSync(`${MIGRATIONS_DIR}migration_lock.toml`, `${migrations}/migration_lock.toml`);
        migrationFolder = `${migrations}/${D9}`;
        configPath = `${workDir}/prisma.config.mjs`;
        writeFileSync(
            configPath,
            `export default { schema: ${JSON.stringify(SCHEMA_PATH)}, migrations: { path: ${JSON.stringify(migrations)} }, datasource: { url: process.env["DATABASE_URL"] } };\n`,
        );
    }, SLOW);

    afterAll(async () => {
        if (workDir) rmSync(workDir, { recursive: true, force: true });
        if (database) await dropDatabase(database);
    }, SLOW);

    async function prisma(...args: string[]): Promise<{ code: number; output: string }> {
        const url = new URL(env.DATABASE_URL);
        url.pathname = `/${database}`;
        const child = Bun.spawn(["bunx", "prisma", ...args, "--config", configPath], {
            cwd: API_DIR,
            env: { ...process.env, DATABASE_URL: url.toString() },
            stdout: "pipe",
            stderr: "pipe",
        });
        const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
        return { code, output: `${stdout}\n${stderr}` };
    }

    test("a failing file leaves one failed row and no change; resolve --rolled-back then the real file succeeds", async () => {
        // The predecessors first, then the old rows, then the failing copy of the D9 folder.
        const predecessors = await prisma("migrate", "deploy");
        expect(predecessors.code).toBe(0);
        const setup = await connectTo(database);
        await writeOldRows(setup, AC24_ROWS);
        await setup.end();
        const before = await stateOf(database);

        mkdirSync(migrationFolder);
        writeFileSync(`${migrationFolder}/migration.sql`, withInjectedFailure(migrationSql()));
        const failed = await prisma("migrate", "deploy");
        const after = await stateOf(database);
        const second = await connectTo(database);
        const { rows } = await second.query<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>(
            `SELECT "migration_name", "finished_at", "rolled_back_at" FROM "_prisma_migrations" WHERE "migration_name" = $1`,
            [D9],
        );
        await second.end();

        expect(failed.code).not.toBe(0);
        expect(after).toEqual(before);
        expect(after.column).toBe(false);
        expect(after.table).toBe(false);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.finished_at).toBeNull();
        expect(rows[0]!.rolled_back_at).toBeNull();

        const resolved = await prisma("migrate", "resolve", "--rolled-back", D9);
        expect(resolved.code).toBe(0);

        writeFileSync(`${migrationFolder}/migration.sql`, migrationSql());
        const deployed = await prisma("migrate", "deploy");
        const third = await connectTo(database);
        const rowsAfter = await readAllocations(third);
        const audit = await third.query(`SELECT 1 FROM "po_allocation_cancel_repairs"`);
        await third.end();

        expect(deployed.code).toBe(0);
        expect(rowsAfter[L1.allocation]).toMatchObject({ cancelled_qty: "100.00", cancelled_line_qty: "1.00" });
        expect(audit.rowCount).toBe(1);
        expect(existsSync(`${migrationFolder}/migration.sql`)).toBe(true);
    }, SLOW);
});
