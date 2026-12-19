-- The supplier batch history of a lot and the batch rules of qc_lots (docs/modules/qc/final-decision/data.md -> Migrations,
-- migration 7; BR41 to BR47). A new table, a unique index, a CHECK, and two triggers: it changes no row and removes no row.
-- Forward-only: never drop qc_lot_batch_changes after a batch change exists, because its rows are the history of BR45 (I14).

-- Prechecks: the index of I12 and the CHECK of I17 fail on old rows that break them. Name the rule before the DDL does.
DO $$
DECLARE
  duplicate_pairs INTEGER;
  malformed_batches INTEGER;
BEGIN
  SELECT COUNT(*) INTO duplicate_pairs FROM (
    SELECT 1 FROM "qc_lots"
    WHERE "supplier_batch" IS NOT NULL
    GROUP BY "incoming_item_id", "supplier_batch"
    HAVING COUNT(*) > 1
  ) AS pairs;
  IF duplicate_pairs <> 0 THEN
    RAISE EXCEPTION 'qc_lot_batch_changes precheck: % item and supplier batch pairs of qc_lots are on more than one lot (I12)', duplicate_pairs;
  END IF;

  SELECT COUNT(*) INTO malformed_batches FROM "qc_lots"
  WHERE "supplier_batch" IS NOT NULL
    AND "supplier_batch" !~ '^[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF](.*[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF])?$';
  IF malformed_batches <> 0 THEN
    RAISE EXCEPTION 'qc_lot_batch_changes precheck: % supplier batches of qc_lots are empty or start or end with whitespace (I17)', malformed_batches;
  END IF;
END;
$$;

-- CreateTable
CREATE TABLE "qc_lot_batch_changes" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "lot_id" UUID NOT NULL,
    "old_value" VARCHAR(100),
    "new_value" VARCHAR(100) NOT NULL,
    "changed_by" VARCHAR(100) NOT NULL,
    "changed_by_id" VARCHAR(36) NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_lot_batch_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_lot_batch_changes_slug_key" ON "qc_lot_batch_changes"("slug");

-- CreateIndex
CREATE INDEX "qc_lot_batch_changes_lot_id_changed_at_idx" ON "qc_lot_batch_changes"("lot_id", "changed_at");

-- CreateIndex
-- I12 (BR47): two lots of one item never share a batch. PostgreSQL treats NULL values as distinct, so it needs no WHERE.
CREATE UNIQUE INDEX "qc_lots_item_supplier_batch_key" ON "qc_lots"("incoming_item_id", "supplier_batch");

-- AddForeignKey
ALTER TABLE "qc_lot_batch_changes" ADD CONSTRAINT "qc_lot_batch_changes_lot_id_fkey" FOREIGN KEY ("lot_id") REFERENCES "qc_lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The rules below are in this file only. schema.prisma cannot express a CHECK or a trigger (L261).

-- I17 (BR42): a stored batch is NULL, or 1 to 100 characters that start and end with a character that is not whitespace.
-- The set is the one of JavaScript trim (ECMAScript WhiteSpace and LineTerminator). VARCHAR(100) bounds the length.
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_supplier_batch_check" CHECK (
  "supplier_batch" IS NULL
  OR "supplier_batch" ~ '^[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF](.*[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF])?$'
);

-- I13 (BR45): a change row changes the value; both values follow the pattern of I17, and the old value can be NULL.
ALTER TABLE "qc_lot_batch_changes" ADD CONSTRAINT "qc_lot_batch_changes_values_check" CHECK (
  ("old_value" IS NULL
    OR "old_value" ~ '^[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF](.*[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF])?$')
  AND "new_value" ~ '^[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF](.*[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF])?$'
  AND "new_value" IS DISTINCT FROM "old_value"
);

-- I14 (D11): a change row never changes and is never deleted. Its own function keeps the exact table list of
-- qc_inspection_lines_frozen_guard unchanged (plan N3).
CREATE FUNCTION "qc_lot_batch_changes_frozen_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  RAISE EXCEPTION 'qc_lot_batch_changes_frozen_guard: row % of % refuses %', OLD."id", TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_lot_batch_changes_frozen_guard';
END;
$$;

CREATE TRIGGER "qc_lot_batch_changes_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_lot_batch_changes"
FOR EACH ROW EXECUTE FUNCTION "qc_lot_batch_changes_frozen_guard"();

-- I15 (BR44): the batch of a closed lot does not change. A lot is open while its old hold_qty is above 0.
CREATE FUNCTION "qc_lots_closed_batch_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  RAISE EXCEPTION 'qc_lots_closed_batch_guard: lot % is closed and refuses a supplier batch change', OLD."id"
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_lots_closed_batch_guard';
END;
$$;

CREATE TRIGGER "qc_lots_closed_batch_guard"
BEFORE UPDATE OF "supplier_batch" ON "qc_lots"
FOR EACH ROW
WHEN (OLD."hold_qty" <= 0 AND NEW."supplier_batch" IS DISTINCT FROM OLD."supplier_batch")
EXECUTE FUNCTION "qc_lots_closed_batch_guard"();
