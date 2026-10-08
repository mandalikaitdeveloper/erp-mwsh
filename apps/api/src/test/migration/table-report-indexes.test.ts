import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { assertCurrentTestEnvironment } from "../test-environment.js";

await assertCurrentTestEnvironment(true);

const migration = new URL("../../../prisma/migrations/20261008000000_table_report_indexes/migration.sql", import.meta.url);
const schema = `test_report_indexes_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
    await client.connect();
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}", public`);
    await client.query(`
        CREATE TABLE divisions (id text PRIMARY KEY, name text NOT NULL, deleted_at timestamp);
        CREATE TABLE positions (id text PRIMARY KEY, division_id text NOT NULL, name text NOT NULL, deleted_at timestamp);
        CREATE TABLE accounts (id text PRIMARY KEY, created_at timestamp NOT NULL);
        CREATE TABLE addresses (id text PRIMARY KEY, user_id text NOT NULL, created_at timestamp NOT NULL);
        CREATE TABLE forecast_groups (id text PRIMARY KEY, name text NOT NULL, updated_at timestamp NOT NULL);
    `);
    await client.query(await Bun.file(migration).text());
});

afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
});

describe("Migration: table report indexes", () => {
    it("covers live RBAC name ordering, personal address ordering and account/group ordering", async () => {
        const indexes = (await client.query<{ indexname: string; indexdef: string }>(
            "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1", [schema],
        )).rows;
        const expected: Array<[string, string]> = [
            ["divisions_name_id_idx", "(name, id) WHERE (deleted_at IS NULL)"],
            ["positions_name_id_idx", "(name, id) WHERE (deleted_at IS NULL)"],
            ["positions_division_id_name_id_idx", "(division_id, name, id) WHERE (deleted_at IS NULL)"],
            ["accounts_created_at_id_idx", "(created_at DESC, id)"],
            ["addresses_user_id_created_at_id_idx", "(user_id, created_at, id)"],
            ["forecast_groups_updated_at_id_idx", "(updated_at DESC, id)"],
        ];
        for (const [name, columns] of expected) {
            const index = indexes.find(row => row.indexname === name);
            expect(index?.indexdef).toContain("USING btree");
            expect(index?.indexdef).toContain(columns);
        }
    });

    it("supports case-insensitive contains search on RBAC and forecast group names", async () => {
        const indexes = (await client.query<{ indexname: string; indexdef: string }>(
            "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1", [schema],
        )).rows;
        for (const table of ["divisions", "positions", "forecast_groups"]) {
            const index = indexes.find(row => row.indexname === `${table}_name_trgm_idx`);
            expect(index?.indexdef).toContain("USING gin (name gin_trgm_ops)");
        }
    });

    it("makes list sort and contains predicates indexable without a separate sort", async () => {
        // Disable sequential scans only to prove index eligibility, independently
        // of cost estimates on these intentionally tiny migration fixtures.
        await client.query("SET enable_seqscan = off");
        // Bitmap heap scans discard Btree ordering and can win on an empty
        // fixture. Inspect the ordered index-scan path explicitly instead.
        await client.query("SET enable_bitmapscan = off");
        const sorted: Array<[string, string]> = [
            ["SELECT * FROM divisions WHERE deleted_at IS NULL ORDER BY name, id LIMIT 25", "divisions_name_id_idx"],
            ["SELECT * FROM positions WHERE deleted_at IS NULL ORDER BY name, id LIMIT 25", "positions_name_id_idx"],
            ["SELECT * FROM positions WHERE division_id = 'division' AND deleted_at IS NULL ORDER BY name, id LIMIT 25", "positions_division_id_name_id_idx"],
            ["SELECT * FROM accounts ORDER BY created_at DESC, id ASC LIMIT 25", "accounts_created_at_id_idx"],
            ["SELECT * FROM addresses WHERE user_id = 'owner' ORDER BY created_at ASC, id ASC", "addresses_user_id_created_at_id_idx"],
            ["SELECT * FROM forecast_groups ORDER BY updated_at DESC, id ASC LIMIT 25", "forecast_groups_updated_at_id_idx"],
        ];
        for (const [sql, index] of sorted) {
            const plan = (await client.query<{ "QUERY PLAN": string }>(`EXPLAIN ${sql}`)).rows
                .map(row => row["QUERY PLAN"]).join("\n");
            expect(plan).toContain(index);
            expect(plan).not.toMatch(/(?:^|\n)\s*(?:->\s*)?Sort\s/);
        }
        // GIN supports bitmap scans, so restore that path for contains search.
        await client.query("RESET enable_bitmapscan");
        for (const table of ["divisions", "positions", "forecast_groups"]) {
            const plan = (await client.query<{ "QUERY PLAN": string }>(
                `EXPLAIN SELECT * FROM ${table} WHERE name ILIKE '%needle%'`,
            )).rows.map(row => row["QUERY PLAN"]).join("\n");
            expect(plan).toContain(`${table}_name_trgm_idx`);
        }
        await client.query("RESET enable_seqscan");
    });
});
