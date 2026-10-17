import { afterAll, describe, expect, test } from "bun:test";
import { Pool, type PoolClient } from "pg";
import { assertCurrentTestEnvironment } from "../test-environment.js";

// bun test src/test/migration/rbac-org-structure.migration.test.ts
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Explicit disposable DATABASE_URL required");
const url = new URL(databaseUrl);
const allowed = ["/flamboyan_test", "/flamboyan_rbac_test"];
if (!["localhost", "127.0.0.1"].includes(url.hostname) || !allowed.includes(url.pathname)) {
    throw new Error("Refusing migration test: require a local flamboyan_test or flamboyan_rbac_test database");
}
await assertCurrentTestEnvironment(true);
if (!process.argv.some((arg) => arg.includes("src/test/migration/"))) {
    throw new Error("Explicit src/test/migration/ path required to bypass preload resets");
}

const MIGRATION = new URL(
    "../../../prisma/migrations/20261016120000_rbac_org_structure/migration.sql",
    import.meta.url,
);
const pool = new Pool({ connectionString: databaseUrl.replace(/\?.*$/, "") });
afterAll(() => pool.end());

const OLD_SHAPE = `
CREATE TABLE "divisions" ("id" TEXT PRIMARY KEY, "name" VARCHAR(100) NOT NULL, "slug" VARCHAR(100) NOT NULL UNIQUE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMP(3) NOT NULL, "deleted_at" TIMESTAMP(3));
CREATE TABLE "positions" ("id" TEXT NOT NULL, "division_id" TEXT NOT NULL, "name" VARCHAR(100) NOT NULL, "slug" VARCHAR(100) NOT NULL,
  "permissions" TEXT[], "is_system" BOOLEAN NOT NULL DEFAULT false, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL, "deleted_at" TIMESTAMP(3), CONSTRAINT "positions_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "positions_slug_key" ON "positions"("slug");
CREATE INDEX "positions_division_id_idx" ON "positions"("division_id");
CREATE INDEX "positions_deleted_at_idx" ON "positions"("deleted_at");
CREATE TABLE "accounts" ("id" TEXT PRIMARY KEY, "email" VARCHAR(100) NOT NULL, "position_id" TEXT NOT NULL);
CREATE INDEX "accounts_position_id_idx" ON "accounts"("position_id");
ALTER TABLE "positions" ADD CONSTRAINT "positions_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
INSERT INTO "divisions" VALUES ('d-sys','System','system',now(),now(),NULL), ('d-ppic','PPIC','kepala-unit',now(),now(),NULL);
INSERT INTO "positions" VALUES
  ('p-dev','d-sys','Developer','developer','{system:position:manage,inventory:fg:read}',true,now(),now(),NULL),
  ('p-head','d-ppic','Kepala Unit PPIC','ppic','{system:position:manage,inventory:fg:read}',false,now(),now(),NULL),
  ('p-ic','d-ppic','Staff IC','staff-ic','{inventory:fg:read}',false,now(),now(),NULL),
  ('p-old','d-sys','Staff Purchasing','staff-purchasing','{}',false,now(),now(),now());
INSERT INTO "accounts" VALUES ('a-dev','dev@x','p-dev'), ('a-head','head@x','p-head'), ('a-ic','ic@x','p-ic');
`;

async function inSchema<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    const schema = `rbac_mig_${Date.now()}`;
    try {
        await client.query("BEGIN");
        await client.query(`CREATE SCHEMA "${schema}"`);
        await client.query(`SET LOCAL search_path TO "${schema}"`);
        await client.query(OLD_SHAPE);
        return await run(client);
    } finally {
        await client.query("ROLLBACK");
        client.release();
    }
}

describe("migration 20261016120000_rbac_org_structure", () => {
    test("keeps every account's effective access and builds the new shape", async () => {
        const sql = await Bun.file(MIGRATION).text();
        await inSchema(async (client) => {
            await client.query(sql);
            const { rows } = await client.query<{ email: string; slug: string; permissions: string[]; is_system: boolean; position: string }>(`
                SELECT a.email, r.slug, r.permissions, p.is_system, p.name AS position
                FROM accounts a JOIN roles r ON r.id = a.role_id JOIN positions p ON p.id = r.position_id
                ORDER BY a.email`);
            expect(rows).toEqual([
                { email: "dev@x", slug: "developer", permissions: [], is_system: true, position: "Developer" },
                { email: "head@x", slug: "ppic", permissions: ["system:position:manage", "inventory:fg:read", "system:role:manage"], is_system: false, position: "Kepala Unit PPIC" },
                { email: "ic@x", slug: "staff-ic", permissions: ["inventory:fg:read"], is_system: false, position: "Staff IC" },
            ]);
            const ranks = await client.query<{ name: string; rank: number | null }>(`SELECT name, rank FROM positions ORDER BY name`);
            expect(ranks.rows).toEqual([
                { name: "Developer", rank: null },
                { name: "Kepala Unit PPIC", rank: 1 },
                { name: "Staff IC", rank: 2 },
            ]);
            const deleted = await client.query(`SELECT 1 FROM roles WHERE slug = 'staff-purchasing'`);
            expect(deleted.rowCount).toBe(0);
            const parent = await client.query(`SELECT parent_id FROM divisions WHERE slug = 'system'`);
            expect(parent.rows[0]).toEqual({ parent_id: null });
        });
    });

    test("fails when an account points at a soft-deleted position", async () => {
        const sql = await Bun.file(MIGRATION).text();
        await inSchema(async (client) => {
            await client.query(`UPDATE accounts SET position_id = 'p-old' WHERE email = 'ic@x'`);
            await expect(client.query(sql)).rejects.toThrow(/soft-deleted positions: staff-purchasing/);
        });
    });
});
