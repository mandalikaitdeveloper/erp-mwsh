import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/qc-direct-receipt.migration.test.ts
// Checks the migrated schema of 20261210082458_qc_direct_receipt (part B, D13, BR12, BR13).
// Runs on the real migrated tables. One transaction holds the fixture and rolls back at the end.
const CHECK_VIOLATION = "23514";
const FK_VIOLATION = "23503";
const PAIR_CHECK = "qc_incoming_items_destination_pair_check";
const DESTINATION_FK = "qc_incoming_items_destination_warehouse_id_fkey";

const INC_DIRECT = "d2000000-0000-4000-8000-000000000001";
const ITEM_BOTH_NULL = "d2000000-0000-4000-8000-000000000011";

const client = new Client({ connectionString: env.DATABASE_URL });

const FIXTURE = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('dr-wh-qc', 'dr-wh-qc', 'QC DR', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now()),
    ('dr-wh-rm', 'dr-wh-rm', 'RM DR', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now()),
    ('dr-wh-fg', 'dr-wh-fg', 'FG DR', ARRAY['FINISH_GOODS']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990201, 'DR-S', 'Direct Receipt', 'dr-s', now());
  INSERT INTO "raw_materials" ("id", "slug", "name") VALUES ('dr-rm-1', 'dr-rm-1', 'RM DR 1');
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('dr-po', 'dr-po', 990201, 'dr-wh-rm', 'MANUAL', 'ORDERED', 'IDR', 1, '2026-12-01', 0, 0, 0, 0, 'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_order_items" ("id", "slug", "po_id", "rm_id", "rm_name_snapshot", "ordered_qty", "unit_price", "updated_at") VALUES
    ('dr-poi-1', 'dr-poi-1', 'dr-po', 'dr-rm-1', 'RM DR 1', 100, 1, now());
  INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
    "delivery_note_number", "delivery_note_date", "delivery_note_document_required", "created_by", "created_by_id", "updated_at")
  VALUES ('${INC_DIRECT}', 'dr-inc', 'DR-INC-1', 'dr-po', 'dr-wh-qc', NULL, 'SJ-DR-1', '2026-12-02', false, 'a@test.local', 'actor-1', now());
`;

const itemSql = (id: string, destinationWarehouse: string | null, destinationKind: string | null): string => `
  INSERT INTO "qc_incoming_items" ("id", "slug", "incoming_id", "po_id", "po_item_id", "rm_id", "delivery_note_qty",
    "destination_warehouse_id", "destination_kind", "updated_at")
  VALUES ('${id}', 'dr-item-${id.slice(-4)}', '${INC_DIRECT}', 'dr-po', 'dr-poi-1', 'dr-rm-1', 60,
    ${destinationWarehouse ? `'${destinationWarehouse}'` : "NULL"}, ${destinationKind ? `'${destinationKind}'::"QCDestinationKind"` : "NULL"}, now())`;

type Refusal = { code: string | null; constraint: string | null };

let savepoint = 0;
// Runs the statements inside a savepoint and always rolls back to it, so every case starts from the same fixture.
async function attempt(...statements: string[]): Promise<Refusal> {
  const name = `dr_sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    for (const statement of statements) await client.query(statement);
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    return { code: null, constraint: null };
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    const failure = error as { code?: string; constraint?: string };
    return { code: failure.code ?? null, constraint: failure.constraint ?? null };
  }
}

beforeAll(async () => {
  await client.connect();
  await client.query("BEGIN");
  await client.query(FIXTURE);
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

describe("20261210082458_qc_direct_receipt: enum and columns (BR12, BR13)", () => {
  test("QCIncomingCoverageRule has LEGACY, COUNT, and DIRECT in that order", async () => {
    const { rows } = await client.query<{ value: string }>(
      `SELECT unnest(enum_range(NULL::"QCIncomingCoverageRule"))::text AS value`,
    );
    expect(rows.map((row) => row.value)).toEqual(["LEGACY", "COUNT", "DIRECT"]);
  });

  test("qc_incoming_items has nullable destination_warehouse_id (varchar 255) and destination_kind (QCDestinationKind)", async () => {
    const { rows } = await client.query<{ column_name: string; is_nullable: string; data_type: string; udt_name: string }>(
      `SELECT column_name, is_nullable, data_type, udt_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'qc_incoming_items'
         AND column_name IN ('destination_warehouse_id', 'destination_kind') ORDER BY column_name`,
    );
    expect(rows).toEqual([
      { column_name: "destination_kind", is_nullable: "YES", data_type: "USER-DEFINED", udt_name: "QCDestinationKind" },
      { column_name: "destination_warehouse_id", is_nullable: "YES", data_type: "character varying", udt_name: "varchar" },
    ]);
  });
});

describe("20261210082458_qc_direct_receipt: pair CHECK (D13)", () => {
  test("the named CHECK exists on qc_incoming_items", async () => {
    const { rows } = await client.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
       WHERE t.relname = 'qc_incoming_items' AND c.contype = 'c' AND c.conname = $1`,
      [PAIR_CHECK],
    );
    expect(rows.map((row) => row.conname)).toEqual([PAIR_CHECK]);
  });

  test("refuses a row with only destination_warehouse_id set (CHECK, 23514)", async () => {
    const refusal = await attempt(itemSql("d2000000-0000-4000-8000-000000000021", "dr-wh-rm", null));
    expect(refusal).toEqual({ code: CHECK_VIOLATION, constraint: PAIR_CHECK });
  });

  test("refuses a row with only destination_kind set (CHECK, 23514)", async () => {
    const refusal = await attempt(itemSql("d2000000-0000-4000-8000-000000000022", null, "RM"));
    expect(refusal).toEqual({ code: CHECK_VIOLATION, constraint: PAIR_CHECK });
  });

  test("accepts a row with both destination columns null (an old row)", async () => {
    const refusal = await attempt(itemSql(ITEM_BOTH_NULL, null, null));
    expect(refusal).toEqual({ code: null, constraint: null });
  });

  test("accepts a row with both destination columns set", async () => {
    const refusal = await attempt(itemSql("d2000000-0000-4000-8000-000000000023", "dr-wh-rm", "RM"));
    expect(refusal).toEqual({ code: null, constraint: null });
  });
});

describe("20261210082458_qc_direct_receipt: destination FK (D13)", () => {
  test("the FK to warehouses is named and restricts deletes", async () => {
    const { rows } = await client.query<{ confdeltype: string; target: string }>(
      `SELECT c.confdeltype, t.relname AS target FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
       WHERE c.conname = $1`,
      [DESTINATION_FK],
    );
    expect(rows).toEqual([{ confdeltype: "r", target: "warehouses" }]);
  });

  test("refuses an unknown destination warehouse id (FK, 23503)", async () => {
    const refusal = await attempt(itemSql("d2000000-0000-4000-8000-000000000031", "dr-no-such-warehouse", "RM"));
    expect(refusal).toEqual({ code: FK_VIOLATION, constraint: DESTINATION_FK });
  });

  test("accepts a known FG warehouse as destination with kind FG", async () => {
    const refusal = await attempt(itemSql("d2000000-0000-4000-8000-000000000032", "dr-wh-fg", "FG"));
    expect(refusal).toEqual({ code: null, constraint: null });
  });
});
