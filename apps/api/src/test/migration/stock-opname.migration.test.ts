import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path: bun test --serial src/test/migration/stock-opname.migration.test.ts
// Checks 20261122160000_stock_opname on the migrated tables. Every test runs in one transaction that rolls back.
const client = new Client({ connectionString: env.DATABASE_URL });

const ids = {
    division: "11111111-0000-4000-8000-000000000001",
    position: "11111111-0000-4000-8000-000000000002",
    role: "11111111-0000-4000-8000-000000000003",
    account: "11111111-0000-4000-8000-000000000004",
    warehouse: "11111111-0000-4000-8000-000000000005",
    otherWarehouse: "11111111-0000-4000-8000-000000000006",
};

let opnameSeq = 0;

async function insertOpname(warehouseId: string, status: string): Promise<string> {
    opnameSeq += 1;
    const id = crypto.randomUUID();
    await client.query(
        `INSERT INTO stock_opnames (id, slug, document_number, warehouse_id, stock_domain, status, scheduled_on, stock_period,
            tolerance_pct, pic_account_id, created_by_id, create_idempotency_key, create_request_hash, updated_at)
         VALUES ($1, $2, $3, $4, 'LEGACY', $5::"StockOpnameStatus", '2026-12-01', '2026-12-01', 0, $6, $6, $7, 'hash', now())`,
        [id, `so-test-${opnameSeq}`, `SO-202612-${String(90000 + opnameSeq)}`, warehouseId, status, ids.account, crypto.randomUUID()],
    );
    return id;
}

async function insertItem(opnameId: string, entityType: string, systemQty: string, countedQty: string | null): Promise<void> {
    await client.query(
        `INSERT INTO stock_opname_items (id, stock_opname_id, entity_type, entity_id, system_qty, counted_qty, updated_at)
         VALUES ($1, $2, $3::"MovementEntityType", $4, $5, $6, now())`,
        [crypto.randomUUID(), opnameId, entityType, crypto.randomUUID(), systemQty, countedQty],
    );
}

async function insertDecision(opnameId: string, type: string, note: string | null): Promise<void> {
    await client.query(
        `INSERT INTO stock_opname_decisions (id, stock_opname_id, type, round, note, decided_by_id)
         VALUES ($1, $2, $3::"StockOpnameDecisionType", 1, $4, $5)`,
        [crypto.randomUUID(), opnameId, type, note, ids.account],
    );
}

// A failed statement aborts the transaction, so each refusal runs inside a savepoint.
async function expectRefused(run: () => Promise<unknown>, constraint: string): Promise<void> {
    await client.query("SAVEPOINT attempt");
    let message = "";
    try {
        await run();
    } catch (error) {
        message = (error as { message: string }).message;
    }
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    expect(message).toContain(constraint);
}

async function expectAccepted(run: () => Promise<unknown>): Promise<void> {
    await client.query("SAVEPOINT attempt");
    await run();
    await client.query("ROLLBACK TO SAVEPOINT attempt");
}

beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});
beforeEach(async () => {
    await client.query("ROLLBACK");
    await client.query("BEGIN");
    await client.query(`INSERT INTO divisions (id, name, slug, updated_at) VALUES ($1, 'Test', 'so-test-division', now())`, [ids.division]);
    await client.query(`INSERT INTO positions (id, name, slug, updated_at) VALUES ($1, 'Test', 'so-test-position', now())`, [ids.position]);
    await client.query(
        `INSERT INTO roles (id, slug, division_id, position_id, permissions, updated_at) VALUES ($1, 'so-test-role', $2, $3, '{}', now())`,
        [ids.role, ids.division, ids.position],
    );
    await client.query(
        `INSERT INTO accounts (id, email, password, role_id, updated_at) VALUES ($1, 'so-test@example.com', 'x', $2, now())`,
        [ids.account, ids.role],
    );
    for (const [id, slug] of [[ids.warehouse, "so-test-wh-a"], [ids.otherWarehouse, "so-test-wh-b"]]) {
        await client.query(`INSERT INTO warehouses (id, slug, name, updated_at) VALUES ($1, $2, $2, now())`, [id, slug]);
    }
});

describe("20261122160000_stock_opname", () => {
    it("defaults the Warehouse tolerance to 0 and refuses a value outside 0 to 100", async () => {
        const { rows } = await client.query<{ opname_tolerance_pct: string }>(
            `SELECT opname_tolerance_pct FROM warehouses WHERE id = $1`,
            [ids.warehouse],
        );
        expect(Number(rows[0]?.opname_tolerance_pct)).toBe(0);
        await expectAccepted(() => client.query(`UPDATE warehouses SET opname_tolerance_pct = 100 WHERE id = $1`, [ids.warehouse]));
        await expectRefused(
            () => client.query(`UPDATE warehouses SET opname_tolerance_pct = 100.01 WHERE id = $1`, [ids.warehouse]),
            "warehouses_opname_tolerance_pct_check",
        );
        await expectRefused(
            () => client.query(`UPDATE warehouses SET opname_tolerance_pct = -0.01 WHERE id = $1`, [ids.warehouse]),
            "warehouses_opname_tolerance_pct_check",
        );
    });

    it("refuses a second active opname of one Warehouse but allows a second PLANNED one", async () => {
        await insertOpname(ids.warehouse, "PLANNED");
        await expectAccepted(() => insertOpname(ids.warehouse, "PLANNED"));
        await insertOpname(ids.warehouse, "COUNTING");
        await expectAccepted(() => insertOpname(ids.warehouse, "PLANNED"));
        for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"]) {
            await expectRefused(() => insertOpname(ids.warehouse, status), "stock_opnames_one_active_per_warehouse");
        }
        await expectAccepted(() => insertOpname(ids.otherWarehouse, "COUNTING"));
        await expectAccepted(() => insertOpname(ids.warehouse, "POSTED"));
        await expectAccepted(() => insertOpname(ids.warehouse, "CANCELLED"));
    });

    it("refuses a move of a second opname into an active status", async () => {
        await insertOpname(ids.warehouse, "COUNTED");
        const planned = await insertOpname(ids.warehouse, "PLANNED");
        await expectRefused(
            () => client.query(`UPDATE stock_opnames SET status = 'COUNTING' WHERE id = $1`, [planned]),
            "stock_opnames_one_active_per_warehouse",
        );
    });

    it("refuses a negative quantity on an item", async () => {
        const opname = await insertOpname(ids.warehouse, "COUNTING");
        await expectRefused(() => insertItem(opname, "RM", "-1", null), "stock_opname_items_system_qty_check");
        await expectRefused(() => insertItem(opname, "RM", "1", "-0.01"), "stock_opname_items_counted_qty_check");
        await expectAccepted(() => insertItem(opname, "RM", "0", null));
        await expectAccepted(() => insertItem(opname, "RM", "0", "0"));
    });

    it("refuses decimals on an FG item and more than two on an RM item", async () => {
        const opname = await insertOpname(ids.warehouse, "COUNTING");
        await expectAccepted(() => insertItem(opname, "FG", "12", "10"));
        await expectRefused(() => insertItem(opname, "FG", "12.5", null), "stock_opname_items_system_qty_check");
        await expectRefused(() => insertItem(opname, "FG", "12", "10.5"), "stock_opname_items_counted_qty_check");
        await expectAccepted(() => insertItem(opname, "RM", "12.55", "12.55"));
        // The NUMERIC(18,2) column rounds a third decimal on insert, so the CHECK never sees it: the shared schema refuses it (AC17).
        await insertItem(opname, "RM", "1", "12.555");
        const { rows } = await client.query<{ counted_qty: string }>(
            `SELECT counted_qty FROM stock_opname_items WHERE stock_opname_id = $1 AND system_qty = 1`,
            [opname],
        );
        expect(rows[0]?.counted_qty).toBe("12.56");
    });

    it("refuses a RETURN decision with a missing or blank note", async () => {
        const opname = await insertOpname(ids.warehouse, "WAITING_APPROVAL");
        await expectRefused(() => insertDecision(opname, "RETURN", null), "stock_opname_decisions_return_note_check");
        await expectRefused(() => insertDecision(opname, "RETURN", ""), "stock_opname_decisions_return_note_check");
        await expectRefused(() => insertDecision(opname, "RETURN", " \t\n"), "stock_opname_decisions_return_note_check");
        await expectAccepted(() => insertDecision(opname, "RETURN", "Hitung ulang rak B"));
        await expectAccepted(() => insertDecision(opname, "APPROVE", null));
    });

    it("refuses to delete a Warehouse or an account that an opname references", async () => {
        await insertOpname(ids.warehouse, "PLANNED");
        await expectRefused(() => client.query(`DELETE FROM warehouses WHERE id = $1`, [ids.warehouse]), "stock_opnames_warehouse_id_fkey");
        await expectRefused(() => client.query(`DELETE FROM accounts WHERE id = $1`, [ids.account]), "stock_opnames_");
    });

    it("adds SO to the document sequence type (S7b adds IRJ and IRR after it)", async () => {
        const { rows } = await client.query<{ value: string }>(`SELECT unnest(enum_range(NULL::"StockDocumentSequenceType"))::text AS value`);
        expect(rows.map((row) => row.value)).toEqual(["RJF", "RJR", "TRF", "SO", "IRJ", "IRR", "IRT", "IRO", "IPM"]);
    });
});
