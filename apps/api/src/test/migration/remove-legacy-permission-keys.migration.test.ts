import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs the migration SQL on the real "roles" table inside one transaction that rolls back (L021).
// The target must be a `_test` database. The migration is data only, so a second run is safe.
// Docs: docs/modules/item/release/README.md → BR15, AC25, AC26, AB4; ADR 0031 Key map.
const MIGRATION = "20261218120000_remove_legacy_permission_keys";
const migrationFile = new URL(`../../../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url);
// RED proof only: a scratch copy of the SQL under /tmp/item-s12b/ with the removal statement commented out.
const SQL_PATH = process.env.S12B_MIGRATION_SQL_OVERRIDE ?? migrationFile;

// ADR 0031 Key map: legacy key → item key.
const COPIED: ReadonlyArray<readonly [string, string]> = [
  ...(["read", "write", "delete"] as const).flatMap((a) => [
    [`inventory:fg:${a}`, `item:fg:${a}`] as const,
    [`inventory:rm:${a}`, `item:rm:${a}`] as const,
  ]),
  ...(["read", "write", "reject", "reverse-reject"] as const).map((a) => [`inventory:fg-stock:${a}`, `warehouse:item-stock:fg:${a}`] as const),
  ...(["read", "write"] as const).map((a) => [`inventory:rm-stock:${a}`, `warehouse:item-stock:rm:${a}`] as const),
  ...(["read", "write", "lock", "export", "import"] as const).flatMap((a) => [
    [`inventory:fg-issuance:${a}`, `item:fg-issuance:${a}`] as const,
    [`inventory:rm-issuance:${a}`, `item:rm-issuance:${a}`] as const,
  ]),
  ...(["read", "write"] as const).map((a) => [`forecast:recipe:${a}`, `production:recipe:${a}`] as const),
];
const UNCOPIED = [
  "inventory:stock-condition:read",
  "inventory:fg-forecast:read",
  "inventory:fg-forecast:write",
  "inventory:rm-forecast:read",
  "inventory:rm-forecast:write",
];
const KEPT = "inventory:issuance-channel:manage";
const ALL_LEGACY = [...COPIED.map(([legacy]) => legacy), ...UNCOPIED];

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `rlpk-${process.pid}-${Date.now()}`;
const notices: string[] = [];
let fixtureCount = 0;
let divisionId = "";

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("remove-legacy-permission-keys migration test needs a _test database");
  await client.connect();
  client.on("notice", (notice) => { notices.push(notice.message ?? ""); });
});
afterAll(async () => { await client.end(); });
beforeEach(async () => {
  notices.length = 0;
  await client.query("BEGIN");
  const division = await client.query<{ id: string }>(
    `INSERT INTO "divisions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`,
    [`${tag}-div`],
  );
  divisionId = division.rows[0]!.id;
});
afterEach(async () => { await client.query("ROLLBACK"); });

// One role per call: a role needs its own position because (division, position) is unique.
async function insertRole(permissions: string[]): Promise<string> {
  fixtureCount += 1;
  const slug = `${tag}-role-${fixtureCount}`;
  const position = await client.query<{ id: string }>(
    `INSERT INTO "positions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`,
    [`${tag}-pos-${fixtureCount}`],
  );
  await client.query(
    `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at")
     VALUES (gen_random_uuid()::text,$1,$2,$3,$4::text[],now())`,
    [slug, divisionId, position.rows[0]!.id, permissions],
  );
  return slug;
}

async function permissionsOf(slug: string): Promise<string[]> {
  const row = await client.query<{ permissions: string[] }>(`SELECT permissions FROM "roles" WHERE slug = $1`, [slug]);
  return row.rows[0]!.permissions;
}

async function migrate(): Promise<void> {
  await client.query(await Bun.file(SQL_PATH).text());
}

describe("Migration: remove legacy permission keys (S12b, BR15)", () => {
  test("AC25: a role with a legacy key and its item key keeps only the item key", async () => {
    const slug = await insertRole(["inventory:fg-stock:read", "warehouse:item-stock:fg:read", "supplier:read"]);

    await migrate();

    expect(await permissionsOf(slug)).toEqual(["warehouse:item-stock:fg:read", "supplier:read"]);
  });

  test("AC25: every ADR 0031 mapped legacy key is removed and its item key stays", async () => {
    const slug = await insertRole([...COPIED.flatMap(([legacy, item]) => [legacy, item]), "supplier:read"]);

    await migrate();

    expect(await permissionsOf(slug)).toEqual([...COPIED.map(([, item]) => item), "supplier:read"]);
  });

  test("AB4: the keys removed without a copy leave no replacement key", async () => {
    const slug = await insertRole([...UNCOPIED, "forecast:read"]);

    await migrate();

    expect(await permissionsOf(slug)).toEqual(["forecast:read"]);
  });

  test("AC26: a role with inventory:rm-forecast:write only ends with no key and no forecast:settings", async () => {
    const slug = await insertRole(["inventory:rm-forecast:write"]);

    await migrate();

    const permissions = await permissionsOf(slug);
    expect(permissions).toEqual([]);
    expect(permissions.some((key) => key.startsWith("inventory:"))).toBe(false);
    expect(permissions).not.toContain("forecast:settings");
  });

  test("keeps inventory:issuance-channel:manage and the order of the other keys", async () => {
    const slug = await insertRole(["supplier:read", "inventory:fg:read", KEPT, "inventory:rm-issuance:lock", "forecast:read"]);

    await migrate();

    expect(await permissionsOf(slug)).toEqual(["supplier:read", KEPT, "forecast:read"]);
  });

  test("AB4: a role without a legacy key is unchanged and no key is added", async () => {
    const before = ["supplier:read", "item:fg:read", KEPT];
    const slug = await insertRole(before);

    await migrate();

    expect(await permissionsOf(slug)).toEqual(before);
  });

  test("AB4: a role with a legacy key and no item key gets no item key", async () => {
    const slug = await insertRole(["inventory:fg-stock:read", "inventory:rm:write"]);

    await migrate();

    expect(await permissionsOf(slug)).toEqual([]);
  });

  test("a second run changes nothing", async () => {
    const slug = await insertRole([...ALL_LEGACY, KEPT, "item:fg:read"]);
    await migrate();
    const once = await permissionsOf(slug);

    await migrate();

    expect(await permissionsOf(slug)).toEqual(once);
    expect(once).toEqual([KEPT, "item:fg:read"]);
  });

  test("the pre-check lists a role that loses a mapped key without its item key, and not a role that holds it", async () => {
    const losing = await insertRole(["inventory:fg-stock:read", "inventory:rm:write", "warehouse:item-stock:fg:read"]);
    const safe = await insertRole(["inventory:fg:read", "item:fg:read"]);
    const uncopied = await insertRole(["inventory:rm-forecast:write"]);

    await migrate();

    const lostLines = notices.filter((line) => line.includes("loses"));
    const losingLine = lostLines.find((line) => line.includes(`role ${losing} `));
    expect(losingLine).toBeDefined();
    expect(losingLine).toContain("inventory:rm:write");
    expect(losingLine).not.toContain("inventory:fg-stock:read");
    expect(lostLines.some((line) => line.includes(`role ${safe} `))).toBe(false);
    // The pre-check lists mapped keys only; the uncopied keys are removed by design (AB4).
    expect(lostLines.some((line) => line.includes(`role ${uncopied} `))).toBe(false);
  });
});
