-- [table] BR9: the sort key of a PO number. Prisma generated the column, the index, and three
-- DROP INDEX statements for partial indexes it cannot model; those drops are unrelated to this
-- change and were removed by hand (L014).
-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "po_number_sort" VARCHAR(20);

-- CreateIndex
CREATE INDEX "purchase_orders_po_number_sort_idx" ON "purchase_orders"("po_number_sort");

-- [check] BR3: the monthly sequence stops at 999999. The service takes 999999 as the last number,
-- so next_value reaches at most 1000000. One statement: one lock, so no write runs without the
-- new bound. Prisma cannot model a CHECK.
ALTER TABLE "purchase_document_sequences"
  DROP CONSTRAINT "purchase_document_sequences_next_value_check",
  ADD CONSTRAINT "purchase_document_sequences_next_value_check" CHECK ("next_value" BETWEEN 1 AND 1000000);

-- [function] BR9: the sort key of a PO number, so the rule exists once for the two triggers, the
-- expression index, and the backfill. A 4-digit sequence gets '00' before it; any other value is
-- returned as it is; NULL stays NULL. Example: 'PO-202611-0123' -> 'PO-202611-000123'.
CREATE OR REPLACE FUNCTION "purchase_po_number_sort_key"("value" text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN "value" ~ '^PO-[0-9]{6}-[0-9]{4}$' THEN left("value", 10) || '00' || right("value", 4)
    ELSE "value"
  END
$$;

-- [sort-trigger] BR9: every writer of purchase_orders.po_number fills the sort key, test fixtures
-- included (L137). An UPDATE of another column does not fire the trigger.
CREATE OR REPLACE FUNCTION "purchase_orders_po_number_sort"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."po_number_sort" := "purchase_po_number_sort_key"(NEW."po_number");
  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_orders_po_number_sort"
BEFORE INSERT OR UPDATE OF "po_number" ON "purchase_orders"
FOR EACH ROW EXECUTE FUNCTION "purchase_orders_po_number_sort"();

-- [guard-trigger] BR8, D13, D14: one sequence value per month across both widths for different POs;
-- the same PO may hold its own number in the other width. The advisory lock serializes two inserts
-- of one key: the second waits until the first transaction ends, then its lookup runs as a new
-- statement under READ COMMITTED and sees the committed row. A hash collision only serializes two
-- unrelated keys. Lock order: the caller takes the sequence row first, then this lock (L061).
-- Advisory lock namespace 7302002: no other lock uses it (account-session uses 7302001).
CREATE OR REPLACE FUNCTION "purchase_order_numbers_equivalent_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  sort_key text := "purchase_po_number_sort_key"(NEW."po_number");
BEGIN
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

CREATE TRIGGER "purchase_order_numbers_equivalent_check"
BEFORE INSERT ON "purchase_order_numbers"
FOR EACH ROW EXECUTE FUNCTION "purchase_order_numbers_equivalent_check"();

-- [index] BR8: keeps the guard lookup indexed. Not unique: one PO may hold both widths.
CREATE INDEX "purchase_order_numbers_sort_key_idx"
  ON "purchase_order_numbers" ("purchase_po_number_sort_key"("po_number"));

-- [backfill] BR5, BR9: fills the sort key of the existing rows. It writes only the new column; the
-- registry trigger fires only on UPDATE OF po_number, so it does not fire.
UPDATE "purchase_orders"
SET "po_number_sort" = "purchase_po_number_sort_key"("po_number")
WHERE "po_number" IS NOT NULL;
