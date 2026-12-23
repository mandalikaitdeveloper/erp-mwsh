-- Repair of the internal Surat Jalan objects of a database that ran the MAIN version of 20261222230000_qc_internal_sj
-- (production; back-merge plan 2026-12-23 BR6). That version created the sj_ names. After
-- 20261221100200_qc_delivery_note_names renamed the columns, the CHECK and the trigger column list follow the rename (Postgres
-- stores column numbers), but the names stay, and the plpgsql body of the guard still reads NEW."sj_number" (text).
-- Each rename runs only when its old object exists (catalog read), so the file is a no-op for the names on a database that ran
-- the staging copy of 20261222230000. The function body is always replaced with the delivery note body (D13).

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = '"qc_incomings"'::regclass AND attname = 'sj_number_internal' AND NOT attisdropped) THEN
    ALTER TABLE "qc_incomings" RENAME COLUMN "sj_number_internal" TO "delivery_note_number_internal";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'qc_incomings_internal_sj_check'
             AND conrelid = '"qc_incomings"'::regclass) THEN
    ALTER TABLE "qc_incomings" RENAME CONSTRAINT "qc_incomings_internal_sj_check"
      TO "qc_incomings_internal_delivery_note_check";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'qc_incomings_sj_guard'
             AND tgrelid = '"qc_incomings"'::regclass AND NOT tgisinternal) THEN
    ALTER TRIGGER "qc_incomings_sj_guard" ON "qc_incomings" RENAME TO "qc_incomings_delivery_note_guard";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'qc_incomings_sj_guard' AND pronamespace = current_schema()::regnamespace) THEN
    ALTER FUNCTION "qc_incomings_sj_guard"() RENAME TO "qc_incomings_delivery_note_guard";
  END IF;
END
$$;

-- Same body as 20261222230000_qc_internal_sj (staging copy).
CREATE OR REPLACE FUNCTION "qc_incomings_delivery_note_guard"() RETURNS trigger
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
