import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// remove-qc-handover D2: a role that still holds qc:handover:* fails its next save (role.service.ts assertKeysValid).
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261214120000_remove_handover_role_permissions/migration.sql", import.meta.url);
const schemaName = `test_remove_handover_perms_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

const rows = async () => (await client.query<{ id: string; permissions: string[] }>(`SELECT id, permissions FROM roles ORDER BY id`)).rows;

beforeAll(async () => {
    await client.connect();
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query(`SET search_path TO "${schemaName}"`);
    await client.query(`
        CREATE TABLE "roles" ("id" TEXT PRIMARY KEY, "permissions" TEXT[] NOT NULL);
        INSERT INTO "roles" ("id", "permissions") VALUES
            ('mixed', ARRAY['qc:incoming:read', 'qc:handover:read', 'qc:handover:approve-rm', 'qc:issue:read']),
            ('handover-only', ARRAY['qc:handover:read', 'qc:handover:write']),
            ('unrelated', ARRAY['warehouse:read', 'qc:incoming:read']),
            ('empty', ARRAY[]::TEXT[]);
    `);
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await client.end();
});

describe("Migration: remove the qc:handover:* keys from roles", () => {
    test("drops only the handover keys, keeps the order of the others, and leaves other roles alone", async () => {
        const migration = Bun.file(MIGRATION_PATH);
        expect(await migration.exists()).toBe(true);
        await client.query(await migration.text());

        expect(await rows()).toEqual([
            { id: "empty", permissions: [] },
            { id: "handover-only", permissions: [] },
            { id: "mixed", permissions: ["qc:incoming:read", "qc:issue:read"] },
            { id: "unrelated", permissions: ["warehouse:read", "qc:incoming:read"] },
        ]);
    });

    test("a second run changes nothing", async () => {
        const before = await rows();
        await client.query(await Bun.file(MIGRATION_PATH).text());
        expect(await rows()).toEqual(before);
    });
});
