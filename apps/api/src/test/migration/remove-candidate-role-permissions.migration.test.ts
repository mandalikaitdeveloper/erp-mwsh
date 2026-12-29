import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { readMigration } from "./qc-migration-replay.js";

// bun run --cwd apps/api test:migration
// T13 (BR15, AC21 data, AB6 data; D11, T04): M4 `20261231080300_remove_candidate_role_permissions` on a disposable schema.
// A role that still holds a candidate key fails its next save (role.service.ts assertKeysValid), so M4 removes all six keys
// from every role, keeps the order of the other keys, and touches only the holders.
// readMigration honors QC_MIGRATION_SQL_OVERRIDE, so a RED run can use an empty copy of M4 outside apps/api/prisma/.
const migrationSql = (): string => readMigration("20261231080300_remove_candidate_role_permissions");
const schemaName = `test_remove_candidate_perms_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

const SIX_KEYS = [
    "purchase:po:fragrance:candidate-approve",
    "purchase:po:fragrance:candidate-correction",
    "purchase:po:import:candidate-approve",
    "purchase:po:import:candidate-correction",
    "purchase:po:local:candidate-approve",
    "purchase:po:local:candidate-correction",
];

type RoleRow = { id: string; permissions: string[]; version: string };
// xmin changes on every UPDATE of a row, so an equal xmin proves that the migration wrote nothing to that row.
const rows = async (): Promise<RoleRow[]> => (await client.query<RoleRow>(`SELECT id, permissions, xmin::text AS version FROM roles ORDER BY id`)).rows;
const without = (list: RoleRow[]): { id: string; permissions: string[] }[] => list.map(({ id, permissions }) => ({ id, permissions }));

let beforeRun: RoleRow[] = [];
let afterFirstRun: RoleRow[] = [];

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the candidate keys migration test needs a _test database");
    await client.connect();
    await client.query(`CREATE SCHEMA "${schemaName}"`);
    await client.query(`SET search_path TO "${schemaName}"`);
    await client.query(`CREATE TABLE "roles" ("id" TEXT PRIMARY KEY, "permissions" TEXT[] NOT NULL)`);
    await client.query(
        `INSERT INTO "roles" ("id", "permissions") VALUES
            ('purchase', ARRAY['purchase:po:local:read', 'purchase:po:local:candidate-approve', 'purchase:po:local:write']),
            ('all-six', $1::text[]),
            ('all-six-mixed', ARRAY['purchase:po:fragrance:candidate-approve', 'forecast:rm:read', 'purchase:po:import:candidate-correction',
                'purchase:po:local:read', 'purchase:po:fragrance:candidate-correction', 'purchase:po:import:candidate-approve',
                'purchase:po:local:candidate-approve', 'purchase:po:local:candidate-correction', 'purchase:po:local:write']),
            ('without', ARRAY['purchase:po:local:write', 'purchase:po:local:read', 'purchase:po:local:candidate']),
            ('empty', ARRAY[]::TEXT[])`,
        [SIX_KEYS],
    );
    beforeRun = await rows();
    await client.query(migrationSql());
    afterFirstRun = await rows();
});

afterAll(async () => {
    try {
        await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
        await client.end();
    }
});

describe("M4: the six candidate keys leave every role (BR15)", () => {
    test("AC21: role Purchase keeps read and write, in that order", () => {
        expect(afterFirstRun.find((role) => role.id === "purchase")?.permissions).toEqual(["purchase:po:local:read", "purchase:po:local:write"]);
    });

    test("a role with all six keys loses all six", () => {
        expect(afterFirstRun.find((role) => role.id === "all-six")?.permissions).toEqual([]);
    });

    test("a role that mixes the six keys with other keys keeps the others in their order", () => {
        expect(afterFirstRun.find((role) => role.id === "all-six-mixed")?.permissions).toEqual(["forecast:rm:read", "purchase:po:local:read", "purchase:po:local:write"]);
    });

    test("AB6: no role holds a candidate key after the migration", () => {
        for (const role of afterFirstRun) for (const key of SIX_KEYS) expect(role.permissions).not.toContain(key);
    });

    test("a role without one of the six keys is not touched, and a similar key stays", () => {
        for (const id of ["without", "empty"]) {
            const before = beforeRun.find((role) => role.id === id)!;
            const after = afterFirstRun.find((role) => role.id === id)!;

            expect(after.permissions).toEqual(before.permissions);
            expect(after.version).toBe(before.version);
        }
        expect(afterFirstRun.find((role) => role.id === "without")?.permissions).toContain("purchase:po:local:candidate");
    });
});

describe("M4: a second run changes nothing", () => {
    test("no permission list and no row version changes", async () => {
        await client.query(migrationSql());
        const afterSecondRun = await rows();

        expect(without(afterSecondRun)).toEqual(without(afterFirstRun));
        expect(afterSecondRun.map((role) => role.version)).toEqual(afterFirstRun.map((role) => role.version));
    });
});
