import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// qc/category-scope BR5, AC9, AB3: the data migration adds qc:category:<category>:read to a role that holds
// purchase:po:<category>:read and at least one qc: key. It removes no key. A second run changes nothing.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261222130100_qc_category_scope_keys/migration.sql", import.meta.url);
const schemaName = `test_qc_category_scope_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

type RoleRow = { id: string; permissions: string[] };
const rolesOf = async (): Promise<RoleRow[]> => (await client.query<RoleRow>(`SELECT id, permissions FROM "roles" ORDER BY id`)).rows;
const runMigration = async (path: URL = MIGRATION_PATH): Promise<void> => {
    await client.query(await Bun.file(path).text());
};

let afterFirstRun: RoleRow[] = [];

beforeAll(async () => {
    await client.connect();
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query(`SET search_path TO "${schemaName}", public`);
    await client.query(`
        CREATE TABLE "roles" ("id" VARCHAR(36) PRIMARY KEY, "permissions" TEXT[] NOT NULL);
        INSERT INTO "roles" VALUES
            ('a', ARRAY['purchase:po:import:read', 'qc:issue:read']),
            ('b', ARRAY['purchase:po:import:read']),
            ('c', ARRAY['qc:incoming:read']),
            ('d-all', ARRAY['purchase:po:fragrance:read', 'purchase:po:import:read', 'purchase:po:local:read', 'qc:incoming:read']),
            ('e-has-key', ARRAY['purchase:po:local:read', 'qc:incoming:read', 'qc:category:local:read']),
            ('f-receive-only', ARRAY['purchase:po:local:receive', 'qc:incoming:receive']),
            ('g-empty', ARRAY[]::TEXT[]);
    `);
    await runMigration();
    afterFirstRun = await rolesOf();
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await client.end();
});

describe("Migration: QC category scope keys", () => {
    test("AC9: only role A (Purchase import read and a QC key) gains qc:category:import:read; roles B and C stay as they were", () => {
        const byId = new Map(afterFirstRun.map((role) => [role.id, role.permissions]));

        expect(byId.get("a")).toEqual(["purchase:po:import:read", "qc:issue:read", "qc:category:import:read"]);
        expect(byId.get("b")).toEqual(["purchase:po:import:read"]);
        expect(byId.get("c")).toEqual(["qc:incoming:read"]);
    });

    test("AB3: a Purchasing-only role is not over-granted, and a role without the Purchase read key of a category gets no key for it", () => {
        const byId = new Map(afterFirstRun.map((role) => [role.id, role.permissions]));

        expect(byId.get("b")).not.toContain("qc:category:import:read");
        expect(byId.get("f-receive-only")).toEqual(["purchase:po:local:receive", "qc:incoming:receive"]);
        expect(byId.get("g-empty")).toEqual([]);
    });

    test("BR5: every category is granted per Purchase read key, no key is removed, and a key that exists is not added twice", () => {
        const byId = new Map(afterFirstRun.map((role) => [role.id, role.permissions]));

        expect(byId.get("d-all")).toEqual([
            "purchase:po:fragrance:read", "purchase:po:import:read", "purchase:po:local:read", "qc:incoming:read",
            "qc:category:fragrance:read", "qc:category:import:read", "qc:category:local:read",
        ]);
        expect(byId.get("e-has-key")).toEqual(["purchase:po:local:read", "qc:incoming:read", "qc:category:local:read"]);
    });

    test("AC9: a second run changes nothing", async () => {
        await runMigration();

        expect(await rolesOf()).toEqual(afterFirstRun);
    });
});
