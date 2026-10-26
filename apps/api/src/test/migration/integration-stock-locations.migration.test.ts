import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path: bun test --serial src/test/migration/integration-stock-locations.migration.test.ts
// Part 1 reads the catalog and the migration file. Part 2 writes fixtures inside one transaction, then rolls back.
const client = new Client({ connectionString: env.DATABASE_URL });

const UNIQUE_VIOLATION = "23505";
// ON DELETE RESTRICT answers 23001 (restrict_violation) or 23503 (foreign_key_violation), by PostgreSQL version.
const RESTRICT_CODES = ["23001", "23503"];
const CLIENT_ID = "e1000000-0000-4000-8000-000000000001";
const OUTLET_ID = "e2000000-0000-4000-8000-000000000001";
const MIGRATIONS = join(import.meta.dir, "../../../prisma/migrations");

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

const assignment = (id: string, removed: boolean) => `
    INSERT INTO "integration_stock_locations" ("id", "client_id", "outlet_id", "created_by", "removed_by", "removed_at")
    VALUES ('${id}', '${CLIENT_ID}', '${OUTLET_ID}', 'mig@test.local', ${removed ? "'mig@test.local', NOW() AT TIME ZONE 'UTC'" : "NULL, NULL"})`;

beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});

describe("integration_stock_locations migration: catalog", () => {
    it("keeps one active row per outlet with a partial unique index", async () => {
        const { rows } = await client.query<{ definition: string }>(
            `SELECT pg_get_indexdef(i.indexrelid) AS definition FROM pg_index i
             JOIN pg_class t ON t.oid = i.indrelid WHERE t.relname = 'integration_stock_locations' AND i.indisunique AND NOT i.indisprimary`,
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]!.definition).toContain("(outlet_id)");
        expect(rows[0]!.definition).toContain("WHERE (removed_at IS NULL)");
    });

    it("restricts the delete of the client and of the outlet", async () => {
        const { rows } = await client.query<{ confdeltype: string; target: string }>(
            `SELECT c.confdeltype, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
             WHERE c.conrelid = 'integration_stock_locations'::regclass AND c.contype = 'f' ORDER BY t.relname`,
        );
        expect(rows).toEqual([{ confdeltype: "r", target: "integration_clients" }, { confdeltype: "r", target: "outlets" }]);
    });

    it("assigns no outlet: the migration has no INSERT and the table is empty (AC16)", async () => {
        const folder = readdirSync(MIGRATIONS).find((name) => name.endsWith("_integration_stock_locations"));
        expect(folder).toBeDefined();
        const sql = readFileSync(join(MIGRATIONS, folder!, "migration.sql"), "utf8");
        expect(sql).not.toMatch(/\bINSERT\b/i);
        const { rows } = await client.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM "integration_stock_locations"`);
        expect(rows[0]!.count).toBe(0);
    });
});

describe("integration_stock_locations migration: data", () => {
    beforeAll(async () => {
        await client.query("BEGIN");
        await client.query(`INSERT INTO "integration_clients" ("id", "code", "name", "scopes", "created_by", "updated_at")
            VALUES ('${CLIENT_ID}', 'mig_loc', 'MIG LOC', ARRAY['integration:stock:write'], 'mig@test.local', NOW() AT TIME ZONE 'UTC')`);
        await client.query(`INSERT INTO "outlets" ("id", "slug", "code", "name", "updated_at")
            VALUES ('${OUTLET_ID}', 'mig-loc-outlet', 'MIG-LOC', 'MIG LOC', NOW() AT TIME ZONE 'UTC')`);
    });
    afterAll(async () => {
        await client.query("ROLLBACK");
    });

    it("refuses a second active row for one outlet and accepts an ended row next to an active one", async () => {
        expect(await sqlState(assignment("e3000000-0000-4000-8000-000000000001", true))).toBeNull();
        expect(await sqlState(assignment("e3000000-0000-4000-8000-000000000002", false))).toBeNull();
        expect(await sqlState(assignment("e3000000-0000-4000-8000-000000000003", false))).toBe(UNIQUE_VIOLATION);
    });

    it("refuses the delete of a client or an outlet that has an assignment row", async () => {
        const clientDelete = await sqlState(`DELETE FROM "integration_clients" WHERE "id" = '${CLIENT_ID}'`);
        const outletDelete = await sqlState(`DELETE FROM "outlets" WHERE "id" = '${OUTLET_ID}'`);

        expect(RESTRICT_CODES).toContain(clientDelete ?? "no error");
        expect(RESTRICT_CODES).toContain(outletDelete ?? "no error");
    });
});
