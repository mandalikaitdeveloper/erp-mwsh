import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-s7c2.migration.test.ts
// Covers 20261204192014_item_stock_s7c2_opname (stock-opname data.md and item-stock data.md → S7c2).
// Runs on the real migrated tables inside one transaction that rolls back (L021). The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261204192014_item_stock_s7c2_opname/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock S7c2 migration test needs a _test database");
  await client.connect();
});
afterAll(async () => {
  await client.end();
});
beforeEach(async () => {
  await client.query("BEGIN");
});
afterEach(async () => {
  await client.query("ROLLBACK");
});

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
  const suffix = randomUUID().slice(0, 8);
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7c2-unit-${suffix}`]);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987654) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ($1,$1) RETURNING id`, [`s7c2-cat-${suffix}`]);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,$1,'FG','Fg',$2,$3,$4,'UNISEX'::"GENDER",now()) RETURNING id`,
    [`S7C2-FG-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
  );
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,$1,'RM','Rm',$2,$3,true,now()) RETURNING id`,
    [`S7C2-RM-${suffix}`, category.rows[0]!.id, unit.rows[0]!.id],
  );
  const warehouse = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'S7c2 Wh',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`s7c2-wh-${suffix}`],
  );
  const other = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,$1,'S7c2 Other',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
    [`s7c2-other-${suffix}`],
  );
  const division = await client.query<{ id: string }>(`INSERT INTO "divisions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'S7c2',$1,now()) RETURNING id`, [`s7c2-div-${suffix}`]);
  const position = await client.query<{ id: string }>(`INSERT INTO "positions" ("id","name","slug","updated_at") VALUES (gen_random_uuid()::text,'S7c2',$1,now()) RETURNING id`, [`s7c2-pos-${suffix}`]);
  const role = await client.query<{ id: string }>(
    `INSERT INTO "roles" ("id","slug","division_id","position_id","permissions","updated_at") VALUES (gen_random_uuid()::text,$1,$2,$3,'{}',now()) RETURNING id`,
    [`s7c2-role-${suffix}`, division.rows[0]!.id, position.rows[0]!.id],
  );
  const account = await client.query<{ id: string }>(
    `INSERT INTO "accounts" ("id","email","password","role_id","updated_at") VALUES (gen_random_uuid()::text,$1,'x',$2,now()) RETURNING id`,
    [`s7c2-${suffix}@example.com`, role.rows[0]!.id],
  );
  return {
    fg: fg.rows[0]!.id,
    rm: rm.rows[0]!.id,
    warehouse: warehouse.rows[0]!.id,
    other: other.rows[0]!.id,
    account: account.rows[0]!.id,
  };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

let opnameSeq = 0;

// stockDomain undefined is the pre-S7c2 insert shape: the row reads LEGACY with its period kept. S12f moved the header column
// default to ITEM, so the header insert names LEGACY explicitly (the line default is still LEGACY).
async function insertOpname(f: Fixtures, opts: { domain?: "LEGACY" | "ITEM"; period?: string | null; warehouse?: string } = {}): Promise<string> {
  opnameSeq += 1;
  const id = randomUUID();
  const number = `SO-S7C2-${String(opnameSeq).padStart(5, "0")}`;
  const period = opts.period === undefined ? (opts.domain === "ITEM" ? null : "2026-12-01") : opts.period;
  const warehouse = opts.warehouse ?? f.warehouse;
  if (opts.domain === undefined) {
    await client.query(
      `INSERT INTO "stock_opnames" ("id","slug","document_number","warehouse_id","stock_domain","status","scheduled_on","stock_period","tolerance_pct","pic_account_id","created_by_id","create_idempotency_key","create_request_hash","updated_at")
       VALUES ($1,$2,$2,$3,'LEGACY','PLANNED','2026-12-01',$4,0,$5,$5,$6,'hash',now())`,
      [id, number, warehouse, period, f.account, randomUUID()],
    );
  } else {
    await client.query(
      `INSERT INTO "stock_opnames" ("id","slug","document_number","warehouse_id","stock_domain","status","scheduled_on","stock_period","tolerance_pct","pic_account_id","created_by_id","create_idempotency_key","create_request_hash","updated_at")
       VALUES ($1,$2,$2,$3,$4::"StockDomain",'PLANNED','2026-12-01',$5,0,$6,$6,$7,'hash',now())`,
      [id, number, warehouse, opts.domain, period, f.account, randomUUID()],
    );
  }
  return id;
}

interface LineInput {
  opnameId: string;
  domain?: "LEGACY" | "ITEM";
  entityType?: "FG" | "RM" | null;
  entityId?: string | null;
  itemId?: string | null;
  itemType?: "FG" | "RM" | null;
  system?: number | string;
  counted?: number | string | null;
  initial?: number | string | null;
  addKey?: string | null;
}

function insertLine(v: LineInput): Promise<unknown> {
  return client.query(
    `INSERT INTO "stock_opname_items"
       ("id","stock_opname_id","stock_domain","entity_type","entity_id","item_id","item_type","system_qty","counted_qty","initial_counted_qty","add_idempotency_key","updated_at")
     VALUES ($1,$2,$3::"StockDomain",$4::"MovementEntityType",$5,$6,$7::"ItemType",$8,$9,$10,$11,now())`,
    [
      randomUUID(),
      v.opnameId,
      v.domain ?? "ITEM",
      v.entityType ?? null,
      v.entityId ?? null,
      v.itemId ?? null,
      v.itemType ?? null,
      v.system ?? 10,
      v.counted ?? null,
      v.initial ?? null,
      v.addKey ?? null,
    ],
  );
}

function itemLine(f: Fixtures, opnameId: string, over: Partial<LineInput> = {}): LineInput {
  return { opnameId, domain: "ITEM", itemId: f.fg, itemType: "FG", ...over };
}

function legacyLine(opnameId: string, over: Partial<LineInput> = {}): LineInput {
  return { opnameId, domain: "LEGACY", entityType: "RM", entityId: randomUUID(), ...over };
}

async function insertLineId(f: Fixtures, opnameId: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO "stock_opname_items" ("id","stock_opname_id","stock_domain","item_id","item_type","system_qty","updated_at")
     VALUES ($1,$2,'ITEM',$3,'FG',10,now())`,
    [id, opnameId, f.fg],
  );
  return id;
}

describe("S7c2 migration: every pre-existing row reads as LEGACY", () => {
  test("a header and a line written with the old insert shape read LEGACY, keep stock_period, and have no item identity", async () => {
    const f = await fixtures();
    const opnameId = await insertOpname(f);
    await client.query(
      `INSERT INTO "stock_opname_items" ("id","stock_opname_id","entity_type","entity_id","system_qty","updated_at")
       VALUES (gen_random_uuid(),$1,'RM',$2,5,now())`,
      [opnameId, randomUUID()],
    );
    const header = await client.query(`SELECT "stock_domain"::text, to_char("stock_period",'YYYY-MM-DD') AS stock_period FROM "stock_opnames" WHERE "id" = $1`, [opnameId]);
    const line = await client.query(
      `SELECT "stock_domain"::text, "item_id", "item_type"::text, "initial_counted_qty", "add_idempotency_key" FROM "stock_opname_items" WHERE "stock_opname_id" = $1`,
      [opnameId],
    );
    expect(header.rows).toEqual([{ stock_domain: "LEGACY", stock_period: "2026-12-01" }]);
    expect(line.rows).toEqual([{ stock_domain: "LEGACY", item_id: null, item_type: null, initial_counted_qty: null, add_idempotency_key: null }]);
  });

  // S12f (BR36) moved the header default to ITEM; the line default stays LEGACY.
  test("the line domain column defaults to LEGACY and the header to ITEM; stock_period, entity_type, and entity_id are nullable", async () => {
    const { rows } = await client.query<{ table_name: string; column_name: string; column_default: string | null; is_nullable: string }>(
      `SELECT table_name, column_name, column_default, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public'
         AND ((table_name IN ('stock_opnames', 'stock_opname_items') AND column_name = 'stock_domain')
           OR (table_name = 'stock_opnames' AND column_name IN ('stock_period', 'count_month'))
           OR (table_name = 'stock_opname_items' AND column_name IN ('entity_type', 'entity_id')))
       ORDER BY table_name, column_name`,
    );
    expect(rows).toEqual([
      { table_name: "stock_opname_items", column_name: "entity_id", column_default: null, is_nullable: "YES" },
      { table_name: "stock_opname_items", column_name: "entity_type", column_default: null, is_nullable: "YES" },
      { table_name: "stock_opname_items", column_name: "stock_domain", column_default: "'LEGACY'::\"StockDomain\"", is_nullable: "NO" },
      { table_name: "stock_opnames", column_name: "count_month", column_default: null, is_nullable: "YES" },
      { table_name: "stock_opnames", column_name: "stock_domain", column_default: "'ITEM'::\"StockDomain\"", is_nullable: "NO" },
      { table_name: "stock_opnames", column_name: "stock_period", column_default: null, is_nullable: "YES" },
    ]);
  });

  test("no existing header or line of this database reads ITEM, and every existing header keeps its stock_period", async () => {
    const { rows } = await client.query<{ items: string; without_period: string }>(
      `SELECT (SELECT count(*) FROM "stock_opnames" WHERE "stock_domain" <> 'LEGACY')
            + (SELECT count(*) FROM "stock_opname_items" WHERE "stock_domain" <> 'LEGACY') AS items,
              (SELECT count(*) FROM "stock_opnames" WHERE "stock_period" IS NULL) AS without_period`,
    );
    expect(rows[0]).toEqual({ items: "0", without_period: "0" });
  });
});

describe("S7c2 migration: stock_opnames_period_domain_check", () => {
  test("a LEGACY header needs a stock_period; an ITEM header must not have one", async () => {
    const f = await fixtures();
    expect(await refused(() => insertOpname(f, { domain: "LEGACY", period: null }))).toContain("stock_opnames_period_domain_check");
    expect(await refused(() => insertOpname(f, { domain: "ITEM", period: "2026-12-01" }))).toContain("stock_opnames_period_domain_check");
    expect(await refused(() => insertOpname(f, { domain: "LEGACY", period: "2026-12-01" }))).toBe("");
    expect(await refused(() => insertOpname(f, { domain: "ITEM", period: null }))).toBe("");
  });

  test("an update that clears the period of a LEGACY header is refused", async () => {
    const f = await fixtures();
    const legacy = await insertOpname(f, { domain: "LEGACY" });
    expect(await refused(() => client.query(`UPDATE "stock_opnames" SET "stock_period" = NULL WHERE "id" = $1`, [legacy]))).toContain("stock_opnames_period_domain_check");
  });

  test("an ITEM header keeps count_month null by default", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    const { rows } = await client.query(`SELECT "count_month" FROM "stock_opnames" WHERE "id" = $1`, [item]);
    expect(rows).toEqual([{ count_month: null }]);
  });

  test("the one-active-per-Warehouse partial index survives and covers both domains (L014)", async () => {
    const f = await fixtures();
    await client.query(`INSERT INTO "stock_opnames" ("id","slug","document_number","warehouse_id","stock_domain","status","scheduled_on","tolerance_pct","pic_account_id","created_by_id","create_idempotency_key","create_request_hash","updated_at")
      VALUES (gen_random_uuid(),'s7c2-act-1','S7C2-ACT-1',$1,'ITEM','COUNTING','2026-12-01',0,$2,$2,gen_random_uuid(),'hash',now())`, [f.warehouse, f.account]);
    const message = await refused(() =>
      client.query(`INSERT INTO "stock_opnames" ("id","slug","document_number","warehouse_id","stock_domain","status","scheduled_on","stock_period","tolerance_pct","pic_account_id","created_by_id","create_idempotency_key","create_request_hash","updated_at")
      VALUES (gen_random_uuid(),'s7c2-act-2','S7C2-ACT-2',$1,'LEGACY','COUNTING','2026-12-01','2026-12-01',0,$2,$2,gen_random_uuid(),'hash',now())`, [f.warehouse, f.account]),
    );
    expect(message).toContain("stock_opnames_one_active_per_warehouse");
  });
});

describe("S7c2 migration: stock_opname_items_identity_check", () => {
  test("accepts a valid LEGACY line and a valid ITEM line", async () => {
    const f = await fixtures();
    const legacy = await insertOpname(f, { domain: "LEGACY" });
    const item = await insertOpname(f, { domain: "ITEM" });
    expect(await refused(() => insertLine(legacyLine(legacy)))).toBe("");
    expect(await refused(() => insertLine(itemLine(f, item)))).toBe("");
  });

  test("an ITEM line that also names a legacy identity, or misses item_id or item_type, is refused", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    expect(await refused(() => insertLine(itemLine(f, item, { entityType: "FG", entityId: randomUUID() })))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine(itemLine(f, item, { entityType: "FG" })))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine(itemLine(f, item, { entityId: randomUUID() })))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: null, itemType: null })))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine(itemLine(f, item, { itemType: null })))).toContain("stock_opname_items_identity_check");
  });

  test("a LEGACY line that names an item, or misses entity_type or entity_id, is refused", async () => {
    const f = await fixtures();
    const legacy = await insertOpname(f, { domain: "LEGACY" });
    expect(await refused(() => insertLine(legacyLine(legacy, { itemId: f.fg, itemType: "FG" })))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine(legacyLine(legacy, { itemType: "FG" })))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine(legacyLine(legacy, { entityType: null })))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine(legacyLine(legacy, { entityId: null })))).toContain("stock_opname_items_identity_check");
  });

  test("a line with no identity at all is refused", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    const legacy = await insertOpname(f, { domain: "LEGACY" });
    expect(await refused(() => insertLine({ opnameId: item, domain: "ITEM" }))).toContain("stock_opname_items_identity_check");
    expect(await refused(() => insertLine({ opnameId: legacy, domain: "LEGACY" }))).toContain("stock_opname_items_identity_check");
  });
});

describe("S7c2 migration: keys of the opname line", () => {
  test("a line has the domain of its header: an ITEM line under a LEGACY header, and the reverse, is refused", async () => {
    const f = await fixtures();
    const legacy = await insertOpname(f, { domain: "LEGACY" });
    const item = await insertOpname(f, { domain: "ITEM" });
    expect(await refused(() => insertLine(itemLine(f, legacy)))).toContain("stock_opname_items_stock_opname_id_stock_domain_fkey");
    expect(await refused(() => insertLine(legacyLine(item)))).toContain("stock_opname_items_stock_opname_id_stock_domain_fkey");
  });

  test("the item_type of a line must equal items.type", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "FG" })))).toContain("stock_opname_items_item_id_item_type_fkey");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.fg, itemType: "RM" })))).toContain("stock_opname_items_item_id_item_type_fkey");
  });

  test("a second line for the same item is refused; LEGACY lines with a null item_id do not collide; the legacy unique key stays", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    await insertLine(itemLine(f, item));
    expect(await refused(() => insertLine(itemLine(f, item)))).toContain("stock_opname_items_stock_opname_id_item_id_key");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM" })))).toBe("");

    const legacy = await insertOpname(f, { domain: "LEGACY" });
    const entityId = randomUUID();
    expect(await refused(() => insertLine(legacyLine(legacy, { entityId })))).toBe("");
    expect(await refused(() => insertLine(legacyLine(legacy)))).toBe("");
    expect(await refused(() => insertLine(legacyLine(legacy, { entityId })))).toContain("stock_opname_items_stock_opname_id_entity_type_entity_id_key");
  });

  test("the same item may be a line of two opnames", async () => {
    const f = await fixtures();
    const first = await insertOpname(f, { domain: "ITEM" });
    const second = await insertOpname(f, { domain: "ITEM", warehouse: f.other });
    expect(await refused(() => insertLine(itemLine(f, first)))).toBe("");
    expect(await refused(() => insertLine(itemLine(f, second)))).toBe("");
  });

  test("add_idempotency_key is unique across lines; null values do not collide", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    const key = randomUUID();
    expect(await refused(() => insertLine(itemLine(f, item, { addKey: key })))).toBe("");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM", addKey: key })))).toContain("stock_opname_items_add_idempotency_key_key");
  });

  test("the composite keys use RESTRICT, and RESTRICT refuses the delete of an item or an opname with a line", async () => {
    const rows = await client.query<{ conname: string; confdeltype: string; confupdtype: string }>(
      `SELECT conname, confdeltype, confupdtype FROM pg_constraint
       WHERE conname IN ('stock_opname_items_stock_opname_id_stock_domain_fkey', 'stock_opname_items_item_id_item_type_fkey', 'item_stock_movements_stock_opname_id_fkey')
       ORDER BY conname`,
    );
    expect(rows.rows).toEqual([
      { conname: "item_stock_movements_stock_opname_id_fkey", confdeltype: "r", confupdtype: "r" },
      { conname: "stock_opname_items_item_id_item_type_fkey", confdeltype: "r", confupdtype: "r" },
      { conname: "stock_opname_items_stock_opname_id_stock_domain_fkey", confdeltype: "r", confupdtype: "r" },
    ]);

    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    await insertLine(itemLine(f, item));
    expect(await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.fg]))).toContain("stock_opname_items_item_id_item_type_fkey");
    expect(await refused(() => client.query(`DELETE FROM "stock_opnames" WHERE "id" = $1`, [item]))).toContain("stock_opname_items_stock_opname_id_stock_domain_fkey");
  });

  test("the old single-column foreign key on stock_opname_id is gone", async () => {
    const { rows } = await client.query<{ conname: string }>(`SELECT conname FROM pg_constraint WHERE conrelid = 'stock_opname_items'::regclass AND contype = 'f' ORDER BY conname`);
    expect(rows.map((row) => row.conname)).toEqual([
      "stock_opname_items_counted_by_id_fkey",
      "stock_opname_items_item_id_item_type_fkey",
      "stock_opname_items_stock_opname_id_stock_domain_fkey",
    ]);
  });
});

describe("S7c2 migration: quantity CHECKs with COALESCE for both identity families", () => {
  test("an ITEM FG line takes whole numbers only in system_qty, counted_qty, and initial_counted_qty", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    expect(await refused(() => insertLine(itemLine(f, item, { system: "1.50" })))).toContain("stock_opname_items_system_qty_check");
    expect(await refused(() => insertLine(itemLine(f, item, { counted: "1.50" })))).toContain("stock_opname_items_counted_qty_check");
    expect(await refused(() => insertLine(itemLine(f, item, { initial: "1.50" })))).toContain("stock_opname_items_initial_counted_qty_check");
    expect(await refused(() => insertLine(itemLine(f, item, { system: 12, counted: 10, initial: 8 })))).toBe("");
  });

  test("an ITEM RM line takes two decimals", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM", system: "12.55", counted: "12.55", initial: "1.25" })))).toBe("");
  });

  test("a negative system_qty, counted_qty, or initial_counted_qty is refused for both families", async () => {
    const f = await fixtures();
    const item = await insertOpname(f, { domain: "ITEM" });
    const legacy = await insertOpname(f, { domain: "LEGACY" });
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM", system: -1 })))).toContain("stock_opname_items_system_qty_check");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM", counted: "-0.01" })))).toContain("stock_opname_items_counted_qty_check");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM", initial: "-0.01" })))).toContain("stock_opname_items_initial_counted_qty_check");
    expect(await refused(() => insertLine(legacyLine(legacy, { system: -1 })))).toContain("stock_opname_items_system_qty_check");
    expect(await refused(() => insertLine(legacyLine(legacy, { counted: "-0.01" })))).toContain("stock_opname_items_counted_qty_check");
  });

  test("a LEGACY FG line keeps whole numbers and a LEGACY RM line keeps two decimals", async () => {
    const f = await fixtures();
    const legacy = await insertOpname(f, { domain: "LEGACY" });
    expect(await refused(() => insertLine(legacyLine(legacy, { entityType: "FG", system: "12.5" })))).toContain("stock_opname_items_system_qty_check");
    expect(await refused(() => insertLine(legacyLine(legacy, { entityType: "FG", system: 12, counted: "10.5" })))).toContain("stock_opname_items_counted_qty_check");
    expect(await refused(() => insertLine(legacyLine(legacy, { entityType: "FG", system: 12, counted: 10 })))).toBe("");
    expect(await refused(() => insertLine(legacyLine(legacy, { entityType: "RM", system: "12.55", counted: "12.55" })))).toBe("");
  });

  test("the recreated and new CHECKs are listed among the constraints of the line", async () => {
    const { rows } = await client.query<{ conname: string }>(`SELECT conname FROM pg_constraint WHERE conrelid = 'stock_opname_items'::regclass AND contype = 'c' ORDER BY conname`);
    expect(rows.map((row) => row.conname)).toEqual([
      "stock_opname_items_counted_qty_check",
      "stock_opname_items_identity_check",
      "stock_opname_items_initial_counted_qty_check",
      "stock_opname_items_system_qty_check",
    ]);
  });
});

describe("S7c2 migration: stock_opname_count_corrections", () => {
  interface CorrectionInput {
    opnameId: string;
    lineId: string;
    accountId: string;
    before?: number | string;
    corrected?: number | string;
    key?: string;
  }

  function insertCorrection(v: CorrectionInput): Promise<unknown> {
    return client.query(
      `INSERT INTO "stock_opname_count_corrections"
         ("id","stock_opname_id","stock_opname_item_id","before_qty","corrected_qty","reason","actor_id","actor_email","actor_name","idempotency_key","request_hash")
       VALUES (gen_random_uuid(),$1,$2,$3,$4,'Salah hitung',$5,'s7c2@example.com','Penghitung',$6,repeat('a',64))`,
      [v.opnameId, v.lineId, v.before ?? 8, v.corrected ?? 10, v.accountId, v.key ?? randomUUID()],
    );
  }

  async function correctionContext() {
    const f = await fixtures();
    const opnameId = await insertOpname(f, { domain: "ITEM" });
    const lineId = await insertLineId(f, opnameId);
    return { f, opnameId, lineId };
  }

  test("starts empty and accepts a valid correction row", async () => {
    const before = await client.query<{ total: string }>(`SELECT count(*)::text AS total FROM "stock_opname_count_corrections"`);
    expect(before.rows[0]!.total).toBe("0");
    const { f, opnameId, lineId } = await correctionContext();
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: f.account }))).toBe("");
  });

  test("the unique key (idempotency_key, stock_opname_item_id) refuses a repeat on one line and allows one key across lines", async () => {
    const { f, opnameId, lineId } = await correctionContext();
    const otherLine = randomUUID();
    await client.query(
      `INSERT INTO "stock_opname_items" ("id","stock_opname_id","stock_domain","item_id","item_type","system_qty","updated_at") VALUES ($1,$2,'ITEM',$3,'RM',5,now())`,
      [otherLine, opnameId, f.rm],
    );
    const key = randomUUID();
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: f.account, key }))).toBe("");
    expect(await refused(() => insertCorrection({ opnameId, lineId: otherLine, accountId: f.account, key }))).toBe("");
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: f.account, key }))).toContain("stock_opname_count_corrections_idempotency_key_stock_opname_key");
  });

  test("stock_opname_count_corrections_qty_check refuses an unchanged or a negative count", async () => {
    const { f, opnameId, lineId } = await correctionContext();
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: f.account, before: 8, corrected: 8 }))).toContain("stock_opname_count_corrections_qty_check");
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: f.account, before: -1, corrected: 8 }))).toContain("stock_opname_count_corrections_qty_check");
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: f.account, before: 8, corrected: "-0.01" }))).toContain("stock_opname_count_corrections_qty_check");
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: f.account, before: 0, corrected: "0.01" }))).toBe("");
  });

  test("the three foreign keys use RESTRICT and refuse the delete of the line, the opname, and the actor account", async () => {
    const rows = await client.query<{ conname: string; confdeltype: string }>(
      `SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'stock_opname_count_corrections'::regclass AND contype = 'f' ORDER BY conname`,
    );
    expect(rows.rows).toEqual([
      { conname: "stock_opname_count_corrections_actor_id_fkey", confdeltype: "r" },
      { conname: "stock_opname_count_corrections_stock_opname_id_fkey", confdeltype: "r" },
      { conname: "stock_opname_count_corrections_stock_opname_item_id_fkey", confdeltype: "r" },
    ]);

    const { f, opnameId, lineId } = await correctionContext();
    await insertCorrection({ opnameId, lineId, accountId: f.account });
    expect(await refused(() => client.query(`DELETE FROM "stock_opname_items" WHERE "id" = $1`, [lineId]))).toContain("stock_opname_count_corrections_stock_opname_item_id_fkey");
  });

  test("a correction names an opname, a line, and an account that exist", async () => {
    const { f, opnameId, lineId } = await correctionContext();
    expect(await refused(() => insertCorrection({ opnameId: randomUUID(), lineId, accountId: f.account }))).toContain("stock_opname_count_corrections_stock_opname_id_fkey");
    expect(await refused(() => insertCorrection({ opnameId, lineId: randomUUID(), accountId: f.account }))).toContain("stock_opname_count_corrections_stock_opname_item_id_fkey");
    expect(await refused(() => insertCorrection({ opnameId, lineId, accountId: randomUUID() }))).toContain("stock_opname_count_corrections_actor_id_fkey");
  });

  test("the table has the indexes of the paged history and the line history", async () => {
    const { rows } = await client.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE tablename = 'stock_opname_count_corrections' ORDER BY indexname`);
    expect(rows.map((row) => row.indexname)).toEqual([
      "stock_opname_count_corrections_actor_id_idx",
      "stock_opname_count_corrections_idempotency_key_stock_opname_key",
      "stock_opname_count_corrections_pkey",
      "stock_opname_count_corrections_stock_opname_id_created_at_i_idx",
      "stock_opname_count_corrections_stock_opname_item_id_created_idx",
    ]);
  });
});

describe("S7c2 migration: item stock movement link to the opname", () => {
  async function insertDocument(f: Fixtures): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO "item_stock_condition_documents"
         ("id","slug","document_number","status","operation","item_id","item_type","warehouse_id","from_condition","to_condition",
          "qty","occurred_on","reason","idempotency_scope","idempotency_key","request_hash","created_by","updated_at")
       VALUES (gen_random_uuid(), gen_random_uuid()::text, $1, 'POSTED', 'RECLASSIFY', $2, 'FG', $3, 'GOOD', 'REJECT',
          1, '2026-12-04', 'uji', 'ITEM_STOCK_REJECT', gen_random_uuid(), repeat('a', 64), 's7c2@test.local', now())
       RETURNING id`,
      [`S7C2-D-${randomUUID().slice(0, 8)}`, f.fg, f.warehouse],
    );
    return rows[0]!.id;
  }

  async function insertTransfer(f: Fixtures): Promise<string> {
    const id = randomUUID();
    await client.query(
      `INSERT INTO "stock_transfers" ("id","slug","document_number","entity_type","stock_domain","source_warehouse_id","destination_warehouse_id","created_by_id","created_by","updated_at")
       VALUES ($1::uuid,$1::text,$2,'FG','ITEM',$3,$4,'u-1','Pembuat',now())`,
      [id, `S7C2-T-${id.slice(0, 8)}`, f.warehouse, f.other],
    );
    return id;
  }

  function insertMovement(f: Fixtures, v: { postingGroup: string; documentId?: string | null; transferId?: string | null; opnameId?: string | null }) {
    return client.query(
      `INSERT INTO "item_stock_movements"
         ("item_id","item_type","warehouse_id","stock_condition","movement_type","qty","qty_before","qty_after","reason","actor",
          "posting_group_id","condition_document_id","stock_transfer_id","stock_opname_id")
       VALUES ($1,'FG',$2,'GOOD','OUT',1,5,4,'Stock Opname','s7c2@test.local',$3::uuid,$4::uuid,$5::uuid,$6::uuid)`,
      [f.fg, f.warehouse, v.postingGroup, v.documentId ?? null, v.transferId ?? null, v.opnameId ?? null],
    );
  }

  test("the new column is nullable, has no default, and existing movements keep null", async () => {
    const { rows } = await client.query<{ is_nullable: string; column_default: string | null; data_type: string }>(
      `SELECT is_nullable, column_default, data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'item_stock_movements' AND column_name = 'stock_opname_id'`,
    );
    expect(rows).toEqual([{ is_nullable: "YES", column_default: null, data_type: "uuid" }]);
    const used = await client.query<{ total: string }>(`SELECT count(*)::text AS total FROM "item_stock_movements" WHERE "stock_opname_id" IS NOT NULL`);
    expect(used.rows[0]!.total).toBe("0");
  });

  test("a movement names an opname, or neither link; any two links are refused", async () => {
    const f = await fixtures();
    const opnameId = await insertOpname(f, { domain: "ITEM" });
    const transferId = await insertTransfer(f);
    const documentId = await insertDocument(f);
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), opnameId }))).toBe("");
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), transferId }))).toBe("");
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID() }))).toBe("");
    expect(await refused(() => insertMovement(f, { postingGroup: documentId, documentId }))).toBe("");
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), transferId, opnameId }))).toContain("item_stock_movements_one_document_check");
    expect(await refused(() => insertMovement(f, { postingGroup: documentId, documentId, opnameId }))).toContain("item_stock_movements_one_document_check");
    expect(await refused(() => insertMovement(f, { postingGroup: documentId, documentId, transferId }))).toContain("item_stock_movements_one_document_check");
    expect(await refused(() => insertMovement(f, { postingGroup: documentId, documentId, transferId, opnameId }))).toContain("item_stock_movements_one_document_check");
  });

  test("the S7c1 CHECK is replaced: item_stock_movements_transfer_document_check no longer exists", async () => {
    const { rows } = await client.query<{ conname: string }>(`SELECT conname FROM pg_constraint WHERE conrelid = 'item_stock_movements'::regclass AND contype = 'c' ORDER BY conname`);
    const names = rows.map((row) => row.conname);
    expect(names).not.toContain("item_stock_movements_transfer_document_check");
    expect(names).toEqual(
      expect.arrayContaining([
        "item_stock_movements_one_document_check",
        "item_stock_movements_document_group_check",
        "item_stock_movements_qty_check",
        "item_stock_movements_fg_whole_qty_check",
        "item_stock_movements_arithmetic_check",
        "item_stock_movements_after_check",
        "item_stock_movements_idempotency_check",
      ]),
    );
  });

  test("a movement that names an opname that does not exist is refused; RESTRICT refuses the delete of an opname with a movement", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), opnameId: randomUUID() }))).toContain("item_stock_movements_stock_opname_id_fkey");
    const opnameId = await insertOpname(f, { domain: "ITEM" });
    await insertMovement(f, { postingGroup: randomUUID(), opnameId });
    expect(await refused(() => client.query(`DELETE FROM "stock_opnames" WHERE "id" = $1`, [opnameId]))).toContain("item_stock_movements_stock_opname_id_fkey");
  });

  test("the column is indexed", async () => {
    const { rows } = await client.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE indexname = 'item_stock_movements_stock_opname_id_idx'`);
    expect(rows).toHaveLength(1);
  });
});

describe("S7c2 migration: kept objects and data safety", () => {
  test("the hand-written partial indexes of earlier migrations are not dropped (L014)", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    for (const index of ["prqc_reject_replace_one_per_followup", "prqc_reject_replace_reversal_one_per_followup", "stock_opnames_one_active_per_warehouse"]) {
      expect(sql).not.toContain(`DROP INDEX "${index}"`);
    }
    const { rows } = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE indexname IN ('prqc_reject_replace_one_per_followup', 'prqc_reject_replace_reversal_one_per_followup', 'stock_opnames_one_active_per_warehouse')
       ORDER BY indexname`,
    );
    expect(rows.map((row) => row.indexname)).toEqual([
      "prqc_reject_replace_one_per_followup",
      "prqc_reject_replace_reversal_one_per_followup",
      "stock_opnames_one_active_per_warehouse",
    ]);
  });

  test("the migration drops no table and no column, and deletes no row", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql).not.toMatch(/\bDROP TABLE\b/i);
    expect(sql).not.toMatch(/\bDROP COLUMN\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/\bDELETE FROM\b/i);
  });
});
