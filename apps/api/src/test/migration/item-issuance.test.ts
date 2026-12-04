import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Runs on the real migrated tables inside one transaction that rolls back (L021).
// The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261128100000_item_issuance/migration.sql", import.meta.url);
const GRANT_MARKER = "-- Hand-written SQL: a role that holds an inventory issuance key";
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-issuance migration test needs a _test database");
  await client.connect();
});
afterAll(async () => { await client.end(); });
beforeEach(async () => { await client.query("BEGIN"); });
afterEach(async () => { await client.query("ROLLBACK"); });

// A failed statement aborts the transaction; a savepoint keeps later statements of the test valid.
async function refused(run: () => Promise<unknown>): Promise<string> {
  await client.query("SAVEPOINT attempt");
  try {
    await run();
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
  }
  await client.query("RELEASE SAVEPOINT attempt");
  return "";
}

async function fixtures() {
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ('ii-unit','Ii Unit') RETURNING id`);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987655) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('ii-cat','Ii Cat') RETURNING id`);
  const channel = await client.query<{ id: number }>(`INSERT INTO "issuance_channels" ("code","name","created_by","updated_at") VALUES ('II-CH','Ii Channel','ii@test.local',now()) RETURNING id`);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,'II-FG','FG','Fg',$1,$2,$3,'UNISEX'::"GENDER",now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id]);
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,'II-RM','RM','Rm',$1,$2,true,now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id]);
  return { channel: channel.rows[0]!.id, fg: fg.rows[0]!.id, rm: rm.rows[0]!.id };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

function insertIssuance(f: Fixtures, v: { itemId: string; itemType: "FG" | "RM"; qty: number | string; year?: number; month?: number }) {
  return client.query(
    `INSERT INTO "item_issuances" ("item_id","item_type","channel_id","year","month","qty","created_by","updated_at")
     VALUES ($1,$2::"ItemType",$3,$4,$5,$6,'ii@test.local',now())`,
    [v.itemId, v.itemType, f.channel, v.year ?? 2026, v.month ?? 10, v.qty]);
}

describe("Migration: item issuance, CHECK constraints (BR5)", () => {
  test("accepts a whole FG quantity, a zero, and a decimal RM quantity", async () => {
    const f = await fixtures();
    expect(await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 12 }))).toBe("");
    expect(await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 0, month: 9 }))).toBe("");
    expect(await refused(() => insertIssuance(f, { itemId: f.rm, itemType: "RM", qty: "1.25" }))).toBe("");
  });

  test("an FG quantity with a fraction is refused", async () => {
    const f = await fixtures();
    const message = await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: "1.5" }));
    expect(message).toContain("item_issuances_fg_whole_qty_check");
    expect((await client.query(`SELECT 1 FROM "item_issuances"`)).rowCount).toBe(0);
  });

  test("a negative quantity is refused for FG and RM", async () => {
    const f = await fixtures();
    expect(await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: -1 }))).toContain("item_issuances_qty_check");
    expect(await refused(() => insertIssuance(f, { itemId: f.rm, itemType: "RM", qty: "-0.5" }))).toContain("item_issuances_qty_check");
  });

  test("a month or year outside the shared limits is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 1, month: 13 }))).toContain("item_issuances_period_check");
    expect(await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 1, year: 2019 }))).toContain("item_issuances_period_check");
  });
});

describe("Migration: item issuance, foreign keys (BR2, BR13)", () => {
  test("BR2: the composite FK refuses an RM item id with item_type FG, and the reverse", async () => {
    const f = await fixtures();
    expect(await refused(() => insertIssuance(f, { itemId: f.rm, itemType: "FG", qty: 1 }))).toContain("item_issuances_item_id_item_type_fkey");
    expect(await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "RM", qty: 1 }))).toContain("item_issuances_item_id_item_type_fkey");
    expect((await client.query(`SELECT 1 FROM "item_issuances"`)).rowCount).toBe(0);
  });

  test("BR13: the Restrict FK refuses the delete of an item that has issuance", async () => {
    const f = await fixtures();
    await insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 3 });

    const message = await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.fg]));

    expect(message).toContain("item_issuances_item_id_item_type_fkey");
    expect((await client.query(`SELECT 1 FROM "items" WHERE "id" = $1`, [f.fg])).rowCount).toBe(1);
  });

  test("BR6: the Restrict FK refuses the delete of a channel that has issuance", async () => {
    const f = await fixtures();
    await insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 3 });

    const message = await refused(() => client.query(`DELETE FROM "issuance_channels" WHERE "id" = $1`, [f.channel]));

    expect(message).toContain("item_issuances_channel_id_fkey");
  });

  test("BR1: a second row for the same item, channel, year, and month is refused", async () => {
    const f = await fixtures();
    await insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 3 });

    const message = await refused(() => insertIssuance(f, { itemId: f.fg, itemType: "FG", qty: 4 }));

    expect(message).toContain("item_issuances_item_id_channel_id_year_month_key");
  });
});

describe("Migration: item issuance, role grant (BR15)", () => {
  test("AC24: a role with inventory:fg-issuance:read and inventory:rm-issuance:import gets exactly item:fg-issuance:read and item:rm-issuance:import", async () => {
    const division = await client.query<{ id: string }>(
      `INSERT INTO "divisions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'Ii Div','ii-div',now()) RETURNING id`);
    // One position per role: (division_id, position_id) is unique.
    const insertRole = async (slug: string, permissions: string[]) => {
      const position = await client.query<{ id: string }>(
        `INSERT INTO "positions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,$1,$1,now()) RETURNING id`, [slug]);
      await client.query(
        `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at") VALUES (gen_random_uuid()::text,$1,$2,$3,$4,now())`,
        [slug, division.rows[0]!.id, position.rows[0]!.id, permissions]);
    };
    await insertRole("ii-staff-gudang", ["inventory:fg-issuance:read", "inventory:rm-issuance:import"]);
    await insertRole("ii-unrelated", ["inventory:fg-stock:read"]);
    await insertRole("ii-already", ["inventory:fg-issuance:read", "item:fg-issuance:read"]);

    const sql = await Bun.file(MIGRATION_PATH).text();
    const grant = sql.slice(sql.indexOf(GRANT_MARKER));
    expect(grant.length).toBeGreaterThan(0);
    await client.query(grant);
    await client.query(grant); // idempotent

    const rows = await client.query<{ slug: string; permissions: string[] }>(
      `SELECT slug, permissions FROM "roles" WHERE slug LIKE 'ii-%' ORDER BY slug`);
    expect(rows.rows).toEqual([
      { slug: "ii-already", permissions: ["inventory:fg-issuance:read", "item:fg-issuance:read"] },
      { slug: "ii-staff-gudang", permissions: ["inventory:fg-issuance:read", "inventory:rm-issuance:import", "item:fg-issuance:read", "item:rm-issuance:import"] },
      { slug: "ii-unrelated", permissions: ["inventory:fg-stock:read"] },
    ]);
  });

  test("the migration SQL has no DROP", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql).not.toMatch(/\bDROP\b/i);
  });
});
