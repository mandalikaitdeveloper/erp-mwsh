import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { env } from "../../config/env.js";

// bun test --serial src/test/migration/tracking-days.migration.test.ts
// Migration 20261211190000_tracking_days (docs/modules/purchase/termin-tracking/data.md: Slices S2 and S3,
// BR17, BR19, BR26, BR27, AC23, AC32, L546, L548). Runs on the real migrated tables (L021). The fixture rows
// start with null days (the legacy shape), the backfill SQL of the migration file runs on them, and every
// UPDATE must still pass every CHECK. Everything runs in one transaction that rolls back at the end.
const CHECK_VIOLATION = "23514";
const MIGRATION_SQL = new URL("../../../prisma/migrations/20261211190000_tracking_days/migration.sql", import.meta.url);
const BACKFILL_START = "-- Backfill BR19";
const BACKFILL_END = "-- CHECK constraints";
const HASH = "a".repeat(64);

const client = new Client({ connectionString: env.DATABASE_URL });

type Dates = readonly [string | null, string | null];

// Legacy production shapes (data.md backfill policy). The negative gap cannot exist: planned_dates_coherent forbids it.
const PRODUCTION_CASES: Record<string, { dates: Dates; days: number | null }> = {
  "ac23": { dates: ["2027-01-01", "2027-01-31"], days: 30 },
  "gap-1": { dates: ["2027-01-01", "2027-01-02"], days: 1 },
  "gap-999": { dates: ["2027-01-01", "2029-09-26"], days: 999 },
  "gap-0": { dates: ["2027-01-01", "2027-01-01"], days: null },
  "gap-1000": { dates: ["2027-01-01", "2029-09-27"], days: null },
  "start-only": { dates: ["2027-01-01", null], days: null },
  "finish-only": { dates: [null, "2027-01-31"], days: null },
  "no-dates": { dates: [null, null], days: null },
};

// Legacy shipment shapes. No CHECK guards eta_date >= shipped_on, so the negative gap exists.
const SHIPMENT_CASES: Record<string, { dates: Dates; days: number | null }> = {
  "ac32": { dates: ["2027-01-01", "2027-01-11"], days: 10 },
  "gap-0": { dates: ["2027-01-01", "2027-01-01"], days: 0 },
  "gap-365": { dates: ["2027-01-01", "2028-01-01"], days: 365 },
  "gap-366": { dates: ["2027-01-01", "2028-01-02"], days: null },
  "negative": { dates: ["2027-01-11", "2027-01-01"], days: null },
  "ship-only": { dates: ["2027-01-01", null], days: null },
  "eta-only": { dates: [null, "2027-01-11"], days: null },
  "no-dates": { dates: [null, null], days: null },
};

const lit = (value: string | null): string => (value === null ? "NULL" : `'${value}'`);
const itemId = (name: string): string => `td-poi-${name}`;

function fixture(): string {
  const rms = Object.keys(PRODUCTION_CASES).map((name) => `('td-rm-${name}', 'td-rm-${name}', 'RM')`).join(",\n    ");
  const items = Object.keys(PRODUCTION_CASES)
    .map((name) => `('${itemId(name)}', '${itemId(name)}', 'td-po', 'td-rm-${name}', 'RM', 100, 1, now())`)
    .join(",\n    ");
  const productions = Object.entries(PRODUCTION_CASES)
    .map(([name, c]) => `('td-prod-${name}', 'td-po', '${itemId(name)}', ${lit(c.dates[0])}, ${lit(c.dates[1])}, 'a@test.local', 'a@test.local', now())`)
    .join(",\n    ");
  const shipments = Object.entries(SHIPMENT_CASES)
    .map(([name, c]) => `('td-sh-${name}', 'td-sh-${name}', 'td-po', 'SEA', ${lit(c.dates[0])}, ${lit(c.dates[1])}, 'a@test.local', 'a@test.local', now())`)
    .join(",\n    ");
  return `
  INSERT INTO "warehouses" ("id", "slug", "name", "type", "stock_role", "updated_at") VALUES
    ('td-wh', 'td-wh', 'RM', ARRAY['RAW_MATERIAL']::"WarehouseType"[], 'STANDARD', now());
  INSERT INTO "suppliers" ("id", "code", "name", "slug", "updated_at") VALUES (990301, 'TD-S', 'Tracking Days', 'td-s', now());
  INSERT INTO "raw_materials" ("id", "slug", "name") VALUES
    ${rms};
  INSERT INTO "purchase_orders" ("id", "slug", "supplier_id", "destination_warehouse_id", "source", "status", "currency",
    "exchange_rate", "po_date", "total_amount", "total_amount_idr", "supplier_payable_amount", "supplier_payable_amount_idr",
    "created_by", "updated_by", "updated_at") VALUES
    ('td-po', 'td-po', 990301, 'td-wh', 'MANUAL', 'ORDERED', 'IDR', 1, '2026-12-01', 0, 0, 0, 0, 'a@test.local', 'a@test.local', now());
  INSERT INTO "purchase_order_items" ("id", "slug", "po_id", "rm_id", "rm_name_snapshot", "ordered_qty", "unit_price", "updated_at") VALUES
    ${items};
  INSERT INTO "purchase_tracking_productions" ("id", "po_id", "po_item_id", "planned_start_date", "planned_finish_date", "created_by", "updated_by", "updated_at") VALUES
    ${productions};
  INSERT INTO "purchase_tracking_shipments" ("id", "slug", "po_id", "transport_method", "shipped_on", "eta_date", "created_by", "updated_by", "updated_at") VALUES
    ${shipments};
  `;
}

let savepoint = 0;
async function sqlState(sql: string): Promise<string | null> {
  const name = `sp_${++savepoint}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    await client.query(sql);
    await client.query(`RELEASE SAVEPOINT ${name}`);
    return null;
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    if (error instanceof Error && "code" in error && typeof error.code === "string") return error.code;
    throw error;
  }
}

const dateText = (column: string): string => `to_char("${column}", 'YYYY-MM-DD')`;

async function readProduction(name: string) {
  const row = (await client.query<{ days: number | null; start: string | null; finish: string | null; check_required: boolean }>(
    `SELECT "production_days" AS days, ${dateText("planned_start_date")} AS start, ${dateText("planned_finish_date")} AS finish, "check_required"
     FROM "purchase_tracking_productions" WHERE "id" = $1`, [`td-prod-${name}`])).rows[0];
  if (!row) throw new Error(`missing production fixture ${name}`);
  return row;
}

async function readShipment(name: string) {
  const row = (await client.query<{ days: number | null; shipped: string | null; eta: string | null }>(
    `SELECT "transit_days" AS days, ${dateText("shipped_on")} AS shipped, ${dateText("eta_date")} AS eta
     FROM "purchase_tracking_shipments" WHERE "id" = $1`, [`td-sh-${name}`])).rows[0];
  if (!row) throw new Error(`missing shipment fixture ${name}`);
  return row;
}

beforeAll(async () => {
  await client.connect();
  await client.query("BEGIN");
  await client.query(fixture());
  // Legacy shape: the rows exist with null days. Run the data SQL of the migration file on them.
  const text = await readFile(MIGRATION_SQL, "utf8");
  const start = text.indexOf(BACKFILL_START);
  const end = text.indexOf(BACKFILL_END);
  if (start < 0 || end < start) throw new Error("backfill markers not found in the migration file");
  await client.query(text.slice(start, end));
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.end();
});

describe("Migration 20261211190000_tracking_days: production backfill (BR19)", () => {
  for (const [name, c] of Object.entries(PRODUCTION_CASES)) {
    test(`legacy row ${name}: days ${c.days === null ? "stay null" : `become ${c.days}`}, dates unchanged`, async () => {
      const row = await readProduction(name);
      expect(row.days).toBe(c.days);
      expect(row.start).toBe(c.dates[0]);
      expect(row.finish).toBe(c.dates[1]);
      expect(row.check_required).toBe(false);
    });
  }

  test("AC23: planned 2027-01-01 to 2027-01-31 gives 30 days and keeps both dates", async () => {
    expect(await readProduction("ac23")).toMatchObject({ days: 30, start: "2027-01-01", finish: "2027-01-31" });
  });

  test("every backfilled row still passes every CHECK on a no-op update", async () => {
    for (const name of Object.keys(PRODUCTION_CASES)) {
      expect(await sqlState(`UPDATE "purchase_tracking_productions" SET "revision" = "revision" WHERE "id" = 'td-prod-${name}'`)).toBeNull();
    }
  });
});

describe("Migration 20261211190000_tracking_days: shipment backfill (BR27)", () => {
  for (const [name, c] of Object.entries(SHIPMENT_CASES)) {
    test(`legacy row ${name}: transit days ${c.days === null ? "stay null" : `become ${c.days}`}, dates unchanged`, async () => {
      const row = await readShipment(name);
      expect(row.days).toBe(c.days);
      expect(row.shipped).toBe(c.dates[0]);
      expect(row.eta).toBe(c.dates[1]);
    });
  }

  test("AC32: ship date 2027-01-01 and ETA 2027-01-11 give 10 transit days and keep both dates", async () => {
    expect(await readShipment("ac32")).toMatchObject({ days: 10, shipped: "2027-01-01", eta: "2027-01-11" });
  });

  test("every backfilled row still passes every CHECK on a no-op update", async () => {
    for (const name of Object.keys(SHIPMENT_CASES)) {
      expect(await sqlState(`UPDATE "purchase_tracking_shipments" SET "revision" = "revision" WHERE "id" = 'td-sh-${name}'`)).toBeNull();
    }
  });
});

describe("Migration 20261211190000_tracking_days: production CHECKs (BR17)", () => {
  const update = (set: string): string => `UPDATE "purchase_tracking_productions" SET ${set} WHERE "id" = 'td-prod-no-dates'`;

  test("days outside 1-999 are refused", async () => {
    expect(await sqlState(update(`planned_start_date = '2027-01-01', planned_finish_date = '2027-01-01', production_days = 0`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`planned_start_date = '2027-01-01', planned_finish_date = '2029-09-27', production_days = 1000`))).toBe(CHECK_VIOLATION);
  });

  test("days that disagree with the dates are refused", async () => {
    expect(await sqlState(update(`planned_start_date = '2027-01-01', planned_finish_date = '2027-01-31', production_days = 29`))).toBe(CHECK_VIOLATION);
  });

  test("days without the start date are refused", async () => {
    expect(await sqlState(update(`planned_finish_date = '2027-01-31', production_days = 30`))).toBe(CHECK_VIOLATION);
  });

  test("days set with a NULL finish date are refused", async () => {
    expect(await sqlState(update(`planned_start_date = '2027-01-01', production_days = 30`))).toBe(CHECK_VIOLATION);
  });

  test("days that agree with the dates are accepted, and null days stay accepted", async () => {
    expect(await sqlState(update(`planned_start_date = '2027-01-01', planned_finish_date = '2027-01-31', production_days = 30`))).toBeNull();
    expect(await sqlState(update(`production_days = NULL`))).toBeNull();
  });

  test("check_required accepts true", async () => {
    expect(await sqlState(update(`check_required = true`))).toBeNull();
  });
});

describe("Migration 20261211190000_tracking_days: shipment CHECKs (BR26)", () => {
  const update = (set: string): string => `UPDATE "purchase_tracking_shipments" SET ${set} WHERE "id" = 'td-sh-no-dates'`;

  test("transit days outside 0-365 are refused", async () => {
    expect(await sqlState(update(`shipped_on = '2027-01-01', eta_date = '2026-12-31', transit_days = -1`))).toBe(CHECK_VIOLATION);
    expect(await sqlState(update(`shipped_on = '2027-01-01', eta_date = '2028-01-02', transit_days = 366`))).toBe(CHECK_VIOLATION);
  });

  test("transit days that disagree with the dates are refused", async () => {
    expect(await sqlState(update(`shipped_on = '2027-01-01', eta_date = '2027-01-11', transit_days = 9`))).toBe(CHECK_VIOLATION);
  });

  test("transit days without the ship date are refused", async () => {
    expect(await sqlState(update(`eta_date = '2027-01-11', transit_days = 10`))).toBe(CHECK_VIOLATION);
  });

  test("transit days set with a NULL ETA are refused", async () => {
    expect(await sqlState(update(`shipped_on = '2027-01-01', transit_days = 10`))).toBe(CHECK_VIOLATION);
  });

  test("transit days that agree with the dates are accepted, including 0 and 365", async () => {
    expect(await sqlState(update(`shipped_on = '2027-01-01', eta_date = '2027-01-11', transit_days = 10`))).toBeNull();
    expect(await sqlState(update(`shipped_on = '2027-01-01', eta_date = '2027-01-01', transit_days = 0`))).toBeNull();
    expect(await sqlState(update(`shipped_on = '2027-01-01', eta_date = '2028-01-01', transit_days = 365`))).toBeNull();
    expect(await sqlState(update(`transit_days = NULL`))).toBeNull();
  });
});

describe("Migration 20261211190000_tracking_days: change journal operation (L546)", () => {
  const change = (operation: string): string => `
    INSERT INTO "purchase_tracking_changes" ("id", "po_id", "target", "target_id", "operation", "idempotency_key", "request_hash",
      "actor_id", "created_by", "after", "response")
    VALUES (gen_random_uuid(), 'td-po', 'PRODUCTION', 'x', '${operation}', gen_random_uuid(), '${HASH}', 'actor-td', 'a@test.local', '{}'::jsonb, '{}'::jsonb)`;

  test("AUTO_START and the old operations are accepted", async () => {
    for (const operation of ["AUTO_START", "SET", "CREATE", "UPDATE"]) {
      expect(await sqlState(change(operation))).toBeNull();
    }
  });

  test("another operation is refused", async () => {
    expect(await sqlState(change("PURGE"))).toBe(CHECK_VIOLATION);
  });

  // The production batches migration adds DELETE (PB-BR12).
  test("DELETE is accepted since the production batches migration", async () => {
    expect(await sqlState(change("DELETE"))).toBeNull();
  });
});
