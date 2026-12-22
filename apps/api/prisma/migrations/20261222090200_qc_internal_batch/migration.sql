-- AlterTable
ALTER TABLE "qc_incomings" ADD COLUMN     "internal_batch_number" VARCHAR(100);

-- AlterTable
ALTER TABLE "qc_lot_batch_changes" ADD COLUMN     "new_internal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "old_internal" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "qc_lots" ADD COLUMN     "supplier_batch_internal" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "qc_incomings_internal_batch_number_key" ON "qc_incomings"("internal_batch_number");

-- I17 on the internal batch number: the pattern and the whitespace set of qc_lots_supplier_batch_check (JavaScript trim, ECMAScript
-- WhiteSpace and LineTerminator). VARCHAR(100) bounds the length.
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_internal_batch_number_check" CHECK (
  "internal_batch_number" IS NULL
  OR "internal_batch_number" ~ '^[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF](.*[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF])?$'
);

-- I20: a marked lot has a batch.
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_internal_batch_check" CHECK (NOT "supplier_batch_internal" OR "supplier_batch" IS NOT NULL);

-- I21: a marked old value exists, and a change row never has both marks.
ALTER TABLE "qc_lot_batch_changes" ADD CONSTRAINT "qc_lot_batch_changes_internal_check" CHECK (
  (NOT "old_internal" OR "old_value" IS NOT NULL) AND NOT ("old_internal" AND "new_internal")
);

-- I19 (BR57, BR59): the internal number of an Incoming goes from NULL to a value once, and never changes after that. On NULL to a
-- value, no lot of the Incoming without the mark has that text as its batch. The update holds the row lock of the Incoming, so a lot
-- write that reads the Incoming FOR SHARE (I20) waits for it.
CREATE FUNCTION "qc_incomings_internal_batch_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF OLD."internal_batch_number" IS NOT NULL THEN
    RAISE EXCEPTION 'qc_incomings_internal_batch_guard: incoming % refuses a change of its internal batch number', OLD."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_incomings_internal_batch_guard';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "qc_lots"
    WHERE "incoming_id" = NEW."id" AND NOT "supplier_batch_internal" AND "supplier_batch" = NEW."internal_batch_number"
  ) THEN
    RAISE EXCEPTION 'qc_incomings_internal_batch_guard: incoming % has a lot whose supplier batch is the internal batch number', NEW."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_incomings_internal_batch_guard';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_incomings_internal_batch_guard"
BEFORE UPDATE OF "internal_batch_number" ON "qc_incomings"
FOR EACH ROW
WHEN (NEW."internal_batch_number" IS DISTINCT FROM OLD."internal_batch_number")
EXECUTE FUNCTION "qc_incomings_internal_batch_guard"();

-- I20 (BR56, BR60): a marked lot has the internal number of its Incoming as its batch; a lot without the mark never has it. The
-- Incoming row is read FOR SHARE, so a concurrent NULL-to-value update of I19 waits, or this write waits for it. A lot never moves to
-- another Incoming. An update that changes none of the batch, the mark, and the Incoming keeps a row that I19 and I20 already hold.
CREATE FUNCTION "qc_lots_internal_batch_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  incoming_number VARCHAR(100);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."incoming_id" IS DISTINCT FROM OLD."incoming_id" THEN
      RAISE EXCEPTION 'qc_lots_internal_batch_guard: lot % refuses a change of its incoming', OLD."id"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_lots_internal_batch_guard';
    END IF;
    IF NEW."supplier_batch" IS NOT DISTINCT FROM OLD."supplier_batch"
      AND NEW."supplier_batch_internal" IS NOT DISTINCT FROM OLD."supplier_batch_internal" THEN
      RETURN NEW;
    END IF;
  END IF;
  SELECT "internal_batch_number" INTO incoming_number FROM "qc_incomings" WHERE "id" = NEW."incoming_id" FOR SHARE;
  IF NEW."supplier_batch_internal" AND NEW."supplier_batch" IS DISTINCT FROM incoming_number THEN
    RAISE EXCEPTION 'qc_lots_internal_batch_guard: marked lot % has a batch that is not the internal batch number of its incoming', NEW."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_lots_internal_batch_guard';
  END IF;
  IF NOT NEW."supplier_batch_internal" AND NEW."supplier_batch" = incoming_number THEN
    RAISE EXCEPTION 'qc_lots_internal_batch_guard: lot % without the mark has the internal batch number of its incoming', NEW."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_lots_internal_batch_guard';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_lots_internal_batch_guard"
BEFORE INSERT OR UPDATE OF "supplier_batch", "supplier_batch_internal", "incoming_id" ON "qc_lots"
FOR EACH ROW EXECUTE FUNCTION "qc_lots_internal_batch_guard"();

-- I21 (BR45, BR62): a marked value of a change row equals the internal number of the Incoming of the lot. Rows without a mark skip it.
CREATE FUNCTION "qc_lot_batch_changes_internal_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  incoming_number VARCHAR(100);
BEGIN
  SELECT i."internal_batch_number" INTO incoming_number
  FROM "qc_lots" l JOIN "qc_incomings" i ON i."id" = l."incoming_id"
  WHERE l."id" = NEW."lot_id";
  IF (NEW."old_internal" AND NEW."old_value" IS DISTINCT FROM incoming_number)
    OR (NEW."new_internal" AND NEW."new_value" IS DISTINCT FROM incoming_number) THEN
    RAISE EXCEPTION 'qc_lot_batch_changes_internal_guard: change of lot % has a marked value that is not the internal batch number', NEW."lot_id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_lot_batch_changes_internal_guard';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_lot_batch_changes_internal_guard"
BEFORE INSERT ON "qc_lot_batch_changes"
FOR EACH ROW
WHEN (NEW."old_internal" OR NEW."new_internal")
EXECUTE FUNCTION "qc_lot_batch_changes_internal_guard"();

