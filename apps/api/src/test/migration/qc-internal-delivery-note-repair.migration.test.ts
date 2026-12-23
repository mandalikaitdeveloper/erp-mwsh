import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { Client, type QueryConfig } from "pg";
import { env } from "../../config/env.js";
import { sql } from "../qc/sampling-standard/sampling-standard.fixture.js";

// bun run --cwd apps/api test:migration
// T7 of docs/plans/2026-12-23-back-merge-qc-full-inspection-ba-sj.md (AC7, AC8; BR5, BR6; L483). The real migration.sql of
// qc_internal_delivery_note_repair runs on two scratch schemas that hold qc_incomings in the state of two databases:
// - "production": main ran 20261222230000_qc_internal_sj with the sj_ names, then 20261221100200_qc_delivery_note_names renamed
//   sj_number and sj_date. The column sj_number_internal, the CHECK, the trigger and the function keep their old names, and the plpgsql
//   body still reads NEW."sj_number" (AC7);
// - "staging": the staging copy of 20261222230000_qc_internal_sj ran, so the objects have the delivery note names (AC8).
// search_path puts the scratch schema first, so every object lands in the scratch schema and the repair finds it with current_schema().
// Public tables are only read. The old names below are the state of the production database; the AC58 search leaves this folder out.
const MIGRATIONS = new URL("../../../prisma/migrations/", import.meta.url);
const PRODUCTION = "test_qc_dn_repair_production";
const STAGING = "test_qc_dn_repair_staging";
const uuid = (tail: number): string => `6b2e8d3c-0000-4000-9000-${String(tail).padStart(12, "0")}`;
const MARKED = uuid(1);
const WAITING = uuid(2);
const NUMBER = "SJ-2612-IMP-005";
const REAL_NUMBER = "SJ/XII/778";

const client = new Client({ connectionString: env.DATABASE_URL });
type Statement = string | QueryConfig<unknown[]>;

/** The objects of main's 20261222230000_qc_internal_sj after 20261221100200 renamed the two columns of the SJ data. */
const PRODUCTION_OBJECTS = `
ALTER TABLE "qc_incomings" ADD COLUMN "sj_number_internal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_internal_sj_check" CHECK (
  NOT "sj_number_internal"
  OR ("delivery_note_number" IS NOT NULL AND "delivery_note_date" IS NOT NULL AND "internal_batch_number" IS NOT NULL AND "receipt_id" IS NOT NULL
    AND "delivery_note_number" = "internal_batch_number")
);
CREATE FUNCTION "qc_incomings_sj_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF OLD."status" = 'AWAITING_RECEIPT' THEN
    RETURN NEW;
  END IF;
  IF OLD."status" = 'CANCELLED' THEN
    RAISE EXCEPTION 'qc_incomings_sj_guard: cancelled incoming % refuses a change of its SJ data', OLD."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_incomings_sj_guard';
  END IF;
  IF OLD."sj_number_internal" AND NOT NEW."sj_number_internal"
    AND NEW."sj_number" IS NOT NULL
    AND NEW."sj_number" IS DISTINCT FROM OLD."internal_batch_number"
    AND NEW."sj_date" IS NOT NULL THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'qc_incomings_sj_guard: received incoming % allows only one replacement of its internal SJ number', OLD."id"
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_incomings_sj_guard';
END;
$$;
CREATE TRIGGER "qc_incomings_sj_guard"
BEFORE UPDATE OF "delivery_note_number", "delivery_note_date", "sj_number_internal" ON "qc_incomings"
FOR EACH ROW
WHEN (
  NEW."delivery_note_number" IS DISTINCT FROM OLD."delivery_note_number"
  OR NEW."delivery_note_date" IS DISTINCT FROM OLD."delivery_note_date"
  OR NEW."sj_number_internal" IS DISTINCT FROM OLD."sj_number_internal"
)
EXECUTE FUNCTION "qc_incomings_sj_guard"()`;

let repairSql = "";
let staging20261222Sql = "";

async function readMigration(name: string): Promise<string> {
  const folder = readdirSync(MIGRATIONS).find((candidate) => new RegExp(`^\\d{14}_${name}$`).test(candidate));
  if (!folder) throw new Error(`the migration ${name} does not exist`);
  return Bun.file(new URL(`${folder}/migration.sql`, MIGRATIONS)).text();
}

/** A copy of qc_incomings before 20261222230000: LIKE copies no trigger and no foreign key; the column of this change is dropped. */
async function createTableBeforeInternalSj(schema: string): Promise<void> {
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await client.query(`CREATE SCHEMA "${schema}"`);
  await client.query(`SET search_path TO "${schema}", public`);
  await client.query(`CREATE TABLE "qc_incomings" (LIKE public."qc_incomings" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`);
  await client.query(`ALTER TABLE "qc_incomings" DROP COLUMN "delivery_note_number_internal", ADD PRIMARY KEY ("id")`);
}

const insertWaiting = (id: string): Statement => sql`
  INSERT INTO "qc_incomings" ("id", "slug", "incoming_number", "po_id", "qc_warehouse_id", "destination_warehouse_id", "status", "delivery_note_document_required",
    "created_by", "created_by_id", "updated_at")
  VALUES (${id}, ${`qci-${id}`}, ${`QCI-${id.slice(-2)}`}, 'po', 'wh-qc', 'wh-rm', 'AWAITING_RECEIPT', false, 'a@test.local', 'actor-1', '2026-12-01')`;

/** "Tidak ada nomor SJ" in the write order of the receive: number and date while waiting, then the receipt, the status, and the mark. */
const receiveMarked = (id: string, markColumn: string): Statement[] => [
  sql`UPDATE "qc_incomings" SET "internal_batch_number" = ${NUMBER} WHERE "id" = ${id}`,
  sql`UPDATE "qc_incomings" SET "delivery_note_number" = ${NUMBER}, "delivery_note_date" = '2026-12-22' WHERE "id" = ${id}`,
  `UPDATE "qc_incomings" SET "status" = 'QUANTITY_CHECK', "received_on" = '2026-12-22', "receipt_id" = 'rcpt-1', "${markColumn}" = true WHERE "id" = '${id}'`,
];

beforeAll(async () => {
  if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the qc internal delivery note repair test needs a _test database");
  repairSql = await readMigration("qc_internal_delivery_note_repair");
  staging20261222Sql = await readMigration("qc_internal_sj");
  await client.connect();

  await createTableBeforeInternalSj(PRODUCTION);
  await client.query(PRODUCTION_OBJECTS);
  await client.query(insertWaiting(MARKED));
  for (const statement of receiveMarked(MARKED, "sj_number_internal")) await client.query(statement);
  await client.query(insertWaiting(WAITING));

  await createTableBeforeInternalSj(STAGING);
  await client.query(staging20261222Sql);
  await client.query(insertWaiting(MARKED));
  for (const statement of receiveMarked(MARKED, "delivery_note_number_internal")) await client.query(statement);
  await client.query(insertWaiting(WAITING));
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${PRODUCTION}" CASCADE`);
  await client.query(`DROP SCHEMA IF EXISTS "${STAGING}" CASCADE`);
  await client.end();
});

const useSchema = (schema: string): Promise<unknown> => client.query(`SET search_path TO "${schema}", public`);

type Catalog = { columns: string[]; constraints: string[]; triggers: string[]; functions: string[]; functionDefs: string[]; triggerDefs: string[]; checkDefs: string[] };

/** The names and the definitions of the internal SJ objects of the scratch schema. */
async function catalogOf(schema: string): Promise<Catalog> {
  const names = async (text: string): Promise<string[]> => (await client.query<{ name: string }>(text)).rows.map((row) => row.name);
  const table = `'"${schema}"."qc_incomings"'::regclass`;
  return {
    columns: await names(`SELECT attname AS name FROM pg_attribute WHERE attrelid = ${table} AND attnum > 0 AND NOT attisdropped AND attname ~ '^(sj|delivery_note)_number_internal$' ORDER BY 1`),
    constraints: await names(`SELECT conname AS name FROM pg_constraint WHERE conrelid = ${table} AND contype = 'c' AND conname ~ '^qc_incomings_internal_(sj|delivery_note)_check$' ORDER BY 1`),
    triggers: await names(`SELECT tgname AS name FROM pg_trigger WHERE tgrelid = ${table} AND NOT tgisinternal ORDER BY 1`),
    functions: await names(`SELECT proname AS name FROM pg_proc WHERE pronamespace = '"${schema}"'::regnamespace ORDER BY 1`),
    functionDefs: await names(`SELECT pg_get_functiondef(oid) AS name FROM pg_proc WHERE pronamespace = '"${schema}"'::regnamespace ORDER BY proname`),
    triggerDefs: await names(`SELECT pg_get_triggerdef(oid) AS name FROM pg_trigger WHERE tgrelid = ${table} AND NOT tgisinternal ORDER BY tgname`),
    checkDefs: await names(`SELECT pg_get_constraintdef(oid) AS name FROM pg_constraint WHERE conrelid = ${table} AND conname ~ '^qc_incomings_internal_(sj|delivery_note)_check$' ORDER BY conname`),
  };
}

const BR5 = {
  columns: ["delivery_note_number_internal"],
  constraints: ["qc_incomings_internal_delivery_note_check"],
  triggers: ["qc_incomings_delivery_note_guard"],
  functions: ["qc_incomings_delivery_note_guard"],
};

type Refusal = { code: string; constraint?: string | undefined; message: string } | null;
/** Runs the statements in one transaction that always rolls back. Returns the first refusal, or null. */
async function refusalOf(...statements: Statement[]): Promise<Refusal> {
  await client.query("BEGIN");
  try {
    for (const statement of statements) await client.query(statement);
    return null;
  } catch (error) {
    const { code, constraint, message } = error as { code?: string; constraint?: string; message?: string };
    return { code: code ?? "unknown", constraint, message: message ?? "" };
  } finally {
    await client.query("ROLLBACK");
  }
}

const replaceWithReal = (markColumn: string): Statement => ({
  text: `UPDATE "qc_incomings" SET "delivery_note_number" = $1, "delivery_note_date" = '2026-12-20', "${markColumn}" = false WHERE "id" = $2`,
  values: [REAL_NUMBER, MARKED],
});

describe("AC7: a database that ran the main version of 20261222230000_qc_internal_sj", () => {
  test("before the repair the old names stay and the stale body refuses the replacement of an internal number (the defect)", async () => {
    await useSchema(PRODUCTION);
    const before = await catalogOf(PRODUCTION);
    expect(before).toMatchObject({ columns: ["sj_number_internal"], triggers: ["qc_incomings_sj_guard"], functions: ["qc_incomings_sj_guard"] });
    expect(before.constraints).toEqual(["qc_incomings_internal_sj_check"]);

    expect(await refusalOf(replaceWithReal("sj_number_internal"))).toMatchObject({ code: "42703", message: expect.stringMatching(/sj_number/) });
  });

  test("the repair runs without error and gives every object its delivery note name; no sj_ name is left on qc_incomings", async () => {
    await useSchema(PRODUCTION);
    await client.query(repairSql);

    const after = await catalogOf(PRODUCTION);
    expect(after).toMatchObject(BR5);
    expect([...after.columns, ...after.constraints, ...after.triggers, ...after.functions].filter((name) => name.includes("sj_"))).toEqual([]);
    expect(after.functionDefs.join("\n")).not.toMatch(/"sj_number|"sj_date|sj_number_internal/);
  });

  test("after the repair the replacement passes once; the second replacement and a replacement of a cancelled row are refused by the guard", async () => {
    await useSchema(PRODUCTION);
    const guard = { code: "23514", constraint: "qc_incomings_delivery_note_guard", message: expect.stringMatching(/^qc_incomings_delivery_note_guard: /) };

    expect(await refusalOf(replaceWithReal("delivery_note_number_internal"))).toBeNull();
    // The row after the first replacement, kept in the transaction: the mark is false, so a second replacement does not pass.
    expect(await refusalOf(
      replaceWithReal("delivery_note_number_internal"),
      { text: `UPDATE "qc_incomings" SET "delivery_note_number" = 'SJ/XII/779' WHERE "id" = $1`, values: [MARKED] },
    )).toMatchObject(guard);
    expect(await refusalOf(
      { text: `UPDATE "qc_incomings" SET "status" = 'CANCELLED', "cancelled_at" = '2026-12-23', "cancel_reason" = 'Koreksi penuh' WHERE "id" = $1`, values: [MARKED] },
      { text: `UPDATE "qc_incomings" SET "delivery_note_number" = 'SJ/XII/780' WHERE "id" = $1`, values: [MARKED] },
    )).toMatchObject(guard);
  });

  test("the guard still lets a waiting row change its SJ data, and the CHECK refuses a mark without a receipt", async () => {
    await useSchema(PRODUCTION);
    expect(await refusalOf({ text: `UPDATE "qc_incomings" SET "delivery_note_number" = 'SJ-NEW' WHERE "id" = $1`, values: [WAITING] })).toBeNull();
    expect(await refusalOf({ text: `UPDATE "qc_incomings" SET "delivery_note_number_internal" = true WHERE "id" = $1`, values: [WAITING] }))
      .toMatchObject({ code: "23514", constraint: "qc_incomings_internal_delivery_note_check" });
  });

  test("a second run of the repair changes nothing", async () => {
    await useSchema(PRODUCTION);
    const first = await catalogOf(PRODUCTION);
    await client.query(repairSql);
    expect(await catalogOf(PRODUCTION)).toEqual(first);
  });
});

describe("AC8: a database that ran the staging copy of 20261222230000_qc_internal_sj", () => {
  test("the repair is a no-op for the names, and the definitions stay equal", async () => {
    await useSchema(STAGING);
    const before = await catalogOf(STAGING);
    expect(before).toMatchObject(BR5);

    await client.query(repairSql);

    expect(await catalogOf(STAGING)).toEqual(before);
  });

  test("the guard of that database still works after the repair: one replacement passes, the second is refused", async () => {
    await useSchema(STAGING);
    expect(await refusalOf(replaceWithReal("delivery_note_number_internal"))).toBeNull();
    expect(await refusalOf(
      replaceWithReal("delivery_note_number_internal"),
      { text: `UPDATE "qc_incomings" SET "delivery_note_number" = 'SJ/XII/779' WHERE "id" = $1`, values: [MARKED] },
    )).toMatchObject({ code: "23514", constraint: "qc_incomings_delivery_note_guard" });
  });
});
