import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { RESTRICT_SQLSTATES } from "../fixtures/restrict-sqlstates.js";

// Run only this path: bun test --serial src/test/migration/sso-catalog.migration.test.ts
// Part 1 reads the catalog. Part 2 runs the migration SQL on the real tables inside one transaction, then rolls back (L021).
const client = new Client({ connectionString: env.DATABASE_URL });

const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const MIGRATIONS = join(import.meta.dir, "../../../prisma/migrations");
const DRP_ACCESS = "sso:drp:access";

const folderSql = (suffix: string): string => {
    const folder = readdirSync(MIGRATIONS).find((name) => name.endsWith(suffix));
    expect(folder).toBeDefined();
    return readFileSync(join(MIGRATIONS, folder!, "migration.sql"), "utf8");
};

async function sqlState(sql: string): Promise<{ state: string | null; message: string }> {
    await client.query("SAVEPOINT probe");
    try {
        await client.query(sql);
        await client.query("RELEASE SAVEPOINT probe");
        return { state: null, message: "" };
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT probe");
        const { code, message } = error as { code?: string; message: string };
        return { state: code ?? "unknown", message };
    }
}

const insertClient = (id: string, code: string, accessKey: string | null) => `
    INSERT INTO "integration_clients" ("id", "code", "name", "scopes", "created_by", "updated_at", "sso_access_permission")
    VALUES ('${id}', '${code}', '${code}', ARRAY['integration:catalog:read'], 'mig@test.local', NOW() AT TIME ZONE 'UTC', ${accessKey ? `'${accessKey}'` : "NULL"})`;

const insertPermission = (clientId: string, key: string, level: string) => `
    INSERT INTO "integration_sso_permissions" ("id", "client_id", "key", "description", "group_label", "level", "updated_at")
    VALUES (gen_random_uuid()::text, '${clientId}', '${key}', 'Uji', 'Uji', '${level}', NOW() AT TIME ZONE 'UTC')`;

const rolesSnapshot = async (): Promise<{ digest: string; drp_keys: string[] }> => {
    const digest = await client.query<{ digest: string }>(
        `SELECT md5(COALESCE(string_agg(id || ':' || array_to_string(permissions, ','), ';' ORDER BY id), '')) AS digest FROM "roles"`,
    );
    const keys = await client.query<{ key: string }>(
        `SELECT DISTINCT unnest(permissions) AS key FROM "roles" WHERE EXISTS (SELECT 1 FROM unnest(permissions) p WHERE p LIKE 'drp:%') ORDER BY 1`,
    );
    return { digest: digest.rows[0]!.digest, drp_keys: keys.rows.map((row) => row.key).filter((key) => key.startsWith("drp:")) };
};

beforeAll(async () => {
    await client.connect();
});
afterAll(async () => {
    await client.end();
});

describe("sso_permission_catalog migration: catalog", () => {
    it("creates the table with a unique key and a restrict foreign key", async () => {
        const unique = await client.query<{ definition: string }>(
            `SELECT pg_get_indexdef(i.indexrelid) AS definition FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
             WHERE t.relname = 'integration_sso_permissions' AND i.indisunique AND NOT i.indisprimary`,
        );
        expect(unique.rows.map((row) => row.definition).join("\n")).toContain("(key)");
        const fk = await client.query<{ confdeltype: string; target: string }>(
            `SELECT c.confdeltype, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
             WHERE c.conrelid = 'integration_sso_permissions'::regclass AND c.contype = 'f'`,
        );
        expect(fk.rows).toEqual([{ confdeltype: "r", target: "integration_clients" }]);
    });

    it("indexes the client and retired_at", async () => {
        const { rows } = await client.query<{ definition: string }>(
            `SELECT pg_get_indexdef(i.indexrelid) AS definition FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
             WHERE t.relname = 'integration_sso_permissions' AND NOT i.indisunique`,
        );
        expect(rows.map((row) => row.definition).join("\n")).toContain("(client_id, retired_at)");
    });

    it("makes sso_access_permission unique and adds the catalog version columns", async () => {
        const unique = await client.query<{ definition: string }>(
            `SELECT pg_get_indexdef(i.indexrelid) AS definition FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
             WHERE t.relname = 'integration_clients' AND i.indisunique AND NOT i.indisprimary`,
        );
        expect(unique.rows.map((row) => row.definition).join("\n")).toContain("(sso_access_permission)");
        const columns = await client.query<{ column_name: string; column_default: string | null }>(
            `SELECT column_name, column_default FROM information_schema.columns
             WHERE table_name = 'integration_clients' AND column_name IN ('sso_catalog_version', 'sso_catalog_updated_at') ORDER BY column_name`,
        );
        expect(columns.rows).toEqual([
            { column_name: "sso_catalog_updated_at", column_default: null },
            { column_name: "sso_catalog_version", column_default: "0" },
        ]);
    });
});

describe("sso_permission_catalog migration: data", () => {
    beforeAll(async () => {
        await client.query("BEGIN");
    });
    afterAll(async () => {
        await client.query("ROLLBACK");
    });

    it("accepts the levels view, manage, and full and refuses any other level", async () => {
        await client.query(insertClient("c1000000-0000-4000-8000-000000000001", "mig_level", null));
        for (const level of ["view", "manage", "full"]) {
            expect((await sqlState(insertPermission("c1000000-0000-4000-8000-000000000001", `mig_level:k:${level}`, level))).state, level).toBeNull();
        }
        expect((await sqlState(insertPermission("c1000000-0000-4000-8000-000000000001", "mig_level:k:admin", "admin"))).state).toBe(CHECK_VIOLATION);
        expect((await sqlState(insertPermission("c1000000-0000-4000-8000-000000000001", "mig_level:k:view", "view"))).state).toBe(UNIQUE_VIOLATION);
    });

    it("refuses the delete of a client that has a catalog key", async () => {
        const result = await sqlState(`DELETE FROM "integration_clients" WHERE "id" = 'c1000000-0000-4000-8000-000000000001'`);
        expect(RESTRICT_SQLSTATES).toContain(result.state ?? "no error");
    });

    it("refuses a second client with the same access key", async () => {
        await client.query(insertClient("c1000000-0000-4000-8000-000000000002", "mig_one", "sso:mig_one:access"));
        const result = await sqlState(insertClient("c1000000-0000-4000-8000-000000000003", "mig_two", "sso:mig_one:access"));
        expect(result.state).toBe(UNIQUE_VIOLATION);
    });

    it("AC36, AC50: seeds the 8 drp keys with levels and dependencies and changes no roles row", async () => {
        await client.query(`DELETE FROM "integration_sso_permissions" WHERE "key" LIKE 'drp:%'`);
        await client.query(`UPDATE "integration_clients" SET "sso_access_permission" = NULL WHERE "sso_access_permission" = '${DRP_ACCESS}'`);
        await client.query(insertClient("c1000000-0000-4000-8000-000000000010", "mig_drp", DRP_ACCESS));
        await client.query(`INSERT INTO "divisions" ("id", "name", "slug", "updated_at") VALUES ('c2000000-0000-4000-8000-000000000001', 'Mig SSO', 'mig-sso-division', NOW() AT TIME ZONE 'UTC')`);
        await client.query(`INSERT INTO "positions" ("id", "name", "slug", "updated_at") VALUES ('c3000000-0000-4000-8000-000000000001', 'Mig SSO', 'mig-sso-position', NOW() AT TIME ZONE 'UTC')`);
        await client.query(`INSERT INTO "roles" ("id", "slug", "division_id", "position_id", "permissions", "updated_at")
            VALUES ('c4000000-0000-4000-8000-000000000001', 'mig-sso-role', 'c2000000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000001',
                    ARRAY['${DRP_ACCESS}', 'drp:activity-log:clean', 'drp:old'], NOW() AT TIME ZONE 'UTC')`);
        const before = await rolesSnapshot();
        expect(before.drp_keys).toContain("drp:activity-log:clean");

        await client.query(folderSql("_sso_drp_catalog_seed"));

        const { rows } = await client.query<{ key: string; description: string; group_label: string; level: string; depends_on: string[]; retired_at: Date | null }>(
            `SELECT key, description, group_label, level, depends_on, retired_at FROM "integration_sso_permissions"
             WHERE client_id = 'c1000000-0000-4000-8000-000000000010' ORDER BY key`,
        );
        const expected = [
            ["drp:activity-log:clean", "Bersihkan log aktivitas DRP", "full", ["drp:activity-log:read"]],
            ["drp:activity-log:read", "Lihat log aktivitas DRP", "view", []],
            ["drp:fg-grouping:read", "Lihat FG Grouping di DRP", "view", []],
            ["drp:finished-goods:read", "Lihat katalog produk jadi di DRP", "view", []],
            ["drp:integration:manage", "Kelola client & API key integrasi DRP", "full", ["drp:integration:read"]],
            ["drp:integration:read", "Lihat client & API key integrasi DRP", "view", []],
            ["drp:outlet:read", "Lihat outlet di DRP", "view", []],
            ["drp:warehouse:read", "Lihat gudang di DRP", "view", []],
        ] as const;
        expect(rows).toEqual(expected.map(([key, description, level, depends_on]) => ({ key, description, group_label: "DRP", level, depends_on: [...depends_on], retired_at: null })));
        expect(await rolesSnapshot()).toEqual(before);
    });

    it("inserts nothing when no client holds the drp access key", async () => {
        await client.query(`DELETE FROM "integration_sso_permissions" WHERE "key" LIKE 'drp:%'`);
        await client.query(`UPDATE "integration_clients" SET "sso_access_permission" = NULL WHERE "sso_access_permission" = '${DRP_ACCESS}'`);
        await client.query(folderSql("_sso_drp_catalog_seed"));
        const { rows } = await client.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM "integration_sso_permissions" WHERE "key" LIKE 'drp:%'`);
        expect(rows[0]!.count).toBe(0);
    });

    it("A-8: the precondition stops the migration and names both clients when two clients hold sso:drp:access", async () => {
        await client.query(`UPDATE "integration_clients" SET "sso_access_permission" = NULL WHERE "sso_access_permission" = '${DRP_ACCESS}'`);
        // The unique index of the migration would refuse the second row; drop it inside this transaction to rebuild the old state.
        await client.query(`DROP INDEX "integration_clients_sso_access_permission_key"`);
        await client.query(insertClient("c1000000-0000-4000-8000-000000000020", "mig_dup_a", DRP_ACCESS));
        await client.query(insertClient("c1000000-0000-4000-8000-000000000021", "mig_dup_b", DRP_ACCESS));

        const doBlock = /DO \$\$[\s\S]*?END \$\$;/.exec(folderSql("_sso_permission_catalog"))?.[0];
        expect(doBlock).toBeDefined();
        const result = await sqlState(doBlock!);
        expect(result.state).toBe("P0001");
        expect(result.message).toContain("mig_dup_a, mig_dup_b");
    });

    it("A-8: the precondition passes with one client", async () => {
        await client.query(`DELETE FROM "integration_clients" WHERE "code" = 'mig_dup_b'`);
        const doBlock = /DO \$\$[\s\S]*?END \$\$;/.exec(folderSql("_sso_permission_catalog"))?.[0];
        expect((await sqlState(doBlock!)).state).toBeNull();
    });
});
