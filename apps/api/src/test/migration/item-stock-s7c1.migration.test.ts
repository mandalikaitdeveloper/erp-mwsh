import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/item-stock-s7c1.migration.test.ts
// Covers 20261204050731_item_stock_s7c1_transfer (transfer data.md and item-stock data.md → S7c1).
// Runs on the real migrated tables inside one transaction that rolls back (L021). The target must be a `_test` database.
const MIGRATION_PATH = new URL("../../../prisma/migrations/20261204050731_item_stock_s7c1_transfer/migration.sql", import.meta.url);
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("item-stock S7c1 migration test needs a _test database");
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
  const unit = await client.query<{ id: number }>(`INSERT INTO "units" ("slug","name") VALUES ('s7c1-unit','S7c1 Unit') RETURNING id`);
  const size = await client.query<{ id: number }>(`INSERT INTO "finish_good_sizes" ("size") VALUES (987655) RETURNING id`);
  const category = await client.query<{ id: number }>(`INSERT INTO "item_categories" ("slug","name") VALUES ('s7c1-cat','S7c1 Cat') RETURNING id`);
  const fg = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","size_id","gender","updated_at")
     VALUES (gen_random_uuid()::text,'S7C1-FG','FG','Fg',$1,$2,$3,'UNISEX'::"GENDER",now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id, size.rows[0]!.id],
  );
  const rm = await client.query<{ id: string }>(
    `INSERT INTO "items" ("id","sku","type","name","category_id","unit_id","is_others","updated_at")
     VALUES (gen_random_uuid()::text,'S7C1-RM','RM','Rm',$1,$2,true,now()) RETURNING id`,
    [category.rows[0]!.id, unit.rows[0]!.id],
  );
  const source = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,'s7c1-src','S7c1 Src',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
  );
  const destination = await client.query<{ id: string }>(
    `INSERT INTO "warehouses" ("id","slug","name","type","updated_at")
     VALUES (gen_random_uuid()::text,'s7c1-dst','S7c1 Dst',ARRAY['FINISH_GOODS']::"WarehouseType"[],now()) RETURNING id`,
  );
  const legacyRm = await client.query<{ id: string }>(`INSERT INTO "raw_materials" ("id","slug","name") VALUES ($1,$2,'Bahan lama') RETURNING id`, [
    randomUUID(),
    `s7c1-legacy-${randomUUID()}`,
  ]);
  return { fg: fg.rows[0]!.id, rm: rm.rows[0]!.id, source: source.rows[0]!.id, destination: destination.rows[0]!.id, legacyRm: legacyRm.rows[0]!.id };
}

type Fixtures = Awaited<ReturnType<typeof fixtures>>;

// A header inserted without stock_domain is the pre-S7c1 insert shape: it must read LEGACY.
async function insertHeader(f: Fixtures, domain?: "LEGACY" | "ITEM"): Promise<string> {
  const id = randomUUID();
  const number = `S7C1-${id.slice(0, 8)}`;
  if (domain === undefined) {
    await client.query(
      `INSERT INTO "stock_transfers" ("id","slug","document_number","entity_type","source_warehouse_id","destination_warehouse_id","created_by_id","created_by","updated_at")
       VALUES ($1,$2,$2,'FG',$3,$4,'u-1','Pembuat',now())`,
      [id, number, f.source, f.destination],
    );
  } else {
    await client.query(
      `INSERT INTO "stock_transfers" ("id","slug","document_number","entity_type","stock_domain","source_warehouse_id","destination_warehouse_id","created_by_id","created_by","updated_at")
       VALUES ($1,$2,$2,'FG',$3::"StockDomain",$4,$5,'u-1','Pembuat',now())`,
      [id, number, domain, f.source, f.destination],
    );
  }
  return id;
}

interface LineInput {
  transferId: string;
  domain?: "LEGACY" | "ITEM";
  rmId?: string | null;
  fgId?: string | null;
  itemId?: string | null;
  itemType?: "FG" | "RM" | null;
  condition?: string;
  reserved?: number | string;
  requested?: number | string;
}

function insertLine(v: LineInput) {
  return client.query(
    `INSERT INTO "stock_transfer_items"
       ("id","transfer_id","stock_domain","rm_id","fg_id","item_id","item_type","stock_condition","requested_qty","reserved_qty","updated_at")
     VALUES (gen_random_uuid(),$1,$2::"StockDomain",$3,$4,$5,$6::"ItemType",$7::"StockCondition",$8,$9,now())`,
    [v.transferId, v.domain ?? "ITEM", v.rmId ?? null, v.fgId ?? null, v.itemId ?? null, v.itemType ?? null, v.condition ?? "GOOD", v.requested ?? 10, v.reserved ?? 0],
  );
}

function itemLine(f: Fixtures, transferId: string, over: Partial<LineInput> = {}): LineInput {
  return { transferId, domain: "ITEM", itemId: f.fg, itemType: "FG", ...over };
}

function legacyLine(f: Fixtures, transferId: string, over: Partial<LineInput> = {}): LineInput {
  return { transferId, domain: "LEGACY", rmId: f.legacyRm, ...over };
}

describe("S7c1 migration: every pre-existing row reads as LEGACY (BR49, AC100)", () => {
  test("a header and a line written with the old insert shape read LEGACY with no item and no reservation", async () => {
    const f = await fixtures();
    const transferId = await insertHeader(f);
    await client.query(
      `INSERT INTO "stock_transfer_items" ("id","transfer_id","rm_id","stock_condition","requested_qty","updated_at")
       VALUES (gen_random_uuid(),$1,$2,'GOOD',10,now())`,
      [transferId, f.legacyRm],
    );
    const header = await client.query(`SELECT "stock_domain"::text FROM "stock_transfers" WHERE "id" = $1`, [transferId]);
    const line = await client.query(
      `SELECT "stock_domain"::text, "item_id", "item_type"::text, "reserved_qty"::text FROM "stock_transfer_items" WHERE "transfer_id" = $1`,
      [transferId],
    );
    expect(header.rows).toEqual([{ stock_domain: "LEGACY" }]);
    expect(line.rows).toEqual([{ stock_domain: "LEGACY", item_id: null, item_type: null, reserved_qty: "0.00" }]);
  });

  test("the domain columns default to LEGACY and the reservation columns default to 0", async () => {
    const { rows } = await client.query<{ table_name: string; column_name: string; column_default: string }>(
      `SELECT table_name, column_name, column_default FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name IN ('stock_domain', 'reserved_qty')
         AND table_name IN ('stock_transfers', 'stock_transfer_items', 'item_stock_balances')
       ORDER BY table_name, column_name`,
    );
    expect(rows).toEqual([
      { table_name: "item_stock_balances", column_name: "reserved_qty", column_default: "0" },
      { table_name: "stock_transfer_items", column_name: "reserved_qty", column_default: "0" },
      { table_name: "stock_transfer_items", column_name: "stock_domain", column_default: "'LEGACY'::\"StockDomain\"" },
      { table_name: "stock_transfers", column_name: "stock_domain", column_default: "'LEGACY'::\"StockDomain\"" },
    ]);
  });

  test("no existing header or line of this database reads ITEM", async () => {
    const { rows } = await client.query<{ items: string }>(
      `SELECT (SELECT count(*) FROM "stock_transfers" WHERE "stock_domain" <> 'LEGACY')
            + (SELECT count(*) FROM "stock_transfer_items" WHERE "stock_domain" <> 'LEGACY') AS items`,
    );
    expect(rows[0]!.items).toBe("0");
  });
});

describe("S7c1 migration: stock_transfer_items_identity_check (L261)", () => {
  test("accepts a valid LEGACY RM line, a valid LEGACY FG line, and a valid ITEM line", async () => {
    const f = await fixtures();
    const legacy = await insertHeader(f, "LEGACY");
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(legacyLine(f, legacy)))).toBe("");
    expect(await refused(() => insertLine(itemLine(f, item, { reserved: 4 })))).toBe("");
  });

  test("an ITEM line that also names rm_id or fg_id is refused", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, item, { rmId: f.legacyRm })))).toContain("stock_transfer_items_identity_check");
    expect(await refused(() => insertLine(itemLine(f, item, { fgId: randomUUID() })))).toContain("stock_transfer_items_identity_check");
  });

  test("an ITEM line without item_id or without item_type is refused", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: null, itemType: null })))).toContain("stock_transfer_items_identity_check");
    expect(await refused(() => insertLine(itemLine(f, item, { itemType: null })))).toContain("stock_transfer_items_identity_check");
  });

  test("a LEGACY line that names an item, names neither rm_id nor fg_id, or names both is refused", async () => {
    const f = await fixtures();
    const legacy = await insertHeader(f, "LEGACY");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { itemId: f.fg, itemType: "FG" })))).toContain("stock_transfer_items_identity_check");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { itemType: "FG" })))).toContain("stock_transfer_items_identity_check");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { rmId: null })))).toContain("stock_transfer_items_identity_check");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { fgId: randomUUID() })))).toContain("stock_transfer_items_identity_check");
  });

  test("the old stock_transfer_items_entity_check no longer exists", async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'stock_transfer_items'::regclass AND contype = 'c' ORDER BY conname`,
    );
    const names = rows.map((r) => r.conname);
    expect(names).not.toContain("stock_transfer_items_entity_check");
    expect(names).toEqual(
      expect.arrayContaining([
        "stock_transfer_items_identity_check",
        "stock_transfer_items_reserved_check",
        "stock_transfer_items_item_condition_check",
        "stock_transfer_items_reserved_fg_whole_check",
        "stock_transfer_items_condition_check",
        "stock_transfer_items_requested_qty_positive_check",
        "stock_transfer_items_counters_nonnegative_check",
      ]),
    );
  });
});

describe("S7c1 migration: reservation and condition CHECKs on the line (BR50)", () => {
  test("a reservation above 0 on a LEGACY line is refused by the reserved CHECK", async () => {
    const f = await fixtures();
    const legacy = await insertHeader(f, "LEGACY");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { reserved: 3 })))).toContain("stock_transfer_items_reserved_check");
  });

  test("a negative reservation on an ITEM line is refused by the reserved CHECK", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, item, { reserved: -1 })))).toContain("stock_transfer_items_reserved_check");
  });

  // S7e (migration 2) allows FG REJECT on an ITEM line. This test uses an RM item, which S7e still refuses (item_condition_check).
  test("REJECT on an RM ITEM line is refused by item_condition_check, and on a LEGACY line with a reservation by reserved_check", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    const legacy = await insertHeader(f, "LEGACY");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM", condition: "REJECT" })))).toContain(
      "stock_transfer_items_item_condition_check",
    );
    expect(await refused(() => insertLine(legacyLine(f, legacy, { condition: "REJECT", reserved: 2 })))).toContain("stock_transfer_items_reserved_check");
  });

  test("HOLD stays refused by the existing condition CHECK; a LEGACY REJECT line without a reservation stays accepted", async () => {
    const f = await fixtures();
    const legacy = await insertHeader(f, "LEGACY");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { condition: "HOLD" })))).toContain("stock_transfer_items_condition_check");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { condition: "REJECT" })))).toBe("");
  });

  test("an FG reservation with a fraction is refused; an RM reservation with a fraction is accepted", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, item, { reserved: "1.50" })))).toContain("stock_transfer_items_reserved_fg_whole_check");
    expect(await refused(() => insertLine(itemLine(f, item, { reserved: 2 })))).toBe("");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "RM", reserved: "1.50" })))).toBe("");
  });
});

// T14 F4: 20261204074143_item_stock_s7c1_reserved_le_requested adds stock_transfer_items_reserved_le_requested_check.
describe("T14 F4: stock_transfer_items_reserved_le_requested_check", () => {
  test("no line of this database reserves more than it requests", async () => {
    const { rows } = await client.query<{ total: string }>(`SELECT count(*)::text AS total FROM "stock_transfer_items" WHERE "reserved_qty" > "requested_qty"`);
    expect(rows[0]!.total).toBe("0");
  });

  test("a reservation above the requested quantity is refused; equal, below, and 0 are accepted", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, item, { requested: 5, reserved: 6 })))).toContain("stock_transfer_items_reserved_le_requested_check");
    expect(await refused(() => insertLine(itemLine(f, item, { requested: 5, reserved: 5 })))).toBe("");
    const second = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, second, { requested: 5, reserved: 0 })))).toBe("");
  });

  test("an update that raises reserved_qty above requested_qty is refused", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    await insertLine(itemLine(f, item, { requested: 5, reserved: 5 }));
    expect(await refused(() => client.query(`UPDATE "stock_transfer_items" SET "reserved_qty" = 6 WHERE "transfer_id" = $1`, [item]))).toContain(
      "stock_transfer_items_reserved_le_requested_check",
    );
  });

  test("the CHECK is listed among the constraints of the line", async () => {
    const { rows } = await client.query<{ conname: string }>(`SELECT conname FROM pg_constraint WHERE conrelid = 'stock_transfer_items'::regclass AND contype = 'c'`);
    expect(rows.map((row) => row.conname)).toContain("stock_transfer_items_reserved_le_requested_check");
  });
});

describe("S7c1 migration: keys of the line (BR49)", () => {
  test("the line has the domain of its header: an ITEM line under a LEGACY header, and the reverse, is refused", async () => {
    const f = await fixtures();
    const legacy = await insertHeader(f, "LEGACY");
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, legacy)))).toContain("stock_transfer_items_transfer_id_stock_domain_fkey");
    expect(await refused(() => insertLine(legacyLine(f, item)))).toContain("stock_transfer_items_transfer_id_stock_domain_fkey");
  });

  test("the item_type of a line must equal items.type", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.rm, itemType: "FG" })))).toContain("stock_transfer_items_item_id_item_type_fkey");
    expect(await refused(() => insertLine(itemLine(f, item, { itemId: f.fg, itemType: "RM" })))).toContain("stock_transfer_items_item_id_item_type_fkey");
  });

  test("a second ITEM line for the same item and condition is refused; LEGACY lines with a null item_id do not collide", async () => {
    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    await insertLine(itemLine(f, item));
    expect(await refused(() => insertLine(itemLine(f, item)))).toContain("stock_transfer_items_transfer_id_item_id_stock_condition_key");

    const legacy = await insertHeader(f, "LEGACY");
    const otherRm = await client.query<{ id: string }>(`INSERT INTO "raw_materials" ("id","slug","name") VALUES ($1,$2,'Bahan lama 2') RETURNING id`, [
      randomUUID(),
      `s7c1-legacy-${randomUUID()}`,
    ]);
    expect(await refused(() => insertLine(legacyLine(f, legacy)))).toBe("");
    expect(await refused(() => insertLine(legacyLine(f, legacy, { rmId: otherRm.rows[0]!.id })))).toBe("");
  });

  test("the composite keys use ON DELETE RESTRICT and ON UPDATE RESTRICT, and Restrict refuses the delete of an item or a header with a line", async () => {
    const rows = await client.query<{ conname: string; confdeltype: string; confupdtype: string }>(
      `SELECT conname, confdeltype, confupdtype FROM pg_constraint
       WHERE conname IN ('stock_transfer_items_transfer_id_stock_domain_fkey', 'stock_transfer_items_item_id_item_type_fkey', 'item_stock_movements_stock_transfer_id_fkey')
       ORDER BY conname`,
    );
    expect(rows.rows).toEqual([
      { conname: "item_stock_movements_stock_transfer_id_fkey", confdeltype: "r", confupdtype: "r" },
      { conname: "stock_transfer_items_item_id_item_type_fkey", confdeltype: "r", confupdtype: "r" },
      { conname: "stock_transfer_items_transfer_id_stock_domain_fkey", confdeltype: "r", confupdtype: "r" },
    ]);

    const f = await fixtures();
    const item = await insertHeader(f, "ITEM");
    await insertLine(itemLine(f, item));
    expect(await refused(() => client.query(`DELETE FROM "items" WHERE "id" = $1`, [f.fg]))).toContain("stock_transfer_items_item_id_item_type_fkey");
    expect(await refused(() => client.query(`DELETE FROM "stock_transfers" WHERE "id" = $1`, [item]))).toContain("stock_transfer_items_transfer_id_stock_domain_fkey");
  });
});

describe("S7c1 migration: item stock balance reservation CHECKs (item-stock data.md → S7c1)", () => {
  function insertBalance(f: Fixtures, v: { itemId: string; itemType: "FG" | "RM"; qty: number | string; reserved: number | string; condition?: string }) {
    return client.query(
      `INSERT INTO "item_stock_balances" ("item_id","item_type","warehouse_id","stock_condition","qty","reserved_qty","updated_at")
       VALUES ($1,$2::"ItemType",$3,$4::"StockCondition",$5,$6,now())`,
      [v.itemId, v.itemType, f.source, v.condition ?? "GOOD", v.qty, v.reserved],
    );
  }

  test("accepts a GOOD reservation, a zero reservation on REJECT, and a shortage (reserved above qty)", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 10, reserved: 4 }))).toBe("");
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 3, reserved: 0, condition: "REJECT" }))).toBe("");
    expect(await refused(() => insertBalance(f, { itemId: f.rm, itemType: "RM", qty: "1.00", reserved: "2.50" }))).toBe("");
  });

  test("a negative reservation is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.rm, itemType: "RM", qty: 5, reserved: "-0.01" }))).toContain("item_stock_balances_reserved_qty_check");
  });

  // S7e (migration 2, ADR 0027 D5) moves REJECT into the reserved set. This test now asserts HOLD is refused by item_stock_balances_reserved_condition_check.
  test("a reservation on a REJECT balance is accepted by S7e; a reservation on a HOLD balance is refused", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 5, reserved: 1, condition: "REJECT" }))).toBe("");
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 5, reserved: 1, condition: "HOLD" }))).toContain(
      "item_stock_balances_reserved_condition_check",
    );
  });

  test("an FG reservation with a fraction is refused; an RM reservation with a fraction is accepted", async () => {
    const f = await fixtures();
    expect(await refused(() => insertBalance(f, { itemId: f.fg, itemType: "FG", qty: 5, reserved: "1.50" }))).toContain("item_stock_balances_reserved_fg_whole_check");
    expect(await refused(() => insertBalance(f, { itemId: f.rm, itemType: "RM", qty: 5, reserved: "1.50" }))).toBe("");
  });
});

describe("S7c1 migration: item stock movement link to the transfer", () => {
  async function insertDocument(f: Fixtures): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO "item_stock_condition_documents"
         ("id","slug","document_number","status","operation","item_id","item_type","warehouse_id","from_condition","to_condition",
          "qty","occurred_on","reason","idempotency_scope","idempotency_key","request_hash","created_by","updated_at")
       VALUES (gen_random_uuid(), gen_random_uuid()::text, $1, 'POSTED', 'RECLASSIFY', $2, 'FG', $3, 'GOOD', 'REJECT',
          1, '2026-12-04', 'uji', 'ITEM_STOCK_REJECT', gen_random_uuid(), repeat('a', 64), 's7c1@test.local', now())
       RETURNING id`,
      [`S7C1-D-${randomUUID().slice(0, 8)}`, f.fg, f.source],
    );
    return rows[0]!.id;
  }

  function insertMovement(f: Fixtures, v: { postingGroup: string; documentId?: string | null; transferId?: string | null }) {
    return client.query(
      `INSERT INTO "item_stock_movements"
         ("item_id","item_type","warehouse_id","stock_condition","movement_type","qty","qty_before","qty_after","reason","actor",
          "posting_group_id","condition_document_id","stock_transfer_id")
       VALUES ($1,'FG',$2,'GOOD','OUT',1,5,4,'Kirim','s7c1@test.local',$3::uuid,$4::uuid,$5::uuid)`,
      [f.fg, f.source, v.postingGroup, v.documentId ?? null, v.transferId ?? null],
    );
  }

  test("a movement names a transfer, or a document, or neither; never both", async () => {
    const f = await fixtures();
    const transferId = await insertHeader(f, "ITEM");
    const documentId = await insertDocument(f);
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), transferId }))).toBe("");
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID() }))).toBe("");
    // The document movement shares its posting group (item_stock_movements_document_group_check).
    expect(await refused(() => insertMovement(f, { postingGroup: documentId, documentId }))).toBe("");
    // S7c2 replaces item_stock_movements_transfer_document_check with item_stock_movements_one_document_check (at most one of three links).
    expect(await refused(() => insertMovement(f, { postingGroup: documentId, documentId, transferId }))).toContain("item_stock_movements_one_document_check");
  });

  test("a movement that names a transfer that does not exist is refused; Restrict refuses the delete of a transfer with a movement", async () => {
    const f = await fixtures();
    expect(await refused(() => insertMovement(f, { postingGroup: randomUUID(), transferId: randomUUID() }))).toContain("item_stock_movements_stock_transfer_id_fkey");
    const transferId = await insertHeader(f, "ITEM");
    await insertMovement(f, { postingGroup: randomUUID(), transferId });
    expect(await refused(() => client.query(`DELETE FROM "stock_transfers" WHERE "id" = $1`, [transferId]))).toContain("item_stock_movements_stock_transfer_id_fkey");
  });
});

describe("S7c1 migration: event details and kept objects", () => {
  test("stock_transfer_events.details is a nullable jsonb column", async () => {
    const { rows } = await client.query<{ data_type: string; is_nullable: string }>(
      `SELECT data_type, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'stock_transfer_events' AND column_name = 'details'`,
    );
    expect(rows).toEqual([{ data_type: "jsonb", is_nullable: "YES" }]);
  });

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
    expect(rows.map((r) => r.indexname)).toEqual([
      "prqc_reject_replace_one_per_followup",
      "prqc_reject_replace_reversal_one_per_followup",
      "stock_opnames_one_active_per_warehouse",
    ]);
  });

  test("the migration drops no table and no column", async () => {
    const sql = await Bun.file(MIGRATION_PATH).text();
    expect(sql).not.toMatch(/\bDROP TABLE\b/i);
    expect(sql).not.toMatch(/\bDROP COLUMN\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/\bDELETE FROM\b/i);
  });
});
