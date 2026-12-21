import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { RESTRICT_SQLSTATES } from "../fixtures/restrict-sqlstates.js";

// bun test --serial src/test/migration/shipment-arrival.migration.test.ts
// Migration 20261211090000_shipment_arrival_note_po_remark (docs/modules/purchase/shipment-arrival/data.md:
// Data migration, BR12, BR16, BR21, AC22). Runs on the real migrated tables (L021). The data SQL of the
// migration file runs against seeded rows inside one transaction that rolls back at the end.
const CHECK_VIOLATION = "23514";
const RAISE_EXCEPTION = "P0001";
const NOTE_CHECK = "purchase_tracking_shipments_note_not_blank";
const VERSION_CHECK = "purchase_tracking_po_remarks_version_positive";
const MIGRATION_SQL = new URL("../../../prisma/migrations/20261211090000_shipment_arrival_note_po_remark/migration.sql", import.meta.url);
const PRECHECK_MARKER = "-- PRECHECK:";
const DDL_MARKER = "-- AlterTable";
const DATA_MARKER = "-- DATA:";
const OLD_TANDAI_TIBA = "2026-12-09";

const client = new Client({ connectionString: env.DATABASE_URL });

const FIXTURE = `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('sam-wh-qc', 'sam-wh-qc', 'QC', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'QC_INCOMING', now()),
    ('sam-wh-rm', 'sam-wh-rm', 'RM', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990201, 'SAM-S', 'Shipment Arrival', 'sam-s', now());
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('sam-po', 'sam-po', 990201, 'sam-wh-rm', 'MANUAL', 'PARTIALLY_RECEIVED', 'IDR', 1, '2026-11-01', 0, 0, 0, 0,
     'a@test.local', 'a@test.local', now());
`;

const HASH = "a".repeat(64);

// A shipment. Every shipment starts with the old `Tandai Tiba` arrival date.
const shipmentSql = (name: string, shippedOn = "2026-11-01"): string => `
  INSERT INTO "purchase_tracking_shipments" ("id", "slug", "po_id", "transport_method", "shipped_on", "arrived_on",
    "created_by", "updated_by", "updated_at")
  VALUES ('sam-sh-${name}', 'sam-sh-${name}', 'sam-po', 'SEA', '${shippedOn}', '${OLD_TANDAI_TIBA}', 'a@test.local', 'a@test.local', now())`;

type IncomingStatus = "AWAITING_RECEIPT" | "QUANTITY_CHECK" | "QUALITY_CHECK" | "INSPECTION_COMPLETED" | "CANCELLED";

// An incoming linked to the shipment. A received status carries a receipt and `received_on`.
const incomingSql = (name: string, status: IncomingStatus, receivedOn: string | null = null, sjDate = "2026-10-29"): string => {
  const received = receivedOn !== null;
  const cancelled = status === "CANCELLED";
  const receipt = received
    ? `INSERT INTO "purchase_receipts" ("id", "slug", "po_id", "po_version", "receipt_number", "receipt_date", "type",
         "warehouse_id", "idempotency_key", "request_hash", "created_by")
       VALUES ('sam-rcpt-${name}', 'sam-rcpt-${name}', 'sam-po', 1, 'RCPT-SAM-${name}', '${receivedOn}', 'RECEIPT', 'sam-wh-rm',
         gen_random_uuid(), '${HASH}', 'a@test.local');`
    : "";
  return `${receipt}
  INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id",
    "delivery_note_number", "delivery_note_date", "delivery_note_document_required", "status", "receipt_id", "received_on", "cancelled_at", "cancel_reason",
    "tracking_shipment_id", "created_by", "created_by_id", "updated_at")
  VALUES (gen_random_uuid(), 'sam-in-${name}', 'SAM-${name}', 'sam-po', 'sam-wh-qc', 'sam-wh-rm',
    ${received ? "'SJ-SAM'" : "NULL"}, ${received ? `'${sjDate}'` : "NULL"}, false, '${status}',
    ${received ? `'sam-rcpt-${name}'` : "NULL"}, ${received ? `'${receivedOn}'` : "NULL"},
    ${cancelled ? "now()" : "NULL"}, ${cancelled ? "'Uji'" : "NULL"}, 'sam-sh-${name}', 'a@test.local', 'actor-1', now())`;
};

const remarkSql = (poId: string, version: number): string => `
  INSERT INTO "purchase_tracking_po_remarks" ("po_id", "remark", "version", "updated_by", "updated_at")
  VALUES ('${poId}', 'Uji', ${version}, 'a@test.local', now())`;

let dataSql = "";
let migrationSql = "";
let savepoint = 0;

type Failure = { code: string | null; constraint: string | null; message: string | null };

// Runs the statements and rolls back to the savepoint. Returns the failure of the first failing statement,
// or null when all statements succeed.
async function attempt(...statements: string[]): Promise<Failure | null> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    for (const statement of statements) await client.query(statement);
    return null;
  } catch (error) {
    const failure = error as { code?: string; constraint?: string; message?: string };
    return { code: failure.code ?? null, constraint: failure.constraint ?? null, message: failure.message ?? null };
  } finally {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
  }
}

// Splits the migration file into statements. A `$$` block counts as one statement.
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inDollar = false;
  for (const line of sql.split("\n")) {
    if (line.trimStart().startsWith("--") && !inDollar) continue;
    current += `${line}\n`;
    if (line.includes("$$")) inDollar = !inDollar;
    if (!inDollar && line.trimEnd().endsWith(";")) {
      statements.push(current.trim());
      current = "";
    }
  }
  if (current.trim() !== "") statements.push(current.trim());
  return statements;
}

const objectExists = async (query: string): Promise<boolean> => (await client.query(query)).rows.length > 0;

// The change row of an old `Tandai Tiba` save: its `after.arrived_on` is the only copy of the old date once the data SQL runs.
const changeSql = (name: string): string => `
  INSERT INTO "purchase_tracking_changes" ("id", "po_id", "target", "target_id", "operation", "idempotency_key",
    "request_hash", "actor_id", "created_by", "before", "after", "response")
  VALUES ('sam-ch-${name}', 'sam-po', 'SHIPMENT', 'sam-sh-${name}', 'UPDATE', gen_random_uuid(), '${HASH}',
    'sam-actor', 'a@test.local', '{"arrived_on": null}'::jsonb, '{"arrived_on": "${OLD_TANDAI_TIBA}"}'::jsonb, '{}'::jsonb)`;

const changeAfter = async (name: string): Promise<unknown> => {
  const rows = (await client.query<{ after: unknown }>(`SELECT "after" FROM "purchase_tracking_changes" WHERE "id" = $1`, [`sam-ch-${name}`])).rows;
  return rows[0]?.after ?? null;
};

const arrivedOn = async (name: string): Promise<string | null> => {
  const rows = (await client.query<{ arrived_on: string | null }>(
    `SELECT to_char("arrived_on", 'YYYY-MM-DD') AS arrived_on FROM "purchase_tracking_shipments" WHERE "id" = $1`,
    [`sam-sh-${name}`],
  )).rows;
  return rows[0]?.arrived_on ?? null;
};

beforeAll(async () => {
  const sql = await readFile(MIGRATION_SQL, "utf8");
  const precheck = sql.indexOf(PRECHECK_MARKER);
  const ddl = sql.indexOf(DDL_MARKER);
  const start = sql.indexOf(DATA_MARKER);
  if (precheck < 0 || ddl < 0 || start < 0) throw new Error("The migration SQL lacks a PRECHECK, DDL, or DATA section");
  migrationSql = sql;
  dataSql = sql.slice(precheck, ddl) + sql.slice(start);
  await client.connect();
  await client.query("BEGIN");
  await client.query(FIXTURE);
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

describe("BR16, AC22: the data steps set arrived_on to the receive date", () => {
  test("a shipment with a received incoming gets arrived_on = received_on; every other shipment gets NULL", async () => {
    const failure = await attempt(
      shipmentSql("quantity"), incomingSql("quantity", "QUANTITY_CHECK", "2026-11-03"),
      shipmentSql("quality"), incomingSql("quality", "QUALITY_CHECK", "2026-11-04"),
      shipmentSql("done"), incomingSql("done", "INSPECTION_COMPLETED", "2026-11-05"),
      shipmentSql("awaiting"), incomingSql("awaiting", "AWAITING_RECEIPT"),
      shipmentSql("cancelled"), incomingSql("cancelled", "CANCELLED"),
      shipmentSql("none"),
    );
    expect(failure).toBeNull();
  });

  test("AC22: the data SQL gives the three received shipments their receive date", async () => {
    await client.query("SAVEPOINT data_run");
    try {
      for (const statement of [
        shipmentSql("quantity"), incomingSql("quantity", "QUANTITY_CHECK", "2026-11-03"),
        shipmentSql("quality"), incomingSql("quality", "QUALITY_CHECK", "2026-11-04"),
        shipmentSql("done"), incomingSql("done", "INSPECTION_COMPLETED", "2026-11-05"),
        shipmentSql("awaiting"), incomingSql("awaiting", "AWAITING_RECEIPT"), changeSql("awaiting"),
        shipmentSql("cancelled"), incomingSql("cancelled", "CANCELLED"),
        shipmentSql("none"),
      ]) await client.query(statement);
      await client.query(dataSql);

      expect(await arrivedOn("quantity")).toBe("2026-11-03");
      expect(await arrivedOn("quality")).toBe("2026-11-04");
      expect(await arrivedOn("done")).toBe("2026-11-05");
      // AC22: the old `Tandai Tiba` date (2026-12-09) is gone from the row; the change history keeps it.
      expect(await arrivedOn("awaiting")).toBeNull();
      expect(await arrivedOn("cancelled")).toBeNull();
      expect(await arrivedOn("none")).toBeNull();
      expect(await changeAfter("awaiting")).toEqual({ arrived_on: OLD_TANDAI_TIBA });
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT data_run");
    }
  });

  test("a receive date before the ship date raises and the deploy stops", async () => {
    const failure = await attempt(
      shipmentSql("early", "2026-11-01"),
      incomingSql("early", "QUANTITY_CHECK", "2026-10-30"),
      dataSql,
    );
    expect(failure).toMatchObject({ code: RAISE_EXCEPTION });
    expect(failure?.message).toContain("receive date before the ship date");
  });
});

describe("BR16: the pre-check runs before every DDL statement", () => {
  test("when the pre-check raises, the note column and the PO remark table do not exist", async () => {
    await client.query("SAVEPOINT precheck_run");
    try {
      // Put the database in its pre-migration shape, then run the file statement by statement (no wrapping transaction).
      await client.query(`DROP TABLE "purchase_tracking_po_remarks"`);
      await client.query(`ALTER TABLE "purchase_tracking_shipments" DROP COLUMN "note"`);
      await client.query(shipmentSql("early", "2026-11-01"));
      await client.query(incomingSql("early", "QUANTITY_CHECK", "2026-10-30"));

      let failure: Failure | null = null;
      for (const statement of splitStatements(migrationSql)) {
        await client.query("SAVEPOINT statement_run");
        try {
          await client.query(statement);
          await client.query("RELEASE SAVEPOINT statement_run");
        } catch (error) {
          const raised = error as { code?: string; message?: string };
          failure = { code: raised.code ?? null, constraint: null, message: raised.message ?? null };
          await client.query("ROLLBACK TO SAVEPOINT statement_run");
          break;
        }
      }

      expect(failure).toMatchObject({ code: RAISE_EXCEPTION });
      expect(await objectExists(`SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_tracking_shipments' AND column_name = 'note'`)).toBe(false);
      expect(await objectExists(`SELECT 1 FROM information_schema.tables WHERE table_name = 'purchase_tracking_po_remarks'`)).toBe(false);
    } finally {
      await client.query("ROLLBACK TO SAVEPOINT precheck_run");
    }
  });
});

describe("BR12: the shipment note CHECK", () => {
  test("refuses a blank note and a note of spaces", async () => {
    for (const note of ["''", "'   '"]) {
      const failure = await attempt(shipmentSql("blank"), `UPDATE "purchase_tracking_shipments" SET "note" = ${note} WHERE "id" = 'sam-sh-blank'`);
      expect(failure).toMatchObject({ code: CHECK_VIOLATION, constraint: NOTE_CHECK });
    }
  });

  test("accepts a NULL note and a text note", async () => {
    expect(await attempt(shipmentSql("note-null"))).toBeNull();
    expect(await attempt(shipmentSql("note-text"), `UPDATE "purchase_tracking_shipments" SET "note" = 'Kapal terlambat' WHERE "id" = 'sam-sh-note-text'`)).toBeNull();
  });

  test("refuses a note longer than 500 characters", async () => {
    const failure = await attempt(shipmentSql("long"), `UPDATE "purchase_tracking_shipments" SET "note" = '${"x".repeat(501)}' WHERE "id" = 'sam-sh-long'`);
    expect(failure).toMatchObject({ code: "22001" });
  });
});

describe("BR21: the PO remark table", () => {
  test("refuses version 0 and accepts version 1", async () => {
    expect(await attempt(remarkSql("sam-po", 0))).toMatchObject({ code: CHECK_VIOLATION, constraint: VERSION_CHECK });
    expect(await attempt(remarkSql("sam-po", 1))).toBeNull();
  });

  test("keeps one remark per PO", async () => {
    const failure = await attempt(remarkSql("sam-po", 1), remarkSql("sam-po", 2));
    expect(failure).toMatchObject({ code: "23505" });
  });

  test("refuses a remark for an unknown PO and refuses to delete a PO that has a remark", async () => {
    expect(await attempt(remarkSql("sam-no-po", 1))).toMatchObject({ code: "23503" });
    const refused = await attempt(remarkSql("sam-po", 1), `DELETE FROM "purchase_orders" WHERE "id" = 'sam-po'`);
    // 23001 (PostgreSQL 18) or 23503 (16); the catalog check below proves the RESTRICT action (L369).
    expect(RESTRICT_SQLSTATES).toContain(refused?.code ?? null);
    expect(refused?.constraint).toBe("purchase_tracking_po_remarks_po_id_fkey");
    const rule = await client.query<{ confdeltype: string }>(
      `SELECT confdeltype FROM pg_constraint
       WHERE conrelid = 'purchase_tracking_po_remarks'::regclass AND conname = 'purchase_tracking_po_remarks_po_id_fkey' AND contype = 'f'`,
    );
    expect(rule.rows.map((row) => row.confdeltype)).toEqual(["r"]);
  });

  test("refuses a remark longer than 1,000 characters", async () => {
    const failure = await attempt(`INSERT INTO "purchase_tracking_po_remarks" ("po_id", "remark", "version", "updated_by", "updated_at")
      VALUES ('sam-po', '${"x".repeat(1001)}', 1, 'a@test.local', now())`);
    expect(failure).toMatchObject({ code: "22001" });
  });
});

describe("BR21: the change journal target REMARK", () => {
  const change = (target: string, operation: string): string => `
    INSERT INTO "purchase_tracking_changes" ("id", "po_id", "target", "target_id", "operation", "idempotency_key", "request_hash",
      "actor_id", "created_by", "after", "response")
    VALUES (gen_random_uuid(), 'sam-po', '${target}', 'sam-po', '${operation}', gen_random_uuid(), '${HASH}', 'actor-1', 'a@test.local',
      '{}'::jsonb, '{}'::jsonb)`;

  test("accepts a REMARK / SET change row", async () => {
    expect(await attempt(change("REMARK", "SET"))).toBeNull();
  });

  test("still refuses an unknown target", async () => {
    expect(await attempt(change("OTHER", "SET"))).toMatchObject({
      code: CHECK_VIOLATION,
      constraint: "purchase_tracking_changes_target_valid",
    });
  });
});
