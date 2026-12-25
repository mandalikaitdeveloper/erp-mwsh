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
    "old_cancelled_line_qty" DECIMAL(18,2) NOT NULL,
    "new_cancelled_line_qty" DECIMAL(18,2) NOT NULL,
    "ratio_n" DECIMAL NOT NULL,
    "ratio_d" DECIMAL NOT NULL,
    "repaired_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "po_allocation_cancel_repairs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "po_allocation_cancel_repairs_allocation_id_key" ON "po_allocation_cancel_repairs"("allocation_id");

CREATE INDEX "po_allocation_cancel_repairs_po_item_id_idx" ON "po_allocation_cancel_repairs"("po_item_id");

CREATE INDEX "po_allocation_cancel_repairs_work_order_id_idx" ON "po_allocation_cancel_repairs"("work_order_id");

-- old_cancelled_qty holds the old stored value, which the old writer kept in the PO line unit; new_cancelled_qty holds the
-- repaired value in the item unit. A ratio below 1 is possible, so the two values have no order between them. One row per updated allocation: the
-- conversion keeps cancelled_line_qty (old = new), the replay of a closed line can change both columns.
ALTER TABLE "po_allocation_cancel_repairs" ADD CONSTRAINT "po_allocation_cancel_repairs_qty_check"
  CHECK ("old_cancelled_qty" >= 0 AND "new_cancelled_qty" >= 0 AND "old_cancelled_line_qty" >= 0 AND "new_cancelled_line_qty" >= 0);

-- 3. Repair (data.md steps 3, 5, and 6, BR12, BR4, Q-D9-2). Eligible: an allocation whose PO line has a ratio n/d other than 1
-- (the ratio is a reduced fraction, so n <> d). A line without a ratio (an old RM line) or with 1/1 is not eligible.
-- Two kinds of line (step 5):
--   * a CLOSED line (open_qty 0 by the coverage reader, line cancelled_qty > 0): the old dialog closed it, and its split
--     between the allocations and the manual part can be wrong. The replay of the close storage rule (flow.md → Close storage
--     rule, RA1, RB1) from a fresh state sets both cancel columns of each allocation.
--   * every other line: the conversion of the running total, cancelled_line_qty * n / d (step 3).
-- Every half-up rounding runs in whole cents with integer arithmetic (step 6): for a value v = a * n / d with a >= 0, the cents
-- are div(200 * a * n + d, 2 * d). ROUND(a * n / d, 2) is never used: the numeric division rounds first and can lift a value
-- just below the half cent (D9 CODE review r1, B1-R1-F1, B3-R1-F2). All comparisons multiply instead of dividing, so they are exact.
DO $$
DECLARE
  closed_ids text[];
  closed_count integer;
  closed_changed_count integer;
  eligible_count integer;
  changed_count integer;
  over_ids text;
  bad_ids text;
BEGIN
  -- 3.0 The closed lines. open_qty is the one of the production coverage reader (lib/purchase-coverage/coverage.ts,
  -- supplierCoverageCtes): max(ordered - cancelled - net receipts - net corrections - net legacy missing, 0), with the
  -- receipts of COUNT incomings left out (they earn coverage at the QC count, through a correction).
  WITH scope AS (
    SELECT i."id", i."ordered_qty", i."cancelled_qty"
    FROM "purchase_order_items" i
    WHERE i."item_unit_ratio_n" IS NOT NULL
      AND i."item_unit_ratio_d" IS NOT NULL
      AND i."item_unit_ratio_n" <> i."item_unit_ratio_d"
      AND i."cancelled_qty" > 0
      AND EXISTS (SELECT 1 FROM "po_work_order_allocations" a WHERE a."po_item_id" = i."id")
  ), coverage_receipts AS (
    SELECT
      pri."po_item_id",
      SUM(CASE WHEN pri."type" = 'RECEIPT' THEN pri."qty" WHEN pri."type" = 'REVERSAL' THEN -pri."qty" ELSE 0 END) AS net_receipt_qty,
      SUM(CASE WHEN pri."type" = 'RECEIPT' THEN pri."missing_qty" WHEN pri."type" = 'REVERSAL' THEN -pri."missing_qty" ELSE 0 END) AS net_missing_qty
    FROM "purchase_receipt_items" pri
    WHERE pri."po_item_id" IN (SELECT "id" FROM scope)
      AND NOT EXISTS (
        SELECT 1
        FROM "qc_lots" physical_lot
        JOIN "qc_incomings" physical_incoming ON physical_incoming."id" = physical_lot."incoming_id"
        WHERE physical_lot."receipt_item_id" = COALESCE(pri."reversal_of_item_id", pri."id")
          AND physical_incoming."coverage_rule" = 'COUNT'
      )
    GROUP BY pri."po_item_id"
  ), coverage_corrections AS (
    SELECT prqc."po_item_id",
      SUM(CASE prqc."source_kind"
        WHEN 'REJECT_REPLACE' THEN -ABS(prqc."delta_qty")
        WHEN 'REJECT_REPLACE_REVERSAL' THEN ABS(prqc."delta_qty")
        ELSE prqc."delta_qty"
      END) AS net_correction_qty
    FROM "purchase_receipt_quantity_corrections" prqc
    WHERE prqc."po_item_id" IN (SELECT "id" FROM scope)
    GROUP BY prqc."po_item_id"
  ), supplier_coverage AS (
    SELECT scope."id" AS po_item_id,
      GREATEST(
        scope."ordered_qty" - scope."cancelled_qty"
        - COALESCE(cr.net_receipt_qty, 0) - COALESCE(cc.net_correction_qty, 0) - COALESCE(cr.net_missing_qty, 0),
        0
      ) AS open_qty
    FROM scope
    LEFT JOIN coverage_receipts cr ON cr."po_item_id" = scope."id"
    LEFT JOIN coverage_corrections cc ON cc."po_item_id" = scope."id"
  )
  SELECT COALESCE(array_agg(po_item_id ORDER BY po_item_id), '{}'::text[]) INTO closed_ids
  FROM supplier_coverage
  WHERE open_qty = 0;

  closed_count := COALESCE(array_length(closed_ids, 1), 0);

  -- 3.1 Lock the allocations of both kinds. The eligible count is the count of the conversion rows only.
  PERFORM a."id"
  FROM "po_work_order_allocations" a
  WHERE a."po_item_id" = ANY (closed_ids)
  FOR UPDATE OF a;

  SELECT count(*) INTO eligible_count
  FROM (
    SELECT a."id"
    FROM "po_work_order_allocations" a
    JOIN "purchase_order_items" i ON i."id" = a."po_item_id"
    WHERE i."item_unit_ratio_n" IS NOT NULL
      AND i."item_unit_ratio_d" IS NOT NULL
      AND i."item_unit_ratio_n" <> i."item_unit_ratio_d"
      AND a."cancelled_line_qty" > 0
      AND NOT (a."po_item_id" = ANY (closed_ids))
    FOR UPDATE OF a
  ) locked;

  -- 3.2 Refuse the whole migration when an exact value is above allocated_qty. A closed line is not in this refusal: the
  -- replay does not convert the old stored value.
  SELECT string_agg(a."id", ', ' ORDER BY a."id") INTO over_ids
  FROM "po_work_order_allocations" a
  JOIN "purchase_order_items" i ON i."id" = a."po_item_id"
  WHERE i."item_unit_ratio_n" IS NOT NULL
    AND i."item_unit_ratio_d" IS NOT NULL
    AND i."item_unit_ratio_n" <> i."item_unit_ratio_d"
    AND a."cancelled_line_qty" > 0
    AND NOT (a."po_item_id" = ANY (closed_ids))
    AND a."cancelled_line_qty" * i."item_unit_ratio_n" > a."allocated_qty" * i."item_unit_ratio_d";

  IF over_ids IS NOT NULL THEN
    RAISE EXCEPTION 'po_allocation_cancel_unit: the converted cancel is above allocated_qty for allocations %', over_ids
      USING ERRCODE = 'check_violation';
  END IF;

  -- 3.3 The new cancelled_qty of an open line: allocated_qty when the exact value equals it, else the exact value rounded
  -- half up to 2 decimals in whole cents. Update only where it differs; one audit row per updated allocation.
  -- cancelled_line_qty keeps the old running total.
  WITH computed AS (
    SELECT a."id",
           a."work_order_id",
           a."po_item_id",
           a."cancelled_qty" AS old_cancelled_qty,
           a."cancelled_line_qty" AS cancelled_line_qty,
           CASE
             WHEN a."cancelled_line_qty" * i."item_unit_ratio_n" = a."allocated_qty" * i."item_unit_ratio_d"
               THEN a."allocated_qty"
             ELSE div(200 * a."cancelled_line_qty" * i."item_unit_ratio_n" + i."item_unit_ratio_d", 2 * i."item_unit_ratio_d") * 0.01
           END AS new_cancelled_qty,
           i."item_unit_ratio_n" AS ratio_n,
           i."item_unit_ratio_d" AS ratio_d
    FROM "po_work_order_allocations" a
    JOIN "purchase_order_items" i ON i."id" = a."po_item_id"
    WHERE i."item_unit_ratio_n" IS NOT NULL
      AND i."item_unit_ratio_d" IS NOT NULL
      AND i."item_unit_ratio_n" <> i."item_unit_ratio_d"
      AND a."cancelled_line_qty" > 0
      AND NOT (a."po_item_id" = ANY (closed_ids))
  ), changed AS (
    UPDATE "po_work_order_allocations" a
    SET "cancelled_qty" = c.new_cancelled_qty
    FROM computed c
    WHERE a."id" = c."id"
      AND c.new_cancelled_qty <> c.old_cancelled_qty
    RETURNING c."id", c."work_order_id", c."po_item_id", c.old_cancelled_qty, c.new_cancelled_qty, c.cancelled_line_qty, c.ratio_n, c.ratio_d
  )
  INSERT INTO "po_allocation_cancel_repairs"
    ("id", "allocation_id", "work_order_id", "po_item_id", "old_cancelled_qty", "new_cancelled_qty",
     "old_cancelled_line_qty", "new_cancelled_line_qty", "ratio_n", "ratio_d", "repaired_at")
  SELECT gen_random_uuid()::text, "id", "work_order_id", "po_item_id", old_cancelled_qty, new_cancelled_qty,
         cancelled_line_qty, cancelled_line_qty, ratio_n, ratio_d, NOW() AT TIME ZONE 'UTC'
  FROM changed;

  GET DIAGNOSTICS changed_count = ROW_COUNT;

  -- 3.4 The eligible and the changed counts (changed = audit rows of the conversion).
  RAISE NOTICE 'po_allocation_cancel_unit: % eligible rows, % changed rows', eligible_count, changed_count;

  -- 3.5 The replay of the close storage rule on each closed line (Q-D9-2). Every cent below is an integer, so each compare is
  -- exact. Per line: C = the line cancelled_qty in cents; the allocations are open and walk in the stable order (created_at,
  -- id). The exact line remainder of an allocation is e = allocated cents * d / n. With pa_prev and pa_incl the sum of the
  -- allocated cents before and with the allocation:
  --   P = min(C, half_up(sum e))                      the allocation part
  --   closed:  pa_incl * d <= P * n                   (the walk closes it)
  --   partial: not closed and pa_prev * d < P * n     (the next one; fill f = P - pa_prev * d / n; the walk stops)
  --   share of the partial one = floor(f); share of a closed one = floor(e) + 1 cent for the T = P - share(partial) - sum floor(e)
  --   closed allocations with the largest fractional part first, ties in the stable order.
  -- A closed allocation stores cancelled_qty = allocated_qty. The partly filled one stores its share and half_up(share * n / d)
  -- (allocated_qty when equal). The allocations after the stop store 0 in both columns.
  WITH alloc AS (
    SELECT a."id", a."work_order_id", a."po_item_id", a."created_at",
           a."allocated_qty", a."cancelled_qty" AS old_cancelled_qty, a."cancelled_line_qty" AS old_cancelled_line_qty,
           i."item_unit_ratio_n" AS n, i."item_unit_ratio_d" AS d,
           trunc(i."cancelled_qty" * 100) AS c_cents,
           trunc(a."allocated_qty" * 100) AS a_cents,
           SUM(trunc(a."allocated_qty" * 100)) OVER (PARTITION BY a."po_item_id" ORDER BY a."created_at", a."id"
             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS pa_incl,
           SUM(trunc(a."allocated_qty" * 100)) OVER (PARTITION BY a."po_item_id") AS pa_total
    FROM "po_work_order_allocations" a
    JOIN "purchase_order_items" i ON i."id" = a."po_item_id"
    WHERE a."po_item_id" = ANY (closed_ids)
  ), parted AS (
    SELECT alloc.*,
           alloc.pa_incl - alloc.a_cents AS pa_prev,
           LEAST(alloc.c_cents, div(2 * alloc.pa_total * alloc.d + alloc.n, 2 * alloc.n)) AS p_cents
    FROM alloc
  ), walked AS (
    SELECT parted.*,
           (parted.pa_incl * parted.d <= parted.p_cents * parted.n) AS is_closed,
           (parted.pa_incl * parted.d > parted.p_cents * parted.n AND parted.pa_prev * parted.d < parted.p_cents * parted.n) AS is_partial
    FROM parted
  ), shares AS (
    SELECT walked.*,
           CASE WHEN walked.is_closed THEN div(walked.a_cents * walked.d, walked.n) ELSE 0 END AS floor_cents,
           CASE WHEN walked.is_partial THEN div(walked.p_cents * walked.n - walked.pa_prev * walked.d, walked.n) ELSE 0 END AS partial_cents
    FROM walked
  ), totals AS (
    SELECT shares.*,
           SUM(shares.floor_cents) OVER (PARTITION BY shares.po_item_id) AS floor_sum,
           SUM(shares.partial_cents) OVER (PARTITION BY shares.po_item_id) AS partial_sum,
           row_number() OVER (PARTITION BY shares.po_item_id, shares.is_closed
             ORDER BY mod(shares.a_cents * shares.d, shares.n) DESC, shares.created_at, shares.id) AS fraction_rank
    FROM shares
  ), stored AS (
    SELECT totals.*,
           CASE
             WHEN totals.is_closed THEN totals.floor_cents
               + CASE WHEN totals.fraction_rank <= totals.p_cents - totals.partial_sum - totals.floor_sum THEN 1 ELSE 0 END
             WHEN totals.is_partial THEN totals.partial_cents
             ELSE 0
           END AS new_line_cents
    FROM totals
  ), computed AS (
    SELECT stored."id", stored."work_order_id", stored."po_item_id", stored.old_cancelled_qty, stored.old_cancelled_line_qty,
           stored.n AS ratio_n, stored.d AS ratio_d,
           stored.new_line_cents * 0.01 AS new_cancelled_line_qty,
           CASE
             WHEN stored.is_closed THEN stored."allocated_qty"
             WHEN stored.is_partial AND stored.new_line_cents > 0
               THEN CASE
                 WHEN stored.new_line_cents * stored.n = stored.a_cents * stored.d THEN stored."allocated_qty"
                 ELSE div(2 * stored.new_line_cents * stored.n + stored.d, 2 * stored.d) * 0.01
               END
             ELSE 0
           END AS new_cancelled_qty
    FROM stored
  ), changed AS (
    UPDATE "po_work_order_allocations" a
    SET "cancelled_qty" = c.new_cancelled_qty, "cancelled_line_qty" = c.new_cancelled_line_qty
    FROM computed c
    WHERE a."id" = c."id"
      AND (c.new_cancelled_qty <> c.old_cancelled_qty OR c.new_cancelled_line_qty <> c.old_cancelled_line_qty)
    RETURNING c."id", c."work_order_id", c."po_item_id", c.old_cancelled_qty, c.new_cancelled_qty,
              c.old_cancelled_line_qty, c.new_cancelled_line_qty, c.ratio_n, c.ratio_d
  )
  INSERT INTO "po_allocation_cancel_repairs"
    ("id", "allocation_id", "work_order_id", "po_item_id", "old_cancelled_qty", "new_cancelled_qty",
     "old_cancelled_line_qty", "new_cancelled_line_qty", "ratio_n", "ratio_d", "repaired_at")
  SELECT gen_random_uuid()::text, "id", "work_order_id", "po_item_id", old_cancelled_qty, new_cancelled_qty,
         old_cancelled_line_qty, new_cancelled_line_qty, ratio_n, ratio_d, NOW() AT TIME ZONE 'UTC'
  FROM changed;

  GET DIAGNOSTICS closed_changed_count = ROW_COUNT;

  -- Post-condition of the close rule (flow.md, condition 1): the shares of a closed line add up to P. The proof keeps the cents
  -- left between 0 and the number of closed allocations; a line that breaks it stops the whole migration (it rolls back).
  SELECT string_agg(i."id", ', ' ORDER BY i."id") INTO bad_ids
  FROM "purchase_order_items" i
  JOIN (
    SELECT a."po_item_id", SUM(a."cancelled_line_qty") * 100 AS share_cents, SUM(a."allocated_qty") * 100 AS allocated_cents
    FROM "po_work_order_allocations" a
    WHERE a."po_item_id" = ANY (closed_ids)
    GROUP BY a."po_item_id"
  ) t ON t."po_item_id" = i."id"
  WHERE t.share_cents <> LEAST(
    trunc(i."cancelled_qty" * 100),
    div(2 * t.allocated_cents * i."item_unit_ratio_d" + i."item_unit_ratio_n", 2 * i."item_unit_ratio_n")
  );

  IF bad_ids IS NOT NULL THEN
    RAISE EXCEPTION 'po_allocation_cancel_unit: the close rule cannot split the cancel of the lines %', bad_ids
      USING ERRCODE = 'check_violation';
  END IF;

  -- 3.6 The closed lines and the updated allocations of the replay (updated = audit rows of the replay: one per updated allocation).
  RAISE NOTICE 'po_allocation_cancel_unit: % closed lines, % changed rows', closed_count, closed_changed_count;
END
$$;

COMMIT;
