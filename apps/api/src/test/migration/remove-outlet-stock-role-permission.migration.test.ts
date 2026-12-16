import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// item-s10-outlet BR12/AC16: a role that still holds outlet:stock:read fails its next save (role.service.ts assertKeysValid).
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261216180000_remove_outlet_stock_role_permission/migration.sql", import.meta.url);
const schemaName = `test_remove_outlet_stock_perm_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

const rows = async () => (await client.query<{ id: string; permissions: string[] }>(`SELECT id, permissions FROM roles ORDER BY id`)).rows;

beforeAll(async () => {
    await client.connect();
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query(`SET search_path TO "${schemaName}"`);
    await client.query(`
        CREATE TABLE "roles" ("id" TEXT PRIMARY KEY, "permissions" TEXT[] NOT NULL);
        INSERT INTO "roles" ("id", "permissions") VALUES
            ('role-r', ARRAY['outlet:stock:read', 'supplier:read', 'outlet:item-stock:read']),
            ('only-key', ARRAY['outlet:stock:read']),
            ('role-s', ARRAY['supplier:read', 'outlet:item-stock:read']),
            ('similar', ARRAY['outlet:stock:read-all', 'outlet:stock', 'outlet:read']),
            ('empty', ARRAY[]::TEXT[]);
    `);
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await client.end();
});

describe("Migration: remove the outlet:stock:read key from roles (AC16)", () => {
    test("drops only the exact key, keeps the order of the others, and leaves other roles alone", async () => {
        const migration = Bun.file(MIGRATION_PATH);
        expect(await migration.exists()).toBe(true);
        await client.query(await migration.text());

        // rows() orders by id; the ids are lowercase and already in that order.
        expect(await rows()).toEqual([
            { id: "empty", permissions: [] },
            { id: "only-key", permissions: [] },
            { id: "role-r", permissions: ["supplier:read", "outlet:item-stock:read"] },
            { id: "role-s", permissions: ["supplier:read", "outlet:item-stock:read"] },
            { id: "similar", permissions: ["outlet:stock:read-all", "outlet:stock", "outlet:read"] },
        ]);
    });

    test("a second run changes nothing", async () => {
        const before = await rows();
        await client.query(await Bun.file(MIGRATION_PATH).text());
        expect(await rows()).toEqual(before);
    });
});
