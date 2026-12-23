-- Staging copy of the main migration 20261222230000_qc_internal_sj (back-merge of main #1079, plan 2026-12-23 BR5).
-- Production already ran main's version of this file, with the sj_ names (sj_number_internal, qc_incomings_internal_sj_check,
-- qc_incomings_sj_guard). Staging renamed sj_number and sj_date in 20261221100200_qc_delivery_note_names, which sorts before this
-- file, so this copy creates the same objects with the delivery note names (BR3). The rules and the messages are the same.
-- 20261223090000_qc_internal_delivery_note_repair repairs a database that ran main's version of this file.

-- AlterTable
-- The default gives every old row false, so no old SJ number gets the mark (L223). No backfill.
ALTER TABLE "qc_incomings" ADD COLUMN     "delivery_note_number_internal" BOOLEAN NOT NULL DEFAULT false;

-- I22 (BR64, BR67): a marked SJ number is the internal number of a received Incoming, with a date. A waiting row has no receipt, so
-- it never commits the mark; a cancelled one keeps its receipt after a full correction.
ALTER TABLE "qc_incomings" ADD CONSTRAINT "qc_incomings_internal_delivery_note_check" CHECK (
  NOT "delivery_note_number_internal"
  OR (
    "delivery_note_number" IS NOT NULL AND "delivery_note_date" IS NOT NULL AND "internal_batch_number" IS NOT NULL AND "receipt_id" IS NOT NULL
    AND "delivery_note_number" = "internal_batch_number"
  )
);

-- I23 (BR68, BR69): the guard reads the OLD status. Before the receipt the SJ data is free, and I22 bounds the mark: the receive
-- writes the number and the date, then the mark with the receipt and the status, all with the old status AWAITING_RECEIPT. After
-- the receipt only one change passes: the mark goes from true to false, with a number that is not the internal number and a date.
-- The new number follows I17: the pattern and the whitespace set of qc_incomings_internal_batch_number_check (JavaScript trim), so
-- an empty or padded number is refused; VARCHAR(100) bounds the length. No CHECK on "delivery_note_number": old rows stay valid.
-- A cancelled Incoming refuses every change. The service checks first, under the Incoming lock, for the message.
CREATE FUNCTION "qc_incomings_delivery_note_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF OLD."status" = 'AWAITING_RECEIPT' THEN
    RETURN NEW;
  END IF;
  IF OLD."status" = 'CANCELLED' THEN
    RAISE EXCEPTION 'qc_incomings_delivery_note_guard: cancelled incoming % refuses a change of its SJ data', OLD."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_incomings_delivery_note_guard';
  END IF;
  IF OLD."delivery_note_number_internal" AND NOT NEW."delivery_note_number_internal"
    AND NEW."delivery_note_number" IS NOT NULL
    AND NEW."delivery_note_number" ~ '^[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF](.*[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF])?$'
    AND NEW."delivery_note_number" IS DISTINCT FROM OLD."internal_batch_number"
    AND NEW."delivery_note_date" IS NOT NULL THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'qc_incomings_delivery_note_guard: received incoming % allows only one replacement of its internal SJ number', OLD."id"
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_incomings_delivery_note_guard';
END;
$$;

-- An update that changes none of the three columns never runs the guard (Prisma sends unchanged values too).
CREATE TRIGGER "qc_incomings_delivery_note_guard"
BEFORE UPDATE OF "delivery_note_number", "delivery_note_date", "delivery_note_number_internal" ON "qc_incomings"
FOR EACH ROW
WHEN (
  NEW."delivery_note_number" IS DISTINCT FROM OLD."delivery_note_number"
  OR NEW."delivery_note_date" IS DISTINCT FROM OLD."delivery_note_date"
  OR NEW."delivery_note_number_internal" IS DISTINCT FROM OLD."delivery_note_number_internal"
)
EXECUTE FUNCTION "qc_incomings_delivery_note_guard"();

