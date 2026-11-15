import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { insertItemParent } from "./item-parents.js";

// Run only this path: bun test --serial src/test/migration/integration-stock-documents.migration.test.ts
// Part 1 reads the catalog of the migrated public schema.
// Part 2 writes fixtures inside one transaction, then rolls back.
const client = new Client({ connectionString: env.DATABASE_URL });

const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const HASH = "b".repeat(64);
const FG_ID = "f0000000-0000-4000-8000-000000000001";
const CLIENT_ID = "e0000000-0000-4000-8000-000000000001";
const DOCUMENT_ID = "d0000000-0000-4000-8000-000000000001";

// Runs one statement under a savepoint and answers its SQLSTATE, or null when it succeeds.
async function sqlState(sql: string): Promise<string | null> {
    await client.query("SAVEPOINT probe");
    try {
        await client.query(sql);
        await client.query("RELEASE SAVEPOINT probe");
        return null;
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT probe");
        return (error as { code?: string }).code ?? "unknown";
    }
}

const documentRow = (id: string, postingGroup: string, part = "NULL, NULL") => `
    INSERT INTO "integration_stock_documents" ("id", "client_id", "document_id", "kind", "outlet_id", "occurred_at",
      "period_month", "ref_type", "ref_id", "part_index", "part_count", "source", "lines", "request_hash", "posting_group_id")
    VALUES ('${id}', '${CLIENT_ID}', '${DOCUMENT_ID}', 'sale', 'outlet-mig', NOW() AT TIME ZONE 'UTC', '2026-11-01', 'order', 'order-1',
      ${part}, '{"brand":"test"}', '[]', '${HASH}', '${postingGroup}')`;

beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});

describe("integration_stock_documents migration: catalog", () => {
    it("adds the kind enum with the wire values", async () => {
        const { rows } = await client.query<{ value: string }>(
            `SELECT unnest(enum_range(NULL::"IntegrationStockDocumentKind"))::text AS value`,
        );
        expect(rows.map((row) => row.value)).toEqual([
            "sale", "refund", "transfer_out", "transfer_in", "transfer_cancel", "receipt", "adjust", "count", "opening", "write_off",
        ]);
    });

    it("keys a document by (client_id, document_id) with a restrict FK to the client", async () => {
        const unique = await client.query<{ definition: string }>(
            `SELECT pg_get_indexdef(i.indexrelid) AS definition FROM pg_index i
             JOIN pg_class t ON t.oid = i.indrelid WHERE t.relname = 'integration_stock_documents' AND i.indisunique`,
        );
        const definitions = unique.rows.map((row) => row.definition).join("\n");
        expect(definitions).toContain("(client_id, document_id)");
        expect(definitions).toContain("(posting_group_id)");
        const fk = await client.query<{ confdeltype: string; target: string }>(
            `SELECT c.confdeltype, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
             WHERE c.conrelid = 'integration_stock_documents'::regclass AND c.contype = 'f'`,
        );
        expect(fk.rows).toEqual([{ confdeltype: "r", target: "integration_clients" }]);
    });

    it("allows a negative fg_stocks balance only for GOOD", async () => {
        const { rows } = await client.query<{ definition: string }>(
            `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = 'fg_stocks_qty_nonnegative_check'`,
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]!.definition).toContain("GOOD");
        const rm = await client.query(`SELECT 1 FROM pg_constraint WHERE conname = 'rm_stocks_qty_nonnegative_check'`);
        expect(rm.rowCount).toBe(1);
    });
});

describe("integration_stock_documents migration: data", () => {
    beforeAll(async () => {
        await client.query("BEGIN");
        await client.query(`INSERT INTO "finish_goods" ("id", "code", "slug", "name", "updated_at")
            VALUES ('${FG_ID}', 'MIG-FG-1', 'mig-fg-1', 'MIG FG', NOW() AT TIME ZONE 'UTC')`);
        await client.query(`INSERT INTO "integration_clients" ("id", "code", "name", "scopes", "created_by", "updated_at")
            VALUES ('${CLIENT_ID}', 'mig_pos', 'MIG POS', ARRAY['integration:stock:write'], 'mig@test.local', NOW() AT TIME ZONE 'UTC')`);
    });
    afterAll(async () => {
        await client.query("ROLLBACK");
    });

    it("accepts a negative GOOD balance and refuses a negative REJECT balance", async () => {
        const balance = (condition: string) => `INSERT INTO "fg_stocks" ("fg_id", "location_id", "stock_condition", "period_month", "qty", "qty_before", "updated_at")
            VALUES ('${FG_ID}', 'outlet-mig', '${condition}', '2026-11-01', -1, 0, NOW() AT TIME ZONE 'UTC')`;
        expect(await sqlState(balance("GOOD"))).toBeNull();
        expect(await sqlState(balance("REJECT"))).toBe(CHECK_VIOLATION);
    });

    // Item master (data.md "Data rules", IM11): item_stocks keeps the same rule as item_stocks_qty_check.
    it("accepts a negative GOOD item balance and refuses a negative REJECT item balance", async () => {
        await insertItemParent(client, FG_ID, { fg: true });
        const balance = (condition: string) => `INSERT INTO "item_stocks" ("item_id", "location_id", "stock_condition", "period_month", "qty", "qty_before", "updated_at")
            VALUES ('${FG_ID}', 'outlet-mig', '${condition}', '2026-11-01', -1, 0, NOW() AT TIME ZONE 'UTC')`;
        expect(await sqlState(balance("GOOD"))).toBeNull();
        expect(await sqlState(balance("REJECT"))).toBe(CHECK_VIOLATION);
        expect(await sqlState(balance("HOLD"))).toBe(CHECK_VIOLATION);
    });

    it("refuses a second document with the same (client_id, document_id)", async () => {
        expect(await sqlState(documentRow("a0000000-0000-4000-8000-000000000001", "c0000000-0000-4000-8000-000000000001"))).toBeNull();
        expect(await sqlState(documentRow("a0000000-0000-4000-8000-000000000002", "c0000000-0000-4000-8000-000000000002")))
            .toBe(UNIQUE_VIOLATION);
    });

    it("refuses a part index above the part count", async () => {
        await client.query(`DELETE FROM "integration_stock_documents" WHERE "client_id" = '${CLIENT_ID}'`);
        expect(await sqlState(documentRow("a0000000-0000-4000-8000-000000000003", "c0000000-0000-4000-8000-000000000003", "2, 1")))
            .toBe(CHECK_VIOLATION);
        expect(await sqlState(documentRow("a0000000-0000-4000-8000-000000000004", "c0000000-0000-4000-8000-000000000004", "1, 2")))
            .toBeNull();
    });
});
