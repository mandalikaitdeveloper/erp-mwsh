import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// Run only this path (the preload skips shared DB/Redis resets for migration tests):
//   bun test src/test/migration/item-master.migration.test.ts
// Item master backfill and FK retarget (docs/modules/inventory/item-master/data.md "Backfill",
// "FK graph", "Reconciliation"; plan T1, N2). Runs on the real migrated tables of the test database
// (L021). Each case runs in one transaction that is always rolled back:
//   1. TRUNCATE the old and new item tables (transactional in Postgres, so the rollback restores them);
//   2. run step 2 of the FK retarget file (drop the moved FKs) to get back the pre-retarget shape;
//   3. seed old-table rows; 4. run the backfill file; 5. run steps 3-4 of the retarget file.
const MIGRATIONS = "../../../prisma/migrations/";
const TABLES_SQL = new URL(`${MIGRATIONS}20261116050000_item_master_tables/migration.sql`, import.meta.url);
const BACKFILL_SQL = new URL(`${MIGRATIONS}20261116050100_item_master_backfill/migration.sql`, import.meta.url);
const RETARGET_SQL = new URL(`${MIGRATIONS}20261116050200_item_master_fk_retarget/migration.sql`, import.meta.url);
const REMAP_MARKER = "-- Step 3:";

const client = new Client({ connectionString: env.DATABASE_URL });
const tag = `im${process.pid % 100000}${Date.now() % 100000}`;
let seq = 0;
const next = (prefix: string) => `${tag}-${prefix}-${++seq}`;

let backfill = "";
let retargetDrop = "";
let retargetAdd = "";

beforeAll(async () => {
  await client.connect();
  backfill = await Bun.file(BACKFILL_SQL).text();
  const retarget = await Bun.file(RETARGET_SQL).text();
  const at = retarget.indexOf(REMAP_MARKER);
  if (at < 0) throw new Error("retarget marker missing");
  retargetDrop = retarget.slice(0, at);
  retargetAdd = retarget.slice(at);
});

afterAll(async () => {
  await client.end();
});

const OLD_TABLES = [
  "finish_goods", "raw_materials", "finish_good_categories", "raw_mat_categories",
  "fg_stocks", "rm_stocks", "fg_issuances", "rm_issuances",
] as const;

async function count(table: string, where = "TRUE"): Promise<number> {
  const r = await client.query<{ n: string }>(`SELECT COUNT(*)::TEXT AS n FROM "${table}" WHERE ${where}`);
  return Number(r.rows[0]!.n);
}

/** Opens the transaction and brings the database back to the pre-backfill shape with empty item tables. */
async function begin(): Promise<void> {
  await client.query("BEGIN");
  await client.query(`TRUNCATE "items", "item_categories", "item_sku_registry", "item_catalog_tombstones", "items_archive",
    "finish_goods", "raw_materials", "finish_good_categories", "raw_mat_categories",
    "stock_movements", "stock_condition_documents", "fg_issuances", "rm_issuances", "prodev_projections" CASCADE`);
  await client.query(retargetDrop);
}

/** Runs body inside a rolled-back transaction. */
async function inTx(body: () => Promise<void>): Promise<void> {
  await begin();
  try {
    await body();
  } finally {
    await client.query("ROLLBACK");
  }
}

/** Runs the backfill and returns its error message, or null. A failed statement aborts the transaction. */
async function runBackfill(): Promise<string | null> {
  try {
    await client.query(backfill);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

// ---------------------------------------------------------------------------------------------
// Fixture writers (old tables only; every id and slug carries the run tag)
// ---------------------------------------------------------------------------------------------

type Base = { unitId: number; warehouseId: string; pusatSbyId: string; channelId: number };

async function base(): Promise<Base> {
  const unit = await client.query<{ id: number }>(
    `INSERT INTO "units" ("slug", "name") VALUES ($1::VARCHAR, $1::VARCHAR) RETURNING "id"`, [next("unit")]);
  const warehouseId = next("wh");
  await client.query(
    `INSERT INTO "warehouses" ("id", "slug", "name", "type", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, 'Gudang Uji', ARRAY['FINISH_GOODS']::"WarehouseType"[], CURRENT_TIMESTAMP)`, [warehouseId]);
  const pusatSbyId = next("sby");
  await client.query(
    `INSERT INTO "warehouses" ("id", "slug", "name", "type", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, 'Pusat SBY', ARRAY['FINISH_GOODS']::"WarehouseType"[], CURRENT_TIMESTAMP)`, [pusatSbyId]);
  const channel = await client.query<{ id: number }>(
    `INSERT INTO "issuance_channels" ("code", "name", "created_by", "updated_at")
     VALUES ($1, $1, 'test', CURRENT_TIMESTAMP) RETURNING "id"`, [next("ch").slice(0, 40)]);
  return { unitId: unit.rows[0]!.id, warehouseId, pusatSbyId, channelId: channel.rows[0]!.id };
}

type FgInput = {
  code: string; slug?: string; name?: string; status?: string; unitId: number | null;
  deleted?: Date | null; categoryId?: number | null; sizeId?: number | null; description?: string | null;
};

async function fg(input: FgInput): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO "finish_goods" ("id", "code", "slug", "name", "status", "unit_id", "category_id", "size_id",
       "description", "updated_at", "deleted_at")
     VALUES ($1, $2, $3, $4, $5::"FGStatus", $6, $7, $8, $9, TIMESTAMP '2026-10-01 08:00:00', $10)`,
    [id, input.code, input.slug ?? next("fg"), input.name ?? `FG ${input.code}`, input.status ?? "ACTIVE",
      input.unitId, input.categoryId ?? null, input.sizeId ?? null, input.description ?? null, input.deleted ?? null],
  );
  return id;
}

type RmInput = {
  barcode: string | null; slug?: string; name?: string; unitId: number | null; pairedFg?: string | null;
  deleted?: Date | null; categoryId?: number | null;
};

async function rm(input: RmInput): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO "raw_materials" ("id", "barcode", "slug", "name", "unit_id", "paired_fg_id", "raw_mat_categories_id",
       "updated_at", "deleted_at")
     VALUES ($1, $2, $3, $4, $5, $6, $7, TIMESTAMP '2026-10-02 08:00:00', $8)`,
    [id, input.barcode, input.slug ?? next("rm"), input.name ?? `RM ${input.barcode}`, input.unitId,
      input.pairedFg ?? null, input.categoryId ?? null, input.deleted ?? null],
  );
  return id;
}

async function fgStock(fgId: string, location: string, period: string, qty: number, condition = "GOOD", qtyBefore = 0) {
  await client.query(
    `INSERT INTO "fg_stocks" ("fg_id", "location_id", "stock_condition", "period_month", "qty", "qty_before", "updated_at")
     VALUES ($1, $2, $3::"StockCondition", $4::DATE, $5, $6, CURRENT_TIMESTAMP)`,
    [fgId, location, condition, period, qty, qtyBefore]);
}

async function rmStock(rmId: string, location: string, period: string, qty: number, condition = "GOOD", qtyBefore = 0) {
  await client.query(
    `INSERT INTO "rm_stocks" ("rm_id", "location_id", "stock_condition", "period_month", "qty", "qty_before", "updated_at")
     VALUES ($1, $2, $3::"StockCondition", $4::DATE, $5, $6, CURRENT_TIMESTAMP)`,
    [rmId, location, condition, period, qty, qtyBefore]);
}

async function fgIssuance(fgId: string, channelId: number, year: number, month: number, qty: number, lockedAt: string | null = null) {
  await client.query(
    `INSERT INTO "fg_issuances" ("fg_id", "channel_id", "year", "month", "qty", "locked_at", "locked_by", "created_by", "updated_at")
     VALUES ($1, $2, $3, $4, $5, $6::TIMESTAMP, CASE WHEN $6::TIMESTAMP IS NULL THEN NULL ELSE 'fg-locker' END, 'test', CURRENT_TIMESTAMP)`,
    [fgId, channelId, year, month, qty, lockedAt]);
}

async function rmIssuance(rmId: string, channelId: number, year: number, month: number, qty: number, lockedAt: string | null = null) {
  await client.query(
    `INSERT INTO "rm_issuances" ("rm_id", "channel_id", "year", "month", "qty", "locked_at", "locked_by", "created_by", "updated_at")
     VALUES ($1, $2, $3, $4, $5, $6::TIMESTAMP, CASE WHEN $6::TIMESTAMP IS NULL THEN NULL ELSE 'rm-locker' END, 'test', CURRENT_TIMESTAMP)`,
    [rmId, channelId, year, month, qty, lockedAt]);
}

async function movement(entityType: "FG" | "RM", entityId: string, location: string, qty: number): Promise<number> {
  const r = await client.query<{ id: number }>(
    `INSERT INTO "stock_movements" ("entity_type", "entity_id", "location_id", "period_month", "type", "qty",
       "qty_before", "qty_after", "reason", "created_by")
     VALUES ($1::"MovementEntityType", $2, $3, DATE '2026-08-01', 'IN', $4, 0, $4, 'test', 'test') RETURNING "id"`,
    [entityType, entityId, location, qty]);
  return r.rows[0]!.id;
}

async function conditionDocument(entityType: "FG" | "RM", entityId: string, location: string): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO "stock_condition_documents" ("id", "slug", "document_number", "operation", "entity_type", "entity_id",
       "location_type", "location_id", "from_condition", "to_condition", "qty", "occurred_on", "reason",
       "posting_group_id", "idempotency_scope", "idempotency_key", "request_hash", "created_by", "updated_at")
     VALUES ($1::UUID, $1::VARCHAR, $2, 'RECLASSIFY', $3::"MovementEntityType", $4, 'WAREHOUSE', $5, 'GOOD', 'REJECT', 1,
       DATE '2026-08-02', 'test', $6, 'test', $7, $8, 'test', CURRENT_TIMESTAMP)`,
    [id, next("doc").slice(-30), entityType, entityId, location, crypto.randomUUID(), crypto.randomUUID(), "0".repeat(64)]);
  return id;
}

async function supplierMaterial(rmId: string): Promise<number> {
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at") VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`S${seq}${process.pid % 1000}`.slice(0, 15), next("sup")]);
  const row = await client.query<{ id: number }>(
    `INSERT INTO "supplier_materials" ("supplier_id", "raw_material_id", "unit_price", "currency", "updated_at")
     VALUES ($1, $2, 100, 'IDR', CURRENT_TIMESTAMP) RETURNING "id"`, [supplier.rows[0]!.id, rmId]);
  return row.rows[0]!.id;
}

async function openPoLine(rmId: string, orderedQty: number): Promise<string> {
  const supplier = await client.query<{ id: number }>(
    `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at") VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
    [`P${seq}${process.pid % 1000}`.slice(0, 15), next("posup")]);
  const poId = next("po");
  await client.query(
    `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
       "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
       "created_by", "updated_by", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0, 'test', 'test', CURRENT_TIMESTAMP)`,
    [poId, supplier.rows[0]!.id]);
  const itemId = crypto.randomUUID();
  await client.query(
    `INSERT INTO "purchase_order_items" ("id", "slug", "po_id", "rm_id", "rm_name_snapshot", "ordered_qty", "unit_price", "updated_at")
     VALUES ($1::TEXT, $1::VARCHAR, $2, $3, 'RM', $4, 100, CURRENT_TIMESTAMP)`, [itemId, poId, rmId, orderedQty]);
  return itemId;
}

async function openProdevMember(fgId: string): Promise<void> {
  const groups: string[] = [];
  for (const key of ["proj", "ref"]) {
    const id = crypto.randomUUID();
    await client.query(
      `INSERT INTO "forecast_groups" ("id", "name", "name_key", "updated_at") VALUES ($1, $2, $2, CURRENT_TIMESTAMP)`,
      [id, next(key)]);
    groups.push(id);
  }
  const projectionId = crypto.randomUUID();
  await client.query(
    `INSERT INTO "prodev_projections" ("id", "forecast_group_id", "reference_group_id", "launch_month", "launch_year",
       "horizon", "status", "created_by", "updated_at")
     VALUES ($1, $2, $3, 1, 2027, 3, 'OPEN', 'test', CURRENT_TIMESTAMP)`, [projectionId, groups[0], groups[1]]);
  await client.query(
    `INSERT INTO "prodev_projection_members" ("fg_id", "projection_id", "reference_fg_id") VALUES ($1::VARCHAR, $2, $1::VARCHAR)`,
    [fgId, projectionId]);
}

/** An FG recipe with one line per [rmId, quantity]. */
async function recipe(fgId: string, lines: Array<[string, number]>): Promise<void> {
  await client.query(
    `INSERT INTO "fg_recipes" ("fg_id", "updated_at") VALUES ($1, CURRENT_TIMESTAMP)`, [fgId]);
  for (const [rmId, quantity] of lines) {
    await client.query(
      `INSERT INTO "fg_recipe_items" ("fg_id", "rm_id", "quantity", "updated_at") VALUES ($1, $2, $3, CURRENT_TIMESTAMP)`,
      [fgId, rmId, quantity]);
  }
}

async function forecastParam(fgId: string): Promise<void> {
  await client.query(
    `INSERT INTO "finish_good_forecast_params" ("fg_id", "updated_at") VALUES ($1, CURRENT_TIMESTAMP)`, [fgId]);
}

async function forecastRow(fgId: string): Promise<void> {
  await client.query(
    `INSERT INTO "forecasts" ("fg_id", "month", "year", "base_forecast", "final_forecast", "forecast_for", "generated_in",
       "updated_at")
     VALUES ($1, 8, 2026, 1, 1, DATE '2026-08-01', DATE '2026-07-01', CURRENT_TIMESTAMP)`, [fgId]);
}

const TRASHED = new Date("2026-09-01T00:00:00Z");
const TRASHED_LATER = new Date("2026-09-15T00:00:00Z");

// ---------------------------------------------------------------------------------------------
// AC7: the full mapping on a seeded old-table dataset, then RC1..RC8
// ---------------------------------------------------------------------------------------------

describe("item master backfill: AC7 mapping and reconciliation RC1..RC8", () => {
  it("maps FG, RM, pairs, KA-0.4MM, categories, stock, issuance, movements, and retargets the children", async () => {
    await inTx(async () => {
      const b = await base();
      const fgCatParfum = (await client.query<{ id: number }>(
        `INSERT INTO "finish_good_categories" ("slug", "name") VALUES ($1, 'Parfum') RETURNING "id"`, [next("fgc")])).rows[0]!.id;
      const fgCatBotol = (await client.query<{ id: number }>(
        `INSERT INTO "finish_good_categories" ("slug", "name") VALUES ($1, 'Botol') RETURNING "id"`, [next("fgc")])).rows[0]!.id;
      const rmCatBotol = (await client.query<{ id: number }>(
        `INSERT INTO "raw_mat_categories" ("slug", "name", "updated_at") VALUES ($1, ' botol ', CURRENT_TIMESTAMP) RETURNING "id"`,
        [next("rmc")])).rows[0]!.id;
      const rmCatKimia = (await client.query<{ id: number }>(
        `INSERT INTO "raw_mat_categories" ("slug", "name", "updated_at") VALUES ($1, 'Kimia', CURRENT_TIMESTAMP) RETURNING "id"`,
        [next("rmc")])).rows[0]!.id;
      const size = (await client.query<{ id: number; size: number }>(
        `INSERT INTO "finish_good_sizes" ("size") VALUES ((SELECT COALESCE(MAX("size"), 0) + 1 FROM "finish_good_sizes"))
         RETURNING "id", "size"`)).rows[0]!;

      // FG-only, live, FAVOURITE → ACTIVE.
      const a = await fg({ code: `${tag}-A`, status: "FAVOURITE", unitId: b.unitId, categoryId: fgCatParfum, sizeId: size.id });
      // Pair P/PR, both live; P is PENDING → ACTIVE; code KTB-GOR is a Q3 key.
      const p = await fg({ code: "KTB-GOR", status: "PENDING", unitId: b.unitId, categoryId: fgCatBotol });
      const pr = await rm({ barcode: "KTB-GOR", unitId: b.unitId, pairedFg: p, categoryId: rmCatBotol });
      // Pair T/TR: FG trashed, RM live → item live, FG role removed; different codes.
      const t = await fg({ code: `${tag}-T`, unitId: b.unitId, deleted: TRASHED });
      const tr = await rm({ barcode: `${tag}-TR`, unitId: b.unitId, pairedFg: t });
      // Pair D/DR: FG live, RM trashed → item live, RM role removed.
      const d = await fg({ code: `${tag}-D`, unitId: b.unitId });
      const dr = await rm({ barcode: `${tag}-D`, unitId: b.unitId, pairedFg: d, deleted: TRASHED });
      // Pair E/ER: both trashed → item trashed at the later date, both roles kept.
      const e = await fg({ code: `${tag}-E`, unitId: b.unitId, deleted: TRASHED });
      const er = await rm({ barcode: `${tag}-E`, unitId: b.unitId, pairedFg: e, deleted: TRASHED_LATER });
      // RM-only live (category Kimia) and RM-only trashed; FG-only trashed.
      const x = await rm({ barcode: `${tag}-X`, unitId: b.unitId, categoryId: rmCatKimia });
      const y = await rm({ barcode: `${tag}-Y`, unitId: null, deleted: TRASHED });
      const z = await fg({ code: `${tag}-Z`, unitId: b.unitId, deleted: TRASHED });
      // KA-0.4MM: FG in Trash with only fg_issuances; RM KA-0.4MM stays (Q2).
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED, sizeId: size.id, categoryId: fgCatParfum,
        description: "salah input" });
      const rmKa = await rm({ barcode: "KA-0.4MM", unitId: b.unitId });

      // Stock.
      await fgStock(a, b.warehouseId, "2026-08-01", 5);
      await fgStock(p, b.pusatSbyId, "2026-08-01", 10, "GOOD", 9);   // Q3 key: FG wins
      await rmStock(pr, b.pusatSbyId, "2026-08-01", 7, "GOOD", 6);   // Q3 key: RM row not migrated
      await rmStock(pr, b.warehouseId, "2026-09-01", 3);             // RM side only
      await fgStock(p, b.warehouseId, "2026-07-01", 0, "GOOD", 0);   // both sides, FG zero → RM row
      await rmStock(pr, b.warehouseId, "2026-07-01", 4, "GOOD", 1);
      await rmStock(x, b.warehouseId, "2026-08-01", 2.5, "HOLD");    // RM-only decimal HOLD
      await rmStock(dr, b.warehouseId, "2026-08-01", 0, "HOLD");     // zero HOLD of a removed RM role
      // Issuance.
      await fgIssuance(a, b.channelId, 2026, 8, 3, "2026-09-01 10:00:00");
      await fgIssuance(p, b.channelId, 2026, 8, 0, "2026-09-01 10:00:00");
      await rmIssuance(pr, b.channelId, 2026, 8, 6, "2026-09-03 10:00:00");   // later lock and nonzero side win
      await fgIssuance(p, b.channelId, 2026, 9, 2, null);
      await rmIssuance(pr, b.channelId, 2026, 9, 0, "2026-10-01 10:00:00");   // FG qty wins, RM lock kept
      await rmIssuance(x, b.channelId, 2026, 8, 1.5);
      await fgIssuance(ka, b.channelId, 2026, 7, 4);
      await fgIssuance(ka, b.channelId, 2026, 8, 5);
      // Movements and a condition document.
      const mA = await movement("FG", a, b.warehouseId, 5);
      const mPr = await movement("RM", pr, b.warehouseId, 3);
      const mX = await movement("RM", x, b.warehouseId, 2.5);
      const docX = await conditionDocument("RM", x, b.warehouseId);
      // Children of the moved FKs: an RM child of a merged pair is remapped to the FG id.
      const smPr = await supplierMaterial(pr);
      const smX = await supplierMaterial(x);

      const oldCounts: Record<string, number> = {};
      for (const table of OLD_TABLES) oldCounts[table] = await count(table);
      const oldMovements = await client.query(`SELECT "id", "entity_type", "entity_id" FROM "stock_movements" ORDER BY "id"`);

      expect(await runBackfill()).toBeNull();
      await client.query(retargetAdd);

      // RC1: items = FG + RM − pairs − 1 (KA-0.4MM).
      const fgCount = oldCounts.finish_goods!;
      const rmCount = oldCounts.raw_materials!;
      const pairs = await count("raw_materials", `"paired_fg_id" IS NOT NULL`);
      expect(fgCount).toBe(7);
      expect(rmCount).toBe(7);
      expect(pairs).toBe(4);
      expect(await count("items")).toBe(fgCount + rmCount - pairs - 1);
      expect(await count("items")).toBe(9);

      // RC2: live items with an active role = live FG / live RM.
      const liveFgRole = await client.query<{ n: string }>(
        `SELECT COUNT(*)::TEXT AS n FROM "items" i JOIN "finish_good_details" d ON d."item_id" = i."id"
         WHERE i."deleted_at" IS NULL AND d."removed_at" IS NULL`);
      expect(Number(liveFgRole.rows[0]!.n)).toBe(await count("finish_goods", `"deleted_at" IS NULL`));
      const liveRmRole = await client.query<{ n: string }>(
        `SELECT COUNT(*)::TEXT AS n FROM "items" i JOIN "raw_material_details" d ON d."item_id" = i."id"
         WHERE i."deleted_at" IS NULL AND d."removed_at" IS NULL`);
      expect(Number(liveRmRole.rows[0]!.n)).toBe(await count("raw_materials", `"deleted_at" IS NULL`));

      // RC3: Σ item_stocks per key = Σ FG + Σ RM − Σ RM rows of the Q3 keys.
      const rc3 = await client.query<{ location_id: string; stock_condition: string; period: string; items: string; old: string }>(
        `WITH old AS (
           SELECT "location_id", "stock_condition", "period_month", SUM("qty") AS q FROM (
             SELECT "location_id", "stock_condition", "period_month", "qty"::NUMERIC AS "qty" FROM "fg_stocks"
             UNION ALL SELECT "location_id", "stock_condition", "period_month", "qty" FROM "rm_stocks"
             UNION ALL SELECT "location_id", "stock_condition", "period_month", -"qty" FROM "rm_stocks"
               WHERE "rm_id" = $1 AND "location_id" = $2 AND "period_month" = DATE '2026-08-01') s
           GROUP BY 1, 2, 3),
         new AS (SELECT "location_id", "stock_condition", "period_month", SUM("qty") AS q FROM "item_stocks" GROUP BY 1, 2, 3)
         SELECT COALESCE(o."location_id", n."location_id") AS location_id,
                COALESCE(o."stock_condition", n."stock_condition")::TEXT AS stock_condition,
                COALESCE(o."period_month", n."period_month")::TEXT AS period,
                COALESCE(n.q, 0)::TEXT AS items, COALESCE(o.q, 0)::TEXT AS old
         FROM old o FULL JOIN new n USING ("location_id", "stock_condition", "period_month")`, [pr, b.pusatSbyId]);
      expect(rc3.rows.length).toBe(5);
      for (const row of rc3.rows) expect(Number(row.items)).toBe(Number(row.old));

      // RC4: Σ item_issuances per channel and month = Σ FG + Σ RM − Σ KA-0.4MM.
      const rc4 = await client.query<{ year: number; month: number; items: string; old: string }>(
        `WITH old AS (
           SELECT "channel_id", "year", "month", SUM(q) AS q FROM (
             SELECT "channel_id", "year", "month", "qty"::NUMERIC AS q FROM "fg_issuances" WHERE "fg_id" <> $1
             UNION ALL SELECT "channel_id", "year", "month", "qty" FROM "rm_issuances") s GROUP BY 1, 2, 3),
         new AS (SELECT "channel_id", "year", "month", SUM("qty") AS q FROM "item_issuances" GROUP BY 1, 2, 3)
         SELECT COALESCE(o."year", n."year") AS year, COALESCE(o."month", n."month") AS month,
                COALESCE(n.q, 0)::TEXT AS items, COALESCE(o.q, 0)::TEXT AS old
         FROM old o FULL JOIN new n USING ("channel_id", "year", "month") ORDER BY 1, 2`, [ka]);
      expect(rc4.rows.map((r) => [r.year, r.month, Number(r.items), Number(r.old)])).toEqual([
        [2026, 8, 10.5, 10.5],
        [2026, 9, 2, 2],
      ]);

      // RC5: legacy refs = FG + RM − 1.
      expect(await count("item_legacy_refs")).toBe(fgCount + rmCount - 1);

      // RC6: no movement or condition document without an item (no row is listed under BF-P7).
      expect(await count("stock_movements", `"item_id" IS NULL`)).toBe(0);
      expect(await count("stock_condition_documents", `"item_id" IS NULL`)).toBe(0);

      // RC7: every child row joins its new target, a role row or items (the FKs were added and
      // validated by the retarget). PO lines (IM15) and supplier prices (IM26) target items with Restrict.
      const fks = await client.query<{ name: string; target: string; action: string }>(
        `SELECT c.conname AS name, t.relname AS target, c.confdeltype::TEXT AS action
         FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
         WHERE c.conname IN ('supplier_materials_raw_material_id_fkey', 'purchase_order_items_rm_id_fkey',
                             'forecasts_fg_id_fkey', 'qc_lots_incoming_item_fkey')
         ORDER BY 1`);
      expect(fks.rows).toEqual([
        { name: "forecasts_fg_id_fkey", target: "finish_good_details", action: "r" },
        { name: "purchase_order_items_rm_id_fkey", target: "items", action: "r" },
        { name: "qc_lots_incoming_item_fkey", target: "qc_incoming_items", action: "r" },
        { name: "supplier_materials_raw_material_id_fkey", target: "items", action: "r" },
      ]);
      const sm = await client.query<{ id: number; raw_material_id: string }>(
        `SELECT "id", "raw_material_id" FROM "supplier_materials" WHERE "id" = ANY($1::INT[]) ORDER BY "id"`, [[smPr, smX]]);
      expect(sm.rows).toEqual([{ id: smPr, raw_material_id: p }, { id: smX, raw_material_id: x }]);

      // RC8: the old tables keep their row counts and their values (K1).
      for (const table of OLD_TABLES) expect(await count(table)).toBe(oldCounts[table]!);
      expect(await count("raw_materials", `"id" = '${pr}' AND "paired_fg_id" = '${p}' AND "barcode" = 'KTB-GOR'`)).toBe(1);

      // Merge matrix: items.
      const items = await client.query<{
        id: string; sku: string; slug: string; status: string; deleted_at: Date | null; unit_id: number | null;
        is_others: boolean; category: string | null;
      }>(
        `SELECT i."id", i."sku", i."slug", i."status"::TEXT AS status, i."deleted_at", i."unit_id", i."is_others",
                c."name" AS category
         FROM "items" i LEFT JOIN "item_categories" c ON c."id" = i."category_id"`);
      const byId = new Map(items.rows.map((row) => [row.id, row]));
      expect([...byId.keys()].sort()).toEqual([a, p, t, d, e, x, y, z, rmKa].sort());
      expect(byId.get(a)).toMatchObject({ sku: `${tag}-A`, status: "ACTIVE", deleted_at: null, category: "Parfum" });
      expect(byId.get(p)).toMatchObject({ sku: "KTB-GOR", status: "ACTIVE", deleted_at: null, category: "Botol" });
      expect(byId.get(t)).toMatchObject({ sku: `${tag}-T`, deleted_at: null });
      expect(byId.get(d)).toMatchObject({ sku: `${tag}-D`, deleted_at: null });
      expect(byId.get(e)!.deleted_at?.toISOString()).toBe(TRASHED_LATER.toISOString());
      expect(byId.get(x)).toMatchObject({ sku: `${tag}-X`, status: "ACTIVE", category: "Kimia" });
      expect(byId.get(y)!.deleted_at?.toISOString()).toBe(TRASHED.toISOString());
      expect(byId.get(z)!.deleted_at?.toISOString()).toBe(TRASHED.toISOString());
      expect(byId.get(rmKa)).toMatchObject({ sku: "KA-0.4MM", deleted_at: null });
      expect(byId.has(ka)).toBe(false);
      expect(byId.has(pr)).toBe(false);

      // Categories: one per name (trimmed, case-insensitive): Parfum, Botol, Kimia.
      expect(await count("item_categories")).toBe(3);

      // Role rows and removed_at.
      const roles = await client.query<{ item_id: string; kind: string; removed_at: Date | null }>(
        `SELECT "item_id", 'FG' AS kind, "removed_at" FROM "finish_good_details"
         UNION ALL SELECT "item_id", 'RM', "removed_at" FROM "raw_material_details"`);
      const role = (id: string, kind: string) => roles.rows.find((r) => r.item_id === id && r.kind === kind);
      expect(role(t, "FG")!.removed_at?.toISOString()).toBe(TRASHED.toISOString());
      expect(role(t, "RM")!.removed_at).toBeNull();
      expect(role(d, "FG")!.removed_at).toBeNull();
      expect(role(d, "RM")!.removed_at?.toISOString()).toBe(TRASHED.toISOString());
      expect(role(e, "FG")!.removed_at).toBeNull();
      expect(role(e, "RM")!.removed_at).toBeNull();
      expect(role(a, "RM")).toBeUndefined();
      expect(role(x, "FG")).toBeUndefined();
      expect(roles.rows.length).toBe(6 + 7);
      const fgDetail = await client.query<{ size_id: number | null }>(
        `SELECT "size_id" FROM "finish_good_details" WHERE "item_id" = $1`, [a]);
      expect(fgDetail.rows[0]!.size_id).toBe(size.id);

      // Legacy refs: R's slug and barcode stay resolvable to the FG id.
      const refs = await client.query<{ source: string; source_code: string; item_id: string }>(
        `SELECT "source"::TEXT AS source, "source_code", "item_id" FROM "item_legacy_refs" WHERE "source_id" = ANY($1::TEXT[])
         ORDER BY "source"`, [[p, pr]]);
      expect(refs.rows).toEqual([
        { source: "FG", source_code: "KTB-GOR", item_id: p },
        { source: "RM", source_code: "KTB-GOR", item_id: p },
      ]);
      expect(await count("item_legacy_refs", `"source_id" = '${ka}'`)).toBe(0);

      // SKU registry: one row per code; a pair's other barcode points to the item; KA-0.4MM is held by
      // the live RM item that carries the same SKU.
      const registry = await client.query<{ sku: string; item_id: string }>(
        `SELECT "sku", "item_id" FROM "item_sku_registry" ORDER BY "sku"`);
      const reg = new Map(registry.rows.map((r) => [r.sku, r.item_id]));
      expect(reg.get(`${tag}-TR`)).toBe(t);
      expect(reg.get(`${tag}-T`)).toBe(t);
      expect(reg.get("KTB-GOR")).toBe(p);
      expect(reg.get("KA-0.4MM")).toBe(rmKa);
      // 6 FG codes + 4 RM barcodes not shared with their pair (TR, X, Y, KA-0.4MM); FG KA-0.4MM adds none.
      expect(registry.rows.length).toBe(10);

      // KA-0.4MM tombstone with the catalog snapshot from finish_goods.
      const tomb = await client.query<{ fg_id: string; sku: string; deleted_at: Date; snapshot: Record<string, unknown> }>(
        `SELECT "fg_id", "sku", "deleted_at", "snapshot" FROM "item_catalog_tombstones"`);
      expect(tomb.rows.length).toBe(1);
      expect(tomb.rows[0]).toMatchObject({ fg_id: ka, sku: "KA-0.4MM" });
      expect(tomb.rows[0]!.deleted_at.toISOString()).toBe(TRASHED.toISOString());
      expect(tomb.rows[0]!.snapshot).toMatchObject({
        code: "KA-0.4MM", name: "FG KA-0.4MM", gender: "UNISEX", status: "ACTIVE", size: size.size,
        category: "Parfum", description: "salah input", is_others: false,
        updated_at: "2026-10-01T08:00:00.000Z", deleted_at: TRASHED.toISOString(),
      });
      expect(Object.keys(tomb.rows[0]!.snapshot).sort()).toEqual([
        "category", "code", "created_at", "deleted_at", "description", "gender", "is_others", "name", "size", "slug",
        "status", "unit", "updated_at",
      ]);

      // item_stocks: Q3 key takes the FG row; a both-sides key takes the nonzero side.
      const stocks = await client.query<{ item_id: string; location_id: string; period: string; cond: string; qty: string; qty_before: string }>(
        `SELECT "item_id", "location_id", "period_month"::TEXT AS period, "stock_condition"::TEXT AS cond,
                "qty"::TEXT, "qty_before"::TEXT FROM "item_stocks" ORDER BY "item_id", "period_month", "location_id"`);
      const pStocks = stocks.rows.filter((r) => r.item_id === p).map((r) => [r.location_id, r.period, r.qty, r.qty_before]);
      expect(pStocks).toEqual([
        [b.warehouseId, "2026-07-01", "4.00", "1.00"],
        [b.pusatSbyId, "2026-08-01", "10.00", "9.00"],
        [b.warehouseId, "2026-09-01", "3.00", "0.00"],
      ]);
      expect(stocks.rows.find((r) => r.item_id === x)).toMatchObject({ cond: "HOLD", qty: "2.50" });

      // item_issuances: nonzero side, later lock.
      const iss = await client.query<{ month: number; qty: string; locked_at: Date | null; locked_by: string | null }>(
        `SELECT "month", "qty"::TEXT, "locked_at", "locked_by" FROM "item_issuances" WHERE "item_id" = $1 ORDER BY "month"`, [p]);
      expect(iss.rows.map((r) => [r.month, r.qty, r.locked_by])).toEqual([[8, "6.00", "rm-locker"], [9, "2.00", "rm-locker"]]);
      expect(await count("item_issuances", `"item_id" = '${ka}'`)).toBe(0);

      // Movements and documents get item_id from the legacy refs; entity_type and entity_id stay.
      const moved = await client.query<{ id: number; item_id: string }>(
        `SELECT "id", "item_id" FROM "stock_movements" ORDER BY "id"`);
      expect(moved.rows).toEqual([{ id: mA, item_id: a }, { id: mPr, item_id: p }, { id: mX, item_id: x }]);
      const after = await client.query(`SELECT "id", "entity_type", "entity_id" FROM "stock_movements" ORDER BY "id"`);
      expect(after.rows).toEqual(oldMovements.rows);
      expect(await count("stock_condition_documents", `"id" = '${docX}' AND "item_id" = '${x}' AND "entity_id" = '${x}'`)).toBe(1);

      // The RM side of pairs T and E maps to the FG id, never to its own id.
      expect(await count("item_legacy_refs", `"source_id" IN ('${tr}', '${er}') AND "item_id" IN ('${t}', '${e}')`)).toBe(2);
    });
  });

  it("keeps the old FG id in the SKU registry for KA-0.4MM when no live item holds that SKU", async () => {
    await inTx(async () => {
      const b = await base();
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED });
      await fgIssuance(ka, b.channelId, 2026, 7, 4);
      expect(await runBackfill()).toBeNull();
      const reg = await client.query<{ item_id: string }>(`SELECT "item_id" FROM "item_sku_registry" WHERE "sku" = 'KA-0.4MM'`);
      expect(reg.rows).toEqual([{ item_id: ka }]);
      expect(await count("items")).toBe(0);
      expect(await count("fg_issuances", `"fg_id" = '${ka}'`)).toBe(1);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// BF-P2 (user decisions 2026-11-15): overlapping pair stock keys merge instead of stopping
// ---------------------------------------------------------------------------------------------

/** RC3 per key: Σ item_stocks = Σ FG + Σ RM − Σ RM rows of the Q3 keys. Returns the keys that differ. */
async function rc3Mismatches(q3RmIds: string[], pusatSbyId: string): Promise<unknown[]> {
  const r = await client.query(
    `WITH old AS (
       SELECT "location_id", "stock_condition", "period_month", SUM(q) AS q FROM (
         SELECT "location_id", "stock_condition", "period_month", "qty"::NUMERIC AS q FROM "fg_stocks"
         UNION ALL SELECT "location_id", "stock_condition", "period_month", "qty" FROM "rm_stocks"
         UNION ALL SELECT "location_id", "stock_condition", "period_month", -"qty" FROM "rm_stocks"
           WHERE "rm_id" = ANY($1::TEXT[]) AND "location_id" = $2 AND "stock_condition" = 'GOOD'
             AND "period_month" = DATE '2026-08-01') s
       GROUP BY 1, 2, 3),
     new AS (SELECT "location_id", "stock_condition", "period_month", SUM("qty") AS q FROM "item_stocks" GROUP BY 1, 2, 3)
     SELECT COALESCE(o."location_id", n."location_id") AS location_id,
            COALESCE(o."stock_condition", n."stock_condition")::TEXT AS stock_condition,
            COALESCE(o."period_month", n."period_month")::TEXT AS period,
            COALESCE(n.q, 0)::TEXT AS items, COALESCE(o.q, 0)::TEXT AS old
     FROM old o FULL JOIN new n USING ("location_id", "stock_condition", "period_month")
     WHERE COALESCE(n.q, 0) <> COALESCE(o.q, 0)`, [q3RmIds, pusatSbyId]);
  return r.rows;
}

/** Runs the backfill and collects its notices that contain `marker` (BF-P2 by default). */
async function runBackfillWithNotices(marker = "BF-P2"): Promise<{ error: string | null; notices: string[] }> {
  const notices: string[] = [];
  const onNotice = (notice: { message?: string }) => {
    if (notice.message?.includes(marker)) notices.push(notice.message);
  };
  client.on("notice", onNotice);
  try {
    return { error: await runBackfill(), notices };
  } finally {
    client.off("notice", onNotice);
  }
}

async function stockOf(itemId: string) {
  const r = await client.query<{ location_id: string; cond: string; period: string; qty: string; qty_before: string }>(
    `SELECT "location_id", "stock_condition"::TEXT AS cond, "period_month"::TEXT AS period, "qty"::TEXT, "qty_before"::TEXT
     FROM "item_stocks" WHERE "item_id" = $1 ORDER BY "period_month", "stock_condition", "location_id"`, [itemId]);
  return r.rows.map((row) => [row.location_id, row.cond, row.period, row.qty, row.qty_before]);
}

describe("item master backfill: BF-P2 merges overlapping pair stock keys", () => {
  it("a Q3 key (A10M-HOL, KTB-OTB at Pusat SBY, GOOD, 2026-08) takes the FG row and lists nothing; RC3 holds", async () => {
    await inTx(async () => {
      const b = await base();
      const a10 = await fg({ code: "A10M-HOL", unitId: b.unitId });
      const a10r = await rm({ barcode: "A10M-HOL", unitId: b.unitId, pairedFg: a10 });
      const otb = await fg({ code: "KTB-OTB", unitId: b.unitId });
      const otbr = await rm({ barcode: "KTB-OTB", unitId: b.unitId, pairedFg: otb });
      await fgStock(a10, b.pusatSbyId, "2026-08-01", 5, "GOOD", 4);
      await rmStock(a10r, b.pusatSbyId, "2026-08-01", 3, "GOOD", 2);
      await fgStock(otb, b.pusatSbyId, "2026-08-01", 8, "GOOD", 8);
      await rmStock(otbr, b.pusatSbyId, "2026-08-01", 1, "GOOD", 1);

      const { error, notices } = await runBackfillWithNotices();
      await client.query(retargetAdd);

      expect(error).toBeNull();
      expect(notices).toEqual([]);
      expect(await stockOf(a10)).toEqual([[b.pusatSbyId, "GOOD", "2026-08-01", "5.00", "4.00"]]);
      expect(await stockOf(otb)).toEqual([[b.pusatSbyId, "GOOD", "2026-08-01", "8.00", "8.00"]]);
      expect(await rc3Mismatches([a10r, otbr], b.pusatSbyId)).toEqual([]);
    });
  });

  it("an unknown overlap is summed (qty and qty_before) and listed once per key; RC3 holds", async () => {
    await inTx(async () => {
      const b = await base();
      // A pair outside the Q3 codes.
      const f = await fg({ code: `${tag}-P2`, unitId: b.unitId });
      const r = await rm({ barcode: `${tag}-P2`, unitId: b.unitId, pairedFg: f });
      await fgStock(f, b.warehouseId, "2026-08-01", 1, "GOOD", 1);
      await rmStock(r, b.warehouseId, "2026-08-01", 2, "GOOD", 3);
      // A Q3 code outside its Q3 location, and a Q3 code at Pusat SBY in another condition.
      const hol = await fg({ code: "KTB-HOL", unitId: b.unitId });
      const holr = await rm({ barcode: "KTB-HOL", unitId: b.unitId, pairedFg: hol });
      await fgStock(hol, b.warehouseId, "2026-08-01", 4);
      await rmStock(holr, b.warehouseId, "2026-08-01", 6);
      const a10 = await fg({ code: "A10M-HOL", unitId: b.unitId });
      const a10r = await rm({ barcode: "A10M-HOL", unitId: b.unitId, pairedFg: a10 });
      await fgStock(a10, b.pusatSbyId, "2026-08-01", 2, "REJECT", 1);
      await rmStock(a10r, b.pusatSbyId, "2026-08-01", 3, "REJECT", 5);
      // One side zero at a key: the nonzero side, not listed.
      await fgStock(f, b.warehouseId, "2026-09-01", 0);
      await rmStock(r, b.warehouseId, "2026-09-01", 7, "GOOD", 2);

      const { error, notices } = await runBackfillWithNotices();
      await client.query(retargetAdd);

      expect(error).toBeNull();
      expect(await stockOf(f)).toEqual([
        [b.warehouseId, "GOOD", "2026-08-01", "3.00", "4.00"],
        [b.warehouseId, "GOOD", "2026-09-01", "7.00", "2.00"],
      ]);
      expect(await stockOf(hol)).toEqual([[b.warehouseId, "GOOD", "2026-08-01", "10.00", "0.00"]]);
      expect(await stockOf(a10)).toEqual([[b.pusatSbyId, "REJECT", "2026-08-01", "5.00", "6.00"]]);

      expect(notices.length).toBe(3);
      const listed = (sku: string) => notices.filter((n) => n.includes(`(${sku})`));
      for (const [id, sku, location, cond, fgQty, rmQty] of [
        [f, `${tag}-P2`, b.warehouseId, "GOOD", "1", "2.00"],
        [hol, "KTB-HOL", b.warehouseId, "GOOD", "4", "6.00"],
        [a10, "A10M-HOL", b.pusatSbyId, "REJECT", "2", "3.00"],
      ] as const) {
        expect(listed(sku).length).toBe(1);
        const notice = listed(sku)[0]!;
        for (const part of [id, location, cond, "2026-08-01", `FG qty ${fgQty}`, `RM qty ${rmQty}`]) {
          expect(notice).toContain(part);
        }
      }
      expect(await rc3Mismatches([], b.pusatSbyId)).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// BF-P4 (user decision 2026-11-15): the KA-0.4MM dummy recipe and forecast parameter are removed
// ---------------------------------------------------------------------------------------------

describe("item master backfill: BF-P4 removes the KA-0.4MM dummy recipe and forecast parameter", () => {
  it("passes with zero stock rows, the 1:1 recipe, and the parameter; deletes the recipe and parameter with a notice each", async () => {
    await inTx(async () => {
      const b = await base();
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED });
      const rmKa = await rm({ barcode: "KA-0.4MM", unitId: b.unitId });
      await fgIssuance(ka, b.channelId, 2026, 7, 4);
      await fgStock(ka, b.warehouseId, "2026-07-01", 0);
      await fgStock(ka, b.pusatSbyId, "2026-08-01", 0, "REJECT");
      await recipe(ka, [[rmKa, 1]]);
      await forecastParam(ka);

      const { error, notices } = await runBackfillWithNotices("BF-P4");
      await client.query(retargetAdd);

      expect(error).toBeNull();
      expect(await count("fg_recipe_items", `"fg_id" = '${ka}'`)).toBe(0);
      expect(await count("fg_recipes", `"fg_id" = '${ka}'`)).toBe(0);
      expect(await count("finish_good_forecast_params", `"fg_id" = '${ka}'`)).toBe(0);
      // Zero stock rows and issuances stay in the old tables (K1).
      expect(await count("fg_stocks", `"fg_id" = '${ka}'`)).toBe(2);
      expect(await count("fg_issuances", `"fg_id" = '${ka}'`)).toBe(1);
      expect(await count("item_catalog_tombstones", `"fg_id" = '${ka}'`)).toBe(1);
      expect(notices.length).toBe(3);
      for (const table of ["fg_recipe_items", "fg_recipes", "finish_good_forecast_params"]) {
        const listed = notices.filter((n) => n.includes(`from ${table}:`));
        expect(listed.length).toBe(1);
        expect(listed[0]).toContain(ka);
      }
    });
  });

  it("lists nothing when KA-0.4MM has no recipe and no parameter", async () => {
    await inTx(async () => {
      const b = await base();
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED });
      await fgIssuance(ka, b.channelId, 2026, 7, 4);

      const { error, notices } = await runBackfillWithNotices("BF-P4");

      expect(error).toBeNull();
      expect(notices).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Purchase receipts: a general receipt has no warehouse (IM25)
// ---------------------------------------------------------------------------------------------

describe("item master tables: purchase_receipts.warehouse_id is nullable (IM25)", () => {
  it("accepts a receipt row with a NULL warehouse_id", async () => {
    await inTx(async () => {
      await client.query(retargetAdd);
      const supplier = await client.query<{ id: number }>(
        `INSERT INTO "suppliers" ("code", "name", "slug", "updated_at") VALUES ($1, $2::VARCHAR, $2::TEXT, CURRENT_TIMESTAMP) RETURNING "id"`,
        [`R${seq}${process.pid % 1000}`.slice(0, 15), next("rcsup")]);
      const poId = next("rcpo");
      await client.query(
        `INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "source", "currency", "exchange_rate", "po_date",
           "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
           "created_by", "updated_by", "updated_at")
         VALUES ($1::TEXT, $1::VARCHAR, $2, 'MANUAL', 'IDR', 1, CURRENT_DATE, 0, 0, 0, 0, 'test', 'test', CURRENT_TIMESTAMP)`,
        [poId, supplier.rows[0]!.id]);
      const receiptId = next("rc");

      await client.query(
        `INSERT INTO "purchase_receipts" ("id", "slug", "receipt_number", "po_id", "warehouse_id", "type", "receipt_date",
           "idempotency_key", "request_hash", "po_version", "created_by")
         VALUES ($1::TEXT, $1::VARCHAR, $2, $3, NULL, 'RECEIPT', CURRENT_DATE, gen_random_uuid(), $4, 1, 'test')`,
        [receiptId, `RC${seq}${process.pid % 1000}`.slice(0, 20), poId, "0".repeat(64)]);

      expect(await count("purchase_receipts", `"id" = '${receiptId}' AND "warehouse_id" IS NULL`)).toBe(1);
      const column = await client.query<{ is_nullable: string }>(
        `SELECT is_nullable FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'purchase_receipts' AND column_name = 'warehouse_id'`);
      expect(column.rows).toEqual([{ is_nullable: "YES" }]);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Preconditions BF-P1..BF-P11: each stop case raises, names the rows, and applies nothing
// ---------------------------------------------------------------------------------------------

/** Seeds through `seed`, runs the backfill, and returns its error message. */
async function stopCase(seed: (b: Base) => Promise<void>): Promise<string | null> {
  let message: string | null = null;
  await inTx(async () => {
    const b = await base();
    await seed(b);
    message = await runBackfill();
  });
  return message;
}

describe("item master backfill: preconditions stop the migration", () => {
  it("BF-P1: an FG code equal to an RM barcode of a row that is not its pair", async () => {
    const message = await stopCase(async (b) => {
      await fg({ code: `${tag}-C1`, unitId: b.unitId });
      await rm({ barcode: `${tag}-C1`, unitId: b.unitId, deleted: TRASHED });
    });
    expect(message).toContain("BF-P1");
    expect(message).toContain(`${tag}-C1`);
  });

  it("BF-P3: a pair with a nonzero FG and RM issuance at one key", async () => {
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-P3`, unitId: b.unitId });
      const r = await rm({ barcode: `${tag}-P3`, unitId: b.unitId, pairedFg: f });
      await fgIssuance(f, b.channelId, 2026, 8, 1);
      await rmIssuance(r, b.channelId, 2026, 8, 2);
    });
    expect(message).toContain("BF-P3");
    expect(message).toContain(`${tag}-P3`);
  });

  it("BF-P4: FG KA-0.4MM is live", async () => {
    const message = await stopCase(async (b) => {
      await fg({ code: "KA-0.4MM", unitId: b.unitId });
    });
    expect(message).toContain("BF-P4");
    expect(message).toContain("KA-0.4MM");
  });

  it("BF-P4: FG KA-0.4MM in Trash has a nonzero stock row", async () => {
    const message = await stopCase(async (b) => {
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED });
      await fgStock(ka, b.warehouseId, "2026-07-01", 0);
      await fgStock(ka, b.warehouseId, "2026-08-01", 1);
    });
    expect(message).toContain("BF-P4");
    expect(message).toContain("1 rows in fg_stocks");
  });

  it("BF-P4: FG KA-0.4MM in Trash has a forecast row", async () => {
    const message = await stopCase(async (b) => {
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED });
      await forecastParam(ka);
      await forecastRow(ka);
    });
    expect(message).toContain("BF-P4");
    expect(message).toContain("forecasts");
    expect(message).not.toContain("finish_good_forecast_params");
  });

  it("BF-P4: the KA-0.4MM recipe has a second line", async () => {
    const message = await stopCase(async (b) => {
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED });
      const rmKa = await rm({ barcode: "KA-0.4MM", unitId: b.unitId });
      const other = await rm({ barcode: `${tag}-R2`, unitId: b.unitId });
      await recipe(ka, [[rmKa, 1], [other, 1]]);
    });
    expect(message).toContain("BF-P4");
    expect(message).toContain("fg_recipe");
  });

  it("BF-P4: the KA-0.4MM recipe line is not RM KA-0.4MM ×1", async () => {
    const message = await stopCase(async (b) => {
      const ka = await fg({ code: "KA-0.4MM", unitId: b.unitId, deleted: TRASHED });
      const rmKa = await rm({ barcode: "KA-0.4MM", unitId: b.unitId });
      await recipe(ka, [[rmKa, 2]]);
    });
    expect(message).toContain("BF-P4");
    expect(message).toContain("fg_recipe");
  });

  it("BF-P5: an RM without a barcode", async () => {
    const message = await stopCase(async (b) => {
      await rm({ barcode: null, slug: `${tag}-nobarcode`, unitId: b.unitId });
    });
    expect(message).toContain("BF-P5");
    expect(message).toContain(`${tag}-nobarcode`);
  });

  it("BF-P5: an FG with a blank name (tab and spaces, L131)", async () => {
    const message = await stopCase(async (b) => {
      await fg({ code: `${tag}-P5`, slug: `${tag}-blankname`, name: " \t ", unitId: b.unitId });
    });
    expect(message).toContain("BF-P5");
    expect(message).toContain(`${tag}-blankname`);
  });

  it("BF-P6: two rows that become separate items share a slug", async () => {
    const message = await stopCase(async (b) => {
      await fg({ code: `${tag}-P6F`, slug: `${tag}-same`, unitId: b.unitId });
      await rm({ barcode: `${tag}-P6R`, slug: `${tag}-same`, unitId: b.unitId });
    });
    expect(message).toContain("BF-P6");
    expect(message).toContain(`${tag}-same`);
  });

  it("BF-P7: a stock movement and a condition document that resolve to no FG or RM", async () => {
    const orphan = crypto.randomUUID();
    const message = await stopCase(async (b) => {
      await movement("RM", orphan, b.warehouseId, 1);
      await conditionDocument("RM", orphan, b.warehouseId);
    });
    expect(message).toContain("BF-P7");
    expect(message).toContain(orphan);
    expect(message).toContain("stock_condition_documents");
  });

  it("BF-P8: a fractional RM balance on an item with an active FG role", async () => {
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-P8`, unitId: b.unitId });
      const r = await rm({ barcode: `${tag}-P8`, unitId: b.unitId, pairedFg: f });
      await rmStock(r, b.warehouseId, "2026-08-01", 1.5);
    });
    expect(message).toContain("BF-P8");
    expect(message).toContain(`${tag}-P8`);
  });

  it("BF-P8: a fractional RM issuance on an item with an active FG role", async () => {
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-P8I`, unitId: b.unitId });
      const r = await rm({ barcode: `${tag}-P8I`, unitId: b.unitId, pairedFg: f });
      await rmIssuance(r, b.channelId, 2026, 8, 0.5);
    });
    expect(message).toContain("BF-P8");
    expect(message).toContain(`${tag}-P8I`);
  });

  it("BF-P8: a HOLD balance on an item whose RM role is removed", async () => {
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-P8H`, unitId: b.unitId });
      const r = await rm({ barcode: `${tag}-P8H`, unitId: b.unitId, pairedFg: f, deleted: TRASHED });
      await rmStock(r, b.warehouseId, "2026-08-01", 2, "HOLD");
    });
    expect(message).toContain("BF-P8");
    expect(message).toContain("HOLD");
  });

  it("BF-P9 (AC12): pair F/R slugs bar/foo and pair G/S slugs foo/baz name both items", async () => {
    let ids: string[] = [];
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-F`, slug: `${tag}-bar`, unitId: b.unitId });
      await rm({ barcode: `${tag}-F`, slug: `${tag}-foo`, unitId: b.unitId, pairedFg: f });
      const g = await fg({ code: `${tag}-G`, slug: `${tag}-foo`, unitId: b.unitId });
      await rm({ barcode: `${tag}-G`, slug: `${tag}-baz`, unitId: b.unitId, pairedFg: g });
      ids = [f, g];
    });
    expect(message).toContain("BF-P9");
    expect(message).toContain(`${tag}-foo`);
    for (const id of ids) expect(message).toContain(id);
  });

  it("BF-P10: an open Prodev member whose item gets an active RM role", async () => {
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-P10`, unitId: b.unitId, status: "NEW_LAUNCHING" });
      await rm({ barcode: `${tag}-P10`, unitId: b.unitId, pairedFg: f });
      await openProdevMember(f);
    });
    expect(message).toContain("BF-P10");
    expect(message).toContain(`${tag}-P10`);
  });

  it("BF-P11: a fractional open PO line on an item with an active FG role", async () => {
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-P11`, unitId: b.unitId });
      const r = await rm({ barcode: `${tag}-P11`, unitId: b.unitId, pairedFg: f });
      await openPoLine(r, 2.5);
    });
    expect(message).toContain("BF-P11");
    expect(message).toContain(`${tag}-P11`);
  });

  it("BF-P12: a suffixed category slug equals the slug of another category", async () => {
    const slug = `${tag}-cx`;
    const message = await stopCase(async () => {
      await client.query(`INSERT INTO "finish_good_categories" ("slug", "name") VALUES ($1, 'Alpha P12')`, [slug]);
      await client.query(
        `INSERT INTO "raw_mat_categories" ("slug", "name", "updated_at") VALUES ($1, 'Beta P12', CURRENT_TIMESTAMP)`, [slug]);
      await client.query(`INSERT INTO "finish_good_categories" ("slug", "name") VALUES ($1, 'Gamma P12')`, [`${slug}-2`]);
    });
    expect(message).toContain("BF-P12");
    expect(message).toContain(`${slug}-2`);
    expect(message).toContain("Beta P12");
    expect(message).toContain("Gamma P12");
  });

  it("passes the same shapes when they are not obligations: whole PO line, closed member, RM-only fraction", async () => {
    const message = await stopCase(async (b) => {
      const f = await fg({ code: `${tag}-OK`, unitId: b.unitId });
      const r = await rm({ barcode: `${tag}-OK`, unitId: b.unitId, pairedFg: f });
      await openPoLine(r, 3);
      const x = await rm({ barcode: `${tag}-OKX`, unitId: b.unitId });
      await openPoLine(x, 2.5);
      await rmStock(x, b.warehouseId, "2026-08-01", 1.25, "HOLD");
      await rmIssuance(x, b.channelId, 2026, 8, 0.75);
      const solo = await fg({ code: `${tag}-OKS`, unitId: b.unitId, status: "NEW_LAUNCHING" });
      await openProdevMember(solo);
    });
    expect(message).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------
// K1 and L014: no migration file drops or renames an old table, column, or index
// ---------------------------------------------------------------------------------------------

describe("item master migrations: no drop of old tables, columns, or indexes (K1, L014)", () => {
  it("file 1 is additive and file 2 writes only new tables and the new item_id columns", async () => {
    const tables = await Bun.file(TABLES_SQL).text();
    // The one relaxation (IM25, additive: it only widens what the column accepts); nothing else drops.
    const relaxed = `ALTER TABLE "purchase_receipts" ALTER COLUMN "warehouse_id" DROP NOT NULL;`;
    expect(tables.split(relaxed).length).toBe(2);
    expect(tables.replace(relaxed, "")).not.toMatch(/\bDROP\b/i);
    expect(tables).not.toMatch(/\bRENAME\b/i);
    for (const check of ["items_sku_check", "items_name_check", "item_stocks_qty_check", "item_issuances_qty_check"]) {
      expect(tables).toContain(`"${check}"`);
    }
    expect(backfill).not.toMatch(/\bDROP\s+(TABLE\s+(?!IF EXISTS "_im_)|COLUMN|INDEX|CONSTRAINT)/i);
    expect(backfill).not.toMatch(/\bRENAME\b/i);
    expect(backfill).not.toMatch(/\bTRUNCATE\b/i);
    // The only deletes: the KA-0.4MM dummy recipe and forecast parameter (BF-P4, user decision 2026-11-15).
    const deletes = [...backfill.matchAll(/\bDELETE\s+FROM\s+("?\w+"?)([^;]*);/gi)].map((m) => [m[1], m[2]!.trim()]);
    expect(deletes.map(([table]) => table)).toEqual(['"fg_recipe_items"', '"fg_recipes"', '"finish_good_forecast_params"']);
    for (const [, where] of deletes) {
      expect(where).toMatch(/^WHERE "fg_id" IN \(SELECT "id" FROM "_im_ka"\)/);
    }
    expect(backfill.match(/\bDELETE\b/gi)?.length).toBe(3);
    // The old tables are read only: no INSERT/UPDATE targets them.
    for (const table of OLD_TABLES) {
      expect(backfill).not.toMatch(new RegExp(`^\\s*(INSERT INTO|UPDATE)\\s+"${table}"`, "im"));
    }
  });

  it("file 3 drops only the 25 moved FKs and the 2 QC chain FKs, and adds each one back by name", async () => {
    const retarget = await Bun.file(RETARGET_SQL).text();
    expect(retarget).not.toMatch(/\bDROP\s+(TABLE|COLUMN|INDEX)\b/i);
    expect(retarget).not.toMatch(/\bRENAME\b/i);
    const dropped = [...retarget.matchAll(/DROP CONSTRAINT "([^"]+)"/g)].map((m) => m[1]).sort();
    const added = [...retarget.matchAll(/ADD CONSTRAINT "([^"]+)"/g)].map((m) => m[1]).sort();
    expect(dropped.length).toBe(27);
    expect(added).toEqual(dropped);
  });

  it("the old tables keep their FKs to finish_goods and raw_materials (frozen K1, K9)", async () => {
    const rows = await client.query<{ name: string; target: string }>(
      `SELECT c.conname AS name, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
       WHERE c.contype = 'f' AND t.relname IN ('finish_goods', 'raw_materials') ORDER BY 1`);
    expect(rows.rows).toEqual([
      { name: "fg_issuances_fg_id_fkey", target: "finish_goods" },
      { name: "fg_stocks_fg_id_fkey", target: "finish_goods" },
      { name: "raw_materials_paired_fg_id_fkey", target: "finish_goods" },
      { name: "rm_issuances_rm_id_fkey", target: "raw_materials" },
      { name: "rm_stocks_rm_id_fkey", target: "raw_materials" },
    ]);
  });
});
