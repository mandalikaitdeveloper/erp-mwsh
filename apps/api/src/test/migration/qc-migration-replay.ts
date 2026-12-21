import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Helper of the QC back-merge migration tests (plan 2026-12-21-back-merge-qc-final-decision.md, T9).
// A test builds the schema "as it was before migration X" in a disposable database: it applies the real migration files in
// order, up to the one before X, then writes old rows and runs the real X. The test database itself is never changed, and
// a crashed run leaves only a database named like <test database>_replay_*.
//
// QC_MIGRATION_SQL_OVERRIDE (plan N9 mutation check only): a directory with the same migration folders. A folder found there
// replaces the real one, so a mutated copy of one migration can be run without touching apps/api/prisma/.
const MIGRATIONS_DIR = fileURLToPath(new URL("../../../prisma/migrations/", import.meta.url));

export function migrationNames(): string[] {
    return readdirSync(MIGRATIONS_DIR).filter((name) => /^\d{14}_/.test(name)).sort();
}

export function readMigration(name: string): string {
    const override = process.env.QC_MIGRATION_SQL_OVERRIDE;
    if (override && existsSync(`${override}/${name}/migration.sql`)) return readFileSync(`${override}/${name}/migration.sql`, "utf8");
    return readFileSync(`${MIGRATIONS_DIR}${name}/migration.sql`, "utf8");
}

export interface ReplayDatabase {
    client: Client;
    notices: string[];
    drop(): Promise<void>;
}

function adminUrl(): URL {
    const url = new URL(env.DATABASE_URL);
    if (!url.pathname.includes("_test")) throw new Error("the QC migration replay needs a _test database");
    return url;
}

/** Creates an empty database and applies every migration from the first up to and including `lastApplied`. */
export async function createReplayDatabase(label: string, lastApplied: string): Promise<ReplayDatabase> {
    const base = adminUrl();
    const name = `${base.pathname.slice(1)}_replay_${label}_${randomUUID().slice(0, 8)}`;
    const admin = new Client({ connectionString: env.DATABASE_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    await admin.end();

    const target = new URL(base.toString());
    target.pathname = `/${name}`;
    const client = new Client({ connectionString: target.toString() });
    await client.connect();
    const notices: string[] = [];
    client.on("notice", (notice) => {
        if (notice.message !== undefined) notices.push(notice.message);
    });
    try {
        for (const migration of migrationNames()) {
            if (migration > lastApplied) break;
            try {
                await client.query(readMigration(migration));
            } catch (error) {
                throw new Error(`replay of ${migration} failed: ${(error as Error).message}`);
            }
        }
        notices.length = 0;
    } catch (error) {
        await client.end();
        await dropDatabase(name);
        throw error;
    }
    return {
        client,
        notices,
        drop: async () => {
            await client.end();
            await dropDatabase(name);
        },
    };
}

async function dropDatabase(name: string): Promise<void> {
    const admin = new Client({ connectionString: env.DATABASE_URL });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.end();
}

type RequiredColumn = { column_name: string; data_type: string; udt_name: string };
const requiredColumnsByClient = new WeakMap<Client, Map<string, RequiredColumn[]>>();

/** A neutral value for a NOT NULL column that a case does not set. */
function neutralValue(dataType: string, udt: string): string {
    if (dataType === "uuid") return "gen_random_uuid()";
    if (dataType === "character varying" || dataType === "text") return "left(gen_random_uuid()::text, 20)";
    if (dataType === "numeric" || dataType === "integer" || dataType === "bigint") return "0";
    if (dataType === "boolean") return "false";
    if (dataType === "date") return "current_date";
    if (dataType.startsWith("timestamp")) return "now()";
    if (dataType === "USER-DEFINED") return `(enum_range(NULL::"${udt}"))[1]`;
    throw new Error(`no neutral value for ${dataType}`);
}

/**
 * Inserts one row into the replay database. The columns of `over` are bound as parameters; every other NOT NULL column
 * without a default gets a neutral value of its type. Every CHECK rule stays on, so a case sets what a rule needs.
 */
export async function insertRow(client: Client, table: string, over: Record<string, unknown>): Promise<void> {
    let cache = requiredColumnsByClient.get(client);
    if (!cache) requiredColumnsByClient.set(client, (cache = new Map()));
    if (!cache.has(table)) {
        const { rows } = await client.query<RequiredColumn>(
            `SELECT column_name, data_type, udt_name FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = $1 AND is_nullable = 'NO' AND column_default IS NULL AND is_generated = 'NEVER'`,
            [table],
        );
        cache.set(table, rows);
    }
    const columns = Object.keys(over);
    const params = Object.values(over);
    const values = columns.map((_, index) => `$${index + 1}`);
    for (const column of cache.get(table)!) {
        if (column.column_name in over) continue;
        columns.push(column.column_name);
        values.push(neutralValue(column.data_type, column.udt_name));
    }
    await client.query(`INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${values.join(", ")})`, params);
}

/** The message of the statement that Postgres refuses, or null. The caller wraps the statement in its own transaction. */
export async function refusal(client: Client, sql: string): Promise<{ code?: string; message: string; constraint?: string } | null> {
    await client.query("SAVEPOINT refusal_probe");
    try {
        await client.query(sql);
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT refusal_probe");
        const failure = error as { code?: string; message: string; constraint?: string };
        return { message: failure.message, ...(failure.code !== undefined && { code: failure.code }), ...(failure.constraint !== undefined && { constraint: failure.constraint }) };
    }
    await client.query("RELEASE SAVEPOINT refusal_probe");
    return null;
}
