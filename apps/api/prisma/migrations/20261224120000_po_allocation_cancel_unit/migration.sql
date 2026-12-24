-- D9: the PO allocation cancel unit (docs/modules/purchase/po-cancel-allocation-unit/data.md → Migration notes, plan N2).
-- po_work_order_allocations.cancelled_qty is in the item unit, like allocated_qty (BR1). The new column cancelled_line_qty
-- keeps the running total of the allocation cancels in the PO line unit (BR2). The old writer stored each cancel as sent, in
-- the line unit, so the backfill copies cancelled_qty and the repair converts it with the frozen line ratio (BR12, Q40).
-- Prisma Migrate does not wrap a PostgreSQL migration in a transaction, so this file opens and closes its own. An error
-- (also the RAISE EXCEPTION of step 3) stops the file before COMMIT, and PostgreSQL rolls back every step.

BEGIN;

-- 1. Column and backfill (data.md step 1).
ALTER TABLE "po_work_order_allocations" ADD COLUMN "cancelled_line_qty" DECIMAL(18,2) NOT NULL DEFAULT 0;

UPDATE "po_work_order_allocations" SET "cancelled_line_qty" = "cancelled_qty";

-- Accepts every old row: po_work_order_allocations_quantity_check already holds cancelled_qty >= 0 (L548).
ALTER TABLE "po_work_order_allocations" ADD CONSTRAINT "po_work_order_allocations_cancelled_line_check"
  CHECK ("cancelled_line_qty" >= 0);

-- 2. Audit table (data.md step 2, R30): a snapshot with no foreign key, never deleted (D11).
CREATE TABLE "po_allocation_cancel_repairs" (
    "id" TEXT NOT NULL,
    "allocation_id" VARCHAR(36) NOT NULL,
    "work_order_id" INTEGER NOT NULL,
    "po_item_id" VARCHAR(36) NOT NULL,
    "old_cancelled_qty" DECIMAL(18,2) NOT NULL,
    "new_cancelled_qty" DECIMAL(18,2) NOT NULL,
    "ratio_n" DECIMAL NOT NULL,
    "ratio_d" DECIMAL NOT NULL,
    "repaired_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "po_allocation_cancel_repairs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "po_allocation_cancel_repairs_allocation_id_key" ON "po_allocation_cancel_repairs"("allocation_id");

CREATE INDEX "po_allocation_cancel_repairs_po_item_id_idx" ON "po_allocation_cancel_repairs"("po_item_id");

CREATE INDEX "po_allocation_cancel_repairs_work_order_id_idx" ON "po_allocation_cancel_repairs"("work_order_id");

-- A ratio below 1 is possible, so the two values have no order between them.
ALTER TABLE "po_allocation_cancel_repairs" ADD CONSTRAINT "po_allocation_cancel_repairs_qty_check"
  CHECK ("old_cancelled_qty" >= 0 AND "new_cancelled_qty" >= 0);

-- 3. Repair (data.md step 3, BR12, BR4). Eligible: an allocation whose PO line has a ratio n/d other than 1 (the ratio is a
-- reduced fraction, so n <> d) and cancelled_line_qty > 0. A line without a ratio (an old RM line) or with 1/1 is not
-- eligible. The exact item-unit value is cancelled_line_qty * n / d; the comparisons multiply instead of dividing, so they
-- are exact.
DO $$
DECLARE
  eligible_count integer;
  changed_count integer;
  over_ids text;
BEGIN
  -- 3.1 Lock the eligible rows.
  SELECT count(*) INTO eligible_count
  FROM (
    SELECT a."id"
    FROM "po_work_order_allocations" a
    JOIN "purchase_order_items" i ON i."id" = a."po_item_id"
    WHERE i."item_unit_ratio_n" IS NOT NULL
      AND i."item_unit_ratio_d" IS NOT NULL
      AND i."item_unit_ratio_n" <> i."item_unit_ratio_d"
      AND a."cancelled_line_qty" > 0
    FOR UPDATE OF a
  ) locked;

  -- 3.2 Refuse the whole migration when an exact value is above allocated_qty.
  SELECT string_agg(a."id", ', ' ORDER BY a."id") INTO over_ids
  FROM "po_work_order_allocations" a
  JOIN "purchase_order_items" i ON i."id" = a."po_item_id"
  WHERE i."item_unit_ratio_n" IS NOT NULL
    AND i."item_unit_ratio_d" IS NOT NULL
    AND i."item_unit_ratio_n" <> i."item_unit_ratio_d"
    AND a."cancelled_line_qty" > 0
    AND a."cancelled_line_qty" * i."item_unit_ratio_n" > a."allocated_qty" * i."item_unit_ratio_d";

  IF over_ids IS NOT NULL THEN
    RAISE EXCEPTION 'po_allocation_cancel_unit: the converted cancel is above allocated_qty for allocations %', over_ids
      USING ERRCODE = 'check_violation';
  END IF;

  -- 3.3 The new cancelled_qty: allocated_qty when the exact value equals it, else the exact value rounded half up to 2
  -- decimals (ROUND on a non-negative numeric). Update only where it differs; one audit row per changed row.
  -- cancelled_line_qty keeps the old running total.
  WITH computed AS (
    SELECT a."id",
           a."work_order_id",
           a."po_item_id",
           a."cancelled_qty" AS old_cancelled_qty,
           CASE
             WHEN a."cancelled_line_qty" * i."item_unit_ratio_n" = a."allocated_qty" * i."item_unit_ratio_d"
               THEN a."allocated_qty"
             ELSE ROUND(a."cancelled_line_qty" * i."item_unit_ratio_n" / i."item_unit_ratio_d", 2)
           END AS new_cancelled_qty,
           i."item_unit_ratio_n" AS ratio_n,
           i."item_unit_ratio_d" AS ratio_d
    FROM "po_work_order_allocations" a
    JOIN "purchase_order_items" i ON i."id" = a."po_item_id"
    WHERE i."item_unit_ratio_n" IS NOT NULL
      AND i."item_unit_ratio_d" IS NOT NULL
      AND i."item_unit_ratio_n" <> i."item_unit_ratio_d"
      AND a."cancelled_line_qty" > 0
  ), changed AS (
    UPDATE "po_work_order_allocations" a
    SET "cancelled_qty" = c.new_cancelled_qty
    FROM computed c
    WHERE a."id" = c."id"
      AND c.new_cancelled_qty <> c.old_cancelled_qty
    RETURNING c."id", c."work_order_id", c."po_item_id", c.old_cancelled_qty, c.new_cancelled_qty, c.ratio_n, c.ratio_d
  )
  INSERT INTO "po_allocation_cancel_repairs"
    ("id", "allocation_id", "work_order_id", "po_item_id", "old_cancelled_qty", "new_cancelled_qty", "ratio_n", "ratio_d")
  SELECT gen_random_uuid()::text, "id", "work_order_id", "po_item_id", old_cancelled_qty, new_cancelled_qty, ratio_n, ratio_d
  FROM changed;

  GET DIAGNOSTICS changed_count = ROW_COUNT;

  -- 3.4 The eligible and the changed counts (changed = audit rows).
  RAISE NOTICE 'po_allocation_cancel_unit: % eligible rows, % changed rows', eligible_count, changed_count;
END
$$;

COMMIT;
