-- [table] BR3-BR6: the PO number formats per PO category. Prisma generated the series columns, the
-- sequence table, and the index. It also generated three DROP INDEX statements for partial indexes that
-- live only in older migration SQL (prqc_reject_replace_one_per_followup,
-- prqc_reject_replace_reversal_one_per_followup, stock_opnames_one_active_per_warehouse); those drops are
-- unrelated to this change and were removed by hand (L014, plan N2).
-- AlterTable
ALTER TABLE "purchase_order_numbers" ADD COLUMN     "series_key" VARCHAR(12),
ADD COLUMN     "series_value" INTEGER;

-- CreateTable
CREATE TABLE "purchase_order_number_sequences" (
    "prefix" VARCHAR(3) NOT NULL,
    "period_key" VARCHAR(8) NOT NULL,
    "last_value" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_order_number_sequences_pkey" PRIMARY KEY ("prefix","period_key")
);

-- CreateIndex
CREATE INDEX "purchase_order_numbers_series_key_series_value_idx" ON "purchase_order_numbers"("series_key", "series_value");

-- [check] BR5, BR6, D13: a sequence row holds the last automatic value of its series: 0 before the
-- first, at most 999. The prefix is 3 uppercase letters. The period is YYYYMMDD for POI and POL and
-- YYYY for a fragrance prefix. Prisma cannot model a CHECK.
ALTER TABLE "purchase_order_number_sequences"
  ADD CONSTRAINT "purchase_order_number_sequences_last_value_check" CHECK ("last_value" BETWEEN 0 AND 999),
  ADD CONSTRAINT "purchase_order_number_sequences_prefix_check" CHECK ("prefix" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "purchase_order_number_sequences_period_key_check" CHECK ("period_key" ~ '^([0-9]{4}|[0-9]{8})$');

-- [series-functions] BR3, BR4, BR5: the number grammar (data.md -> Number grammar), written once for the
-- series guard, the backfill, and the guard lookup. The shared parser
-- (packages/shared/src/purchase/po/po-number-series.ts) reads the same grammar; one example table tests
-- both (AC54).
-- General: 3 uppercase letters, a valid YYYYMMDD, 3 digits 001-999, optionally "-" and one uppercase
-- letter -> '<prefix>:<YYYYMMDD>'. Fragrance: 3 uppercase letters, a valid DDMMYYYY, "-", 3 digits
-- 001-999 -> '<prefix>:<YYYY>'. Any other text, the value 000, or a date that does not exist -> NULL.
-- The date check is plain arithmetic (year 0001-9999, leap years), so the functions never raise.
CREATE OR REPLACE FUNCTION "purchase_po_number_series_key"("value" text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN "form" IS NULL OR "sequence" < 1 OR "y" < 1 OR "m" NOT BETWEEN 1 AND 12 THEN NULL
    WHEN "d" NOT BETWEEN 1 AND CASE
      WHEN "m" = 2 AND (("y" % 4 = 0 AND "y" % 100 <> 0) OR "y" % 400 = 0) THEN 29
      WHEN "m" = 2 THEN 28
      WHEN "m" IN (4, 6, 9, 11) THEN 30
      ELSE 31
    END THEN NULL
    WHEN "form" = 'GENERAL' THEN left("value", 3) || ':' || substr("value", 4, 8)
    ELSE left("value", 3) || ':' || substr("value", 8, 4)
  END
  FROM (
    SELECT
      "form",
      (CASE "form" WHEN 'GENERAL' THEN substr("value", 4, 4) WHEN 'FRAGRANCE' THEN substr("value", 8, 4) END)::integer AS "y",
      (CASE "form" WHEN 'GENERAL' THEN substr("value", 8, 2) WHEN 'FRAGRANCE' THEN substr("value", 6, 2) END)::integer AS "m",
      (CASE "form" WHEN 'GENERAL' THEN substr("value", 10, 2) WHEN 'FRAGRANCE' THEN substr("value", 4, 2) END)::integer AS "d",
      (CASE "form" WHEN 'GENERAL' THEN substr("value", 12, 3) WHEN 'FRAGRANCE' THEN substr("value", 13, 3) END)::integer AS "sequence"
    FROM (
      SELECT CASE
        WHEN "value" ~ '^[A-Z]{3}[0-9]{11}(-[A-Z])?$' THEN 'GENERAL'
        WHEN "value" ~ '^[A-Z]{3}[0-9]{8}-[0-9]{3}$' THEN 'FRAGRANCE'
      END AS "form"
    ) AS "shape"
  ) AS "parts"
$$;

-- The sequence value of a number that has a series key: the 3 digits after the date. A suffix
-- number holds its base value (BR5, AC38).
CREATE OR REPLACE FUNCTION "purchase_po_number_series_value"("value" text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN "purchase_po_number_series_key"("value") IS NULL THEN NULL
    WHEN "value" ~ '-[0-9]{3}$' THEN right("value", 3)::integer
    ELSE substr("value", 12, 3)::integer
  END
$$;

-- [series-check] BR5, D13: the series key and the series value of a registry row are both null or
-- both set.
ALTER TABLE "purchase_order_numbers"
  ADD CONSTRAINT "purchase_order_numbers_series_pair_check" CHECK (("series_key" IS NULL) = ("series_value" IS NULL));

-- [backfill] BR15, AC36: fills the series of every existing registry row that has one. It writes only
-- the two new columns; no po_number changes. It runs before the series guard exists, so it is not
-- checked: a legacy pair of two POs that shares one value (POL20260930005-A, -B) stays (data.md ->
-- Invariants). No sequence row is created for old data (data.md -> Migration).
UPDATE "purchase_order_numbers"
SET "series_key" = "purchase_po_number_series_key"("po_number"),
    "series_value" = "purchase_po_number_series_value"("po_number")
WHERE "purchase_po_number_series_key"("po_number") IS NOT NULL;

-- [equivalent-check] D14, L346 (DESIGN r3 F1): the function of 20261126111219_po_number_six_digits with
-- one new first statement: it locks the owner PO row FOR KEY SHARE before its advisory lock. The FK
-- check takes that lock too, but only after every BEFORE trigger. This trigger fires before the series
-- guard (name order), so without the new statement its advisory lock would come before the owner lock
-- (data.md -> Locks). The rest of the function and its trigger stay.
CREATE OR REPLACE FUNCTION "purchase_order_numbers_equivalent_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  sort_key text := "purchase_po_number_sort_key"(NEW."po_number");
BEGIN
  PERFORM 1 FROM "purchase_orders" WHERE "id" = NEW."po_id" FOR KEY SHARE;

  PERFORM pg_advisory_xact_lock(7302002, hashtext(sort_key));

  IF EXISTS (
    SELECT 1
    FROM "purchase_order_numbers"
    WHERE "po_id" <> NEW."po_id"
      AND "purchase_po_number_sort_key"("po_number") = sort_key
  ) THEN
    RAISE EXCEPTION 'Nomor PO sudah dipakai: %', NEW."po_number"
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- [series-guard] BR5, BR14, D13, D14 (L321): every writer of the registry gets the series from
-- po_number; a value that the writer sends is ignored (AB11). The identity of a registry row
-- (po_number, po_id) is fixed: the application only retires rows. An insert with a series locks the
-- owner PO row FOR KEY SHARE first (data.md -> Locks), then the advisory lock of its series value, then
-- refuses the value when a row of another PO holds it, current or retired (23505, the text that
-- isNumberTakenError reads). One PO may hold one value in two numbers (BR10). The advisory lock
-- serializes two inserts of one value: the second waits until the first transaction ends, then its
-- lookup runs as a new statement under READ COMMITTED and sees the committed row. A hash collision only
-- serializes two unrelated values. Advisory lock namespace 7302003: 7302001 (account session) and
-- 7302002 (equivalent check) are taken.
CREATE OR REPLACE FUNCTION "purchase_order_numbers_series_guard"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND (NEW."po_number" IS DISTINCT FROM OLD."po_number" OR NEW."po_id" IS DISTINCT FROM OLD."po_id") THEN
    RAISE EXCEPTION 'purchase_order_numbers_series_guard: the po_number and po_id of % cannot change', OLD."po_number"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'purchase_order_numbers_series_guard';
  END IF;

  NEW."series_key" := "purchase_po_number_series_key"(NEW."po_number");
  NEW."series_value" := "purchase_po_number_series_value"(NEW."po_number");

  IF TG_OP = 'INSERT' AND NEW."series_key" IS NOT NULL THEN
    PERFORM 1 FROM "purchase_orders" WHERE "id" = NEW."po_id" FOR KEY SHARE;

    PERFORM pg_advisory_xact_lock(7302003, hashtext(NEW."series_key" || ':' || NEW."series_value"));

    IF EXISTS (
      SELECT 1
      FROM "purchase_order_numbers"
      WHERE "series_key" = NEW."series_key"
        AND "series_value" = NEW."series_value"
        AND "po_id" <> NEW."po_id"
    ) THEN
      RAISE EXCEPTION 'Nomor PO sudah dipakai: %', NEW."po_number"
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_order_numbers_series_guard"
BEFORE INSERT OR UPDATE ON "purchase_order_numbers"
FOR EACH ROW EXECUTE FUNCTION "purchase_order_numbers_series_guard"();

-- [delete-guard] BR14, BR16, D13: a registry row lives as long as its PO, so every value from 1 to
-- last_value of a series stays held. A direct delete is refused while the owner PO row exists. The
-- cascade of a PO delete passes: the owner row is already gone when the cascade runs.
CREATE OR REPLACE FUNCTION "purchase_order_numbers_delete_guard"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "purchase_orders" WHERE "id" = OLD."po_id") THEN
    RAISE EXCEPTION 'purchase_order_numbers_delete_guard: % belongs to an existing PO', OLD."po_number"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'purchase_order_numbers_delete_guard';
  END IF;

  RETURN OLD;
END;
$$;

CREATE TRIGGER "purchase_order_numbers_delete_guard"
BEFORE DELETE ON "purchase_order_numbers"
FOR EACH ROW EXECUTE FUNCTION "purchase_order_numbers_delete_guard"();
