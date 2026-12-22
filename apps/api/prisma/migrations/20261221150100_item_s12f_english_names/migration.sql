-- S12f English names (item release data.md §10; README BR36, AB9, AC66, AC58).
-- Hand-written (L072): only RENAME statements, so every value stays (RENAME, never DROP and ADD).
-- No function or trigger body names pj_account_id, so none is recreated.

-- stock_opnames: column, index, FK, and the named NOT NULL constraint (PostgreSQL 18).
ALTER TABLE "stock_opnames" RENAME COLUMN "pj_account_id" TO "pic_account_id";

ALTER INDEX "stock_opnames_pj_account_id_idx" RENAME TO "stock_opnames_pic_account_id_idx";

ALTER TABLE "stock_opnames" RENAME CONSTRAINT "stock_opnames_pj_account_id_fkey" TO "stock_opnames_pic_account_id_fkey";

-- The named NOT NULL constraint exists on PostgreSQL 18 and later only; CI runs postgres:16.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_opnames_pj_account_id_not_null'
             AND conrelid = '"stock_opnames"'::regclass) THEN
    ALTER TABLE "stock_opnames" RENAME CONSTRAINT "stock_opnames_pj_account_id_not_null" TO "stock_opnames_pic_account_id_not_null";
  END IF;
END $$;

-- Index attributes: a column rename keeps the old attribute name of an index.
-- `ALTER INDEX ... RENAME COLUMN` is a syntax error on PostgreSQL 18; an index is renamed as a relation.
ALTER TABLE "stock_opnames_pic_account_id_idx" RENAME COLUMN "pj_account_id" TO "pic_account_id";

-- QC index attributes that the #995 port left (N0, AC58).
ALTER TABLE "qc_incomings_delivery_note_date_idx" RENAME COLUMN "sj_date" TO "delivery_note_date";

ALTER TABLE "qc_incomings_delivery_note_number_trgm_idx" RENAME COLUMN "sj_number" TO "delivery_note_number";
