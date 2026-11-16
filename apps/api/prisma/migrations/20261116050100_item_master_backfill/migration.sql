-- Item master backfill (docs/modules/inventory/item-master/data.md "Backfill"; plan N2 file 2 of 3).
-- Hand-written folder (L072). Runs after 20261116050000_item_master_tables and before
-- 20261116050200_item_master_fk_retarget. One transaction: a failed precondition raises and nothing
-- is applied. Reads the old tables only; writes the new item tables and the new item_id columns of
-- stock_movements and stock_condition_documents. No old table, column, or index is dropped,
-- renamed, or written (K1, K9, L014). Set-based SQL only. Every statement uses the columns of the
-- current schema.prisma (L096).
--
-- Order:
--   0. Mapping work tables (session temp tables, dropped at the end).
--   1. Preconditions BF-P1, BF-P3..BF-P12 (DO blocks; each one names its failing rows) and the
--      BF-P2 run-log notices (one per summed stock key; not a stop).
--   2. Categories, items, role rows, legacy refs, SKU registry, KA-0.4MM tombstone.
--   3. item_stocks, item_issuances, stock_movements.item_id, stock_condition_documents.item_id.

-- ---------------------------------------------------------------------------------------------
-- 0. Mapping
-- ---------------------------------------------------------------------------------------------

-- FG KA-0.4MM is not migrated (Q2): only its catalog tombstone and its SKU registry row are kept.
CREATE TEMP TABLE "_im_ka" AS
SELECT f."id", f."code" FROM "finish_goods" f WHERE f."code" = 'KA-0.4MM';

-- One row per old FG or RM row that migrates, with the id of its item. A pair (raw_materials.paired_fg_id)
-- maps both rows to the FG id. An RM paired to KA-0.4MM keeps its own id (BF-P4 stops that case anyway).
CREATE TEMP TABLE "_im_src" AS
SELECT 'FG'::"ItemLegacySource" AS "source", f."id" AS "source_id", f."slug" AS "source_slug",
       f."code" AS "source_code", f."name", f."id" AS "item_id"
FROM "finish_goods" f
WHERE f."id" NOT IN (SELECT "id" FROM "_im_ka")
UNION ALL
SELECT 'RM'::"ItemLegacySource", r."id", r."slug", r."barcode", r."name",
       CASE WHEN r."paired_fg_id" IS NOT NULL AND r."paired_fg_id" NOT IN (SELECT "id" FROM "_im_ka")
            THEN r."paired_fg_id" ELSE r."id" END
FROM "raw_materials" r;

-- One row per item: its FG and RM source, canonical slug and SKU (from F for a pair), and the
-- merge matrix of data.md for deleted_at and the two removed_at values.
CREATE TEMP TABLE "_im_item" AS
SELECT x."item_id", x."fg_id", x."rm_id",
       COALESCE(f."code", r."barcode") AS "sku",
       COALESCE(f."slug", r."slug") AS "slug",
       CASE WHEN (f."id" IS NOT NULL AND f."deleted_at" IS NULL) OR (r."id" IS NOT NULL AND r."deleted_at" IS NULL)
            THEN NULL ELSE GREATEST(f."deleted_at", r."deleted_at") END AS "deleted_at",
       CASE WHEN f."id" IS NOT NULL AND f."deleted_at" IS NOT NULL AND r."id" IS NOT NULL AND r."deleted_at" IS NULL
            THEN f."deleted_at" END AS "fg_removed_at",
       CASE WHEN r."id" IS NOT NULL AND r."deleted_at" IS NOT NULL AND f."id" IS NOT NULL AND f."deleted_at" IS NULL
            THEN r."deleted_at" END AS "rm_removed_at"
FROM (
  SELECT "item_id",
         MAX("source_id") FILTER (WHERE "source" = 'FG') AS "fg_id",
         MAX("source_id") FILTER (WHERE "source" = 'RM') AS "rm_id"
  FROM "_im_src" GROUP BY "item_id"
) x
LEFT JOIN "finish_goods" f ON f."id" = x."fg_id"
LEFT JOIN "raw_materials" r ON r."id" = x."rm_id";

ALTER TABLE "_im_item" ADD COLUMN "fg_active" BOOLEAN, ADD COLUMN "rm_active" BOOLEAN;
UPDATE "_im_item" SET "fg_active" = ("fg_id" IS NOT NULL AND "fg_removed_at" IS NULL),
                      "rm_active" = ("rm_id" IS NOT NULL AND "rm_removed_at" IS NULL);

-- The 5 overlapping stock keys of Q3 (pair codes KTB-GOR, KTB-HOL, KTB-NO1, KTB-OTB, A10M-HOL;
-- warehouse Pusat SBY; GOOD; 2026-08). Where the FG and RM balances are both nonzero, the FG row
-- (qty and qty_before) is kept and these RM rows are not migrated (BF-P2, RC3). One side zero at
-- such a key follows the general rule (the nonzero side), so it is not listed here.
CREATE TEMP TABLE "_im_q3" AS
SELECT rs."id" AS "rm_stock_id"
FROM "rm_stocks" rs
JOIN "_im_item" i ON i."rm_id" = rs."rm_id" AND i."fg_id" IS NOT NULL
JOIN "finish_goods" f ON f."id" = i."fg_id"
JOIN "warehouses" w ON w."id" = rs."location_id"
WHERE f."code" IN ('KTB-GOR', 'KTB-HOL', 'KTB-NO1', 'KTB-OTB', 'A10M-HOL')
  AND w."name" = 'Pusat SBY'
  AND rs."stock_condition" = 'GOOD'
  AND rs."period_month" = DATE '2026-08-01'
  AND rs."qty" <> 0
  AND EXISTS (SELECT 1 FROM "fg_stocks" fs
              WHERE fs."fg_id" = i."fg_id" AND fs."location_id" = rs."location_id"
                AND fs."stock_condition" = rs."stock_condition" AND fs."period_month" = rs."period_month"
                AND fs."qty" <> 0);

-- BF-P7: rows of stock_movements and stock_condition_documents that resolve to no migrated FG or RM
-- and that the production run log decided to keep with a null item_id (RC6). Empty until such a
-- decision exists; the release runbook adds the decided rows here before production.
CREATE TEMP TABLE "_im_bf_p7_decided" ("table_name" TEXT NOT NULL, "row_id" TEXT NOT NULL);

-- ---------------------------------------------------------------------------------------------
-- 1. Preconditions (data.md "Backfill"). Each block raises with the failing rows; nothing applies.
-- ---------------------------------------------------------------------------------------------

-- BF-P1: no FG code equals an RM barcode unless the two rows are a pair, Trash included (IM1).
-- FG KA-0.4MM is not migrated, so its code may equal the barcode of the RM that stays (Q2).
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(format('FG %s / RM %s code %s', f."id", r."id", f."code"), '; ' ORDER BY f."code")
    INTO failing
  FROM "finish_goods" f
  JOIN "raw_materials" r ON r."barcode" = f."code"
  WHERE f."id" NOT IN (SELECT "id" FROM "_im_ka")
    AND r."paired_fg_id" IS DISTINCT FROM f."id";
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P1: FG code equals the barcode of an RM that is not its pair: %', failing;
  END IF;
END;
$$;

-- BF-P2 (no longer a stop, user decisions 2026-11-15): every pair key (location, condition, period)
-- where the FG and RM balances are both nonzero, outside the Q3 keys above, is summed in item_stocks
-- (section 3). Each summed key is listed in the run log, one notice per key.
DO $$
DECLARE k RECORD;
BEGIN
  FOR k IN
    SELECT i."item_id", i."sku", fs."location_id", fs."stock_condition", fs."period_month",
           fs."qty" AS "fg_qty", rs."qty" AS "rm_qty"
    FROM "_im_item" i
    JOIN "fg_stocks" fs ON fs."fg_id" = i."fg_id"
    JOIN "rm_stocks" rs ON rs."rm_id" = i."rm_id" AND rs."location_id" = fs."location_id"
     AND rs."stock_condition" = fs."stock_condition" AND rs."period_month" = fs."period_month"
    WHERE fs."qty" <> 0 AND rs."qty" <> 0
      AND rs."id" NOT IN (SELECT "rm_stock_id" FROM "_im_q3")
    ORDER BY i."sku", fs."location_id", fs."stock_condition", fs."period_month"
  LOOP
    RAISE NOTICE 'item_master_backfill BF-P2: summed key item % (%) at % % %: FG qty %, RM qty %',
      k."item_id", k."sku", k."location_id", k."stock_condition", k."period_month", k."fg_qty", k."rm_qty";
  END LOOP;
END;
$$;

-- BF-P3: for every pair, no (channel, year, month) where the FG and RM issuances are both nonzero.
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(format('item %s (%s) channel %s %s-%s: FG %s, RM %s', i."item_id", i."sku", fi."channel_id",
           fi."year", fi."month", fi."qty", ri."qty"), '; ' ORDER BY i."sku", fi."year", fi."month")
    INTO failing
  FROM "_im_item" i
  JOIN "fg_issuances" fi ON fi."fg_id" = i."fg_id"
  JOIN "rm_issuances" ri ON ri."rm_id" = i."rm_id" AND ri."channel_id" = fi."channel_id"
   AND ri."year" = fi."year" AND ri."month" = fi."month"
  WHERE fi."qty" <> 0 AND ri."qty" <> 0;
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P3: pair with a nonzero FG and RM issuance at one key: %', failing;
  END IF;
END;
$$;

-- BF-P4: FG KA-0.4MM is in Trash. Its allowed child rows: fg_issuances and fg_stocks rows with qty 0 (both
-- stay in the old tables), its own 1:1 recipe whose only line is the RM with the same code ×1, and its
-- forecast parameter (both removed after the tombstone snapshot, section 2). Any other child row stops.
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(c."what", '; ' ORDER BY c."what") INTO failing
  FROM (
    SELECT format('FG %s KA-0.4MM is not in Trash', k."id") AS "what"
      FROM "_im_ka" k JOIN "finish_goods" f ON f."id" = k."id" WHERE f."deleted_at" IS NULL
    UNION ALL SELECT format('%s rows in %s', COUNT(*), t."tbl") FROM (
      SELECT 'forecasts' AS "tbl" FROM "forecasts" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka")
      UNION ALL SELECT 'fg_safety_stocks' FROM "fg_safety_stocks" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka")
      UNION ALL SELECT 'fg_recipes (not the 1:1 recipe of RM KA-0.4MM x1)' FROM "fg_recipes" rc
        JOIN "_im_ka" k ON k."id" = rc."fg_id"
        WHERE (SELECT COUNT(*) FROM "fg_recipe_items" ri WHERE ri."fg_id" = rc."fg_id") <> 1
           OR NOT EXISTS (SELECT 1 FROM "fg_recipe_items" ri JOIN "raw_materials" r ON r."id" = ri."rm_id"
                          WHERE ri."fg_id" = rc."fg_id" AND r."barcode" = k."code" AND ri."quantity" = 1)
      UNION ALL SELECT 'fg_recipe_items without a recipe' FROM "fg_recipe_items" ri
        WHERE ri."fg_id" IN (SELECT "id" FROM "_im_ka")
          AND NOT EXISTS (SELECT 1 FROM "fg_recipes" rc WHERE rc."fg_id" = ri."fg_id")
      UNION ALL SELECT 'prodev_projection_members' FROM "prodev_projection_members"
        WHERE "fg_id" IN (SELECT "id" FROM "_im_ka") OR "reference_fg_id" IN (SELECT "id" FROM "_im_ka")
      UNION ALL SELECT 'discontinue_anchors' FROM "discontinue_anchors" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka")
      UNION ALL SELECT 'qc_handover_items' FROM "qc_handover_items" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka")
      UNION ALL SELECT 'fg_stocks (qty not 0)' FROM "fg_stocks" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka") AND "qty" <> 0
      UNION ALL SELECT 'raw_materials.paired_fg_id' FROM "raw_materials" WHERE "paired_fg_id" IN (SELECT "id" FROM "_im_ka")
      UNION ALL SELECT 'stock_movements' FROM "stock_movements"
        WHERE "entity_type" = 'FG' AND "entity_id" IN (SELECT "id" FROM "_im_ka")
      UNION ALL SELECT 'stock_condition_documents' FROM "stock_condition_documents"
        WHERE "entity_type" = 'FG' AND "entity_id" IN (SELECT "id" FROM "_im_ka")
    ) t GROUP BY t."tbl"
  ) c;
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P4: FG KA-0.4MM must be in Trash with only fg_issuances, zero fg_stocks, its 1:1 recipe, and its forecast parameter: %', failing;
  END IF;
END;
$$;

-- BF-P5: every migrated FG and RM row has a non-blank FG code or RM barcode and a non-blank name (L131).
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(format('%s %s slug %s', s."source", s."source_id", s."source_slug"), '; ' ORDER BY s."source_slug")
    INTO failing
  FROM "_im_src" s
  WHERE s."source_code" IS NULL OR s."source_code" !~ '[^[:space:]]'
     OR s."name" IS NULL OR s."name" !~ '[^[:space:]]';
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P5: blank FG code, RM barcode, or name: %', failing;
  END IF;
END;
$$;

-- BF-P6: no two rows that become separate items share a slug.
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(format('slug %s on items %s', d."slug", d."ids"), '; ' ORDER BY d."slug") INTO failing
  FROM (SELECT "slug", string_agg("item_id", ', ' ORDER BY "item_id") AS "ids"
        FROM "_im_item" GROUP BY "slug" HAVING COUNT(*) > 1) d;
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P6: separate items share a slug: %', failing;
  END IF;
END;
$$;

-- BF-P7: every stock_movements and stock_condition_documents row resolves to a migrated FG or RM id,
-- or is listed in _im_bf_p7_decided.
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(o."what", '; ' ORDER BY o."what") INTO failing
  FROM (
    SELECT format('stock_movements %s (%s %s)', m."id", m."entity_type", m."entity_id") AS "what"
    FROM "stock_movements" m
    WHERE NOT EXISTS (SELECT 1 FROM "_im_src" s WHERE s."source_id" = m."entity_id" AND s."source"::TEXT = m."entity_type"::TEXT)
      AND NOT EXISTS (SELECT 1 FROM "_im_bf_p7_decided" d WHERE d."table_name" = 'stock_movements' AND d."row_id" = m."id"::TEXT)
    UNION ALL
    SELECT format('stock_condition_documents %s (%s %s)', c."id", c."entity_type", c."entity_id")
    FROM "stock_condition_documents" c
    WHERE NOT EXISTS (SELECT 1 FROM "_im_src" s WHERE s."source_id" = c."entity_id" AND s."source"::TEXT = c."entity_type"::TEXT)
      AND NOT EXISTS (SELECT 1 FROM "_im_bf_p7_decided" d WHERE d."table_name" = 'stock_condition_documents' AND d."row_id" = c."id"::TEXT)
  ) o;
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P7: posted rows without an FG or RM and without a decision: %', failing;
  END IF;
END;
$$;

-- BF-P8: after the mapping, every item with an active FG role has whole quantities in item_stocks and
-- item_issuances, and every nonzero HOLD balance belongs to an item with an active RM role. No rounding.
-- FG quantities are integers already, so only the RM rows that migrate can break it.
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(o."what", '; ' ORDER BY o."what") INTO failing
  FROM (
    SELECT format('item %s (%s) stock %s %s %s qty %s qty_before %s', i."item_id", i."sku", rs."location_id",
             rs."stock_condition", rs."period_month", rs."qty", rs."qty_before") AS "what"
    FROM "_im_item" i JOIN "rm_stocks" rs ON rs."rm_id" = i."rm_id"
    WHERE i."fg_active" AND rs."id" NOT IN (SELECT "rm_stock_id" FROM "_im_q3")
      AND (rs."qty" <> trunc(rs."qty") OR rs."qty_before" <> trunc(rs."qty_before"))
    UNION ALL
    SELECT format('item %s (%s) issuance channel %s %s-%s qty %s', i."item_id", i."sku", ri."channel_id",
             ri."year", ri."month", ri."qty")
    FROM "_im_item" i JOIN "rm_issuances" ri ON ri."rm_id" = i."rm_id"
    WHERE i."fg_active" AND ri."qty" <> trunc(ri."qty")
    UNION ALL
    SELECT format('item %s (%s) HOLD balance %s at %s %s without an active RM role', i."item_id", i."sku",
             rs."qty", rs."location_id", rs."period_month")
    FROM "_im_item" i JOIN "rm_stocks" rs ON rs."rm_id" = i."rm_id"
    WHERE NOT i."rm_active" AND rs."stock_condition" = 'HOLD' AND rs."qty" <> 0
  ) o;
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P8: role invariant broken after the mapping: %', failing;
  END IF;
END;
$$;

-- BF-P9: no canonical item slug equals a legacy slug (item_legacy_refs.source_slug) of another item (IM21).
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(format('slug %s is the slug of item %s and a legacy %s slug of item %s', i."slug", i."item_id",
           s."source", s."item_id"), '; ' ORDER BY i."slug") INTO failing
  FROM "_im_item" i
  JOIN "_im_src" s ON s."source_slug" = i."slug" AND s."item_id" <> i."item_id";
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P9: canonical slug equals a legacy slug of another item: %', failing;
  END IF;
END;
$$;

-- BF-P10: after the mapping, every member of an OPEN Prodev projection is FG-only (no active RM role, IM12).
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(format('item %s (%s) in projection %s', i."item_id", i."sku", m."projection_id"), '; '
           ORDER BY i."sku") INTO failing
  FROM "prodev_projection_members" m
  JOIN "prodev_projections" p ON p."id" = m."projection_id" AND p."status" = 'OPEN'
  JOIN "_im_item" i ON i."item_id" = m."fg_id"
  WHERE i."rm_active";
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P10: open Prodev member with an active RM role: %', failing;
  END IF;
END;
$$;

-- BF-P11: after the mapping, no item with an active FG role has a fractional obligation
-- (flow.md#fractional-obligation). The stock and issuance part is BF-P8. Only a merged pair can hold
-- RM documents, which still carry the RM id here (the retarget remaps them in file 3).
--   open PO line: PO not RECEIVED or CANCELLED; ordered, cancelled, or a received quantity fractional;
--   QC incoming not INSPECTION_COMPLETED or CANCELLED: item quantities, lot quantities, counts;
--   QC lot with custody left (GOOD, HOLD, allocated GOOD, or outstanding loan): lot quantities;
--   QC handover not REJECTED, CANCELLED, or REVERSED (RECEIVED can still be reversed): item quantity;
--   QC issue not REVERSED (its events can still be reversed): issued, returned, settled, return, settlement.
DO $$
DECLARE failing TEXT;
BEGIN
  WITH fg_rm AS (
    SELECT "item_id", "sku", "rm_id" FROM "_im_item" WHERE "fg_active" AND "rm_id" IS NOT NULL
  ),
  open_incoming AS (
    SELECT "id" FROM "qc_incomings" WHERE "status" NOT IN ('INSPECTION_COMPLETED', 'CANCELLED')
  ),
  open_lot AS (
    SELECT l.* FROM "qc_lots" l
    WHERE l."incoming_id" IN (SELECT "id" FROM open_incoming)
       OR l."good_qty" + l."hold_qty" + l."allocated_good_qty" + l."loan_outstanding_qty" <> 0
  ),
  obligation AS (
    SELECT poi."rm_id", format('PO line %s', poi."id") AS "what"
    FROM "purchase_order_items" poi
    JOIN "purchase_orders" po ON po."id" = poi."po_id" AND po."status" NOT IN ('RECEIVED', 'CANCELLED')
    WHERE poi."ordered_qty" <> trunc(poi."ordered_qty") OR poi."cancelled_qty" <> trunc(poi."cancelled_qty")
       OR EXISTS (SELECT 1 FROM "purchase_receipt_items" pri WHERE pri."po_item_id" = poi."id"
                    AND (pri."qty" <> trunc(pri."qty") OR pri."missing_qty" <> trunc(pri."missing_qty")))
    UNION ALL
    SELECT qi."rm_id", format('QC incoming item %s', qi."id")
    FROM "qc_incoming_items" qi
    WHERE qi."incoming_id" IN (SELECT "id" FROM open_incoming)
      AND (qi."sj_qty" <> trunc(qi."sj_qty") OR qi."allocated_qty" <> trunc(qi."allocated_qty")
           OR qi."received_qty" <> trunc(qi."received_qty"))
    UNION ALL
    SELECT l."rm_id", format('QC lot %s', l."lot_code")
    FROM open_lot l
    WHERE l."received_qty" <> trunc(l."received_qty") OR l."accepted_qty" <> trunc(l."accepted_qty")
       OR l."good_qty" <> trunc(l."good_qty") OR l."hold_qty" <> trunc(l."hold_qty")
       OR l."reject_qty" <> trunc(l."reject_qty") OR l."allocated_good_qty" <> trunc(l."allocated_good_qty")
       OR l."issued_permanent_qty" <> trunc(l."issued_permanent_qty")
       OR l."loan_outstanding_qty" <> trunc(l."loan_outstanding_qty") OR l."handed_over_qty" <> trunc(l."handed_over_qty")
    UNION ALL
    SELECT l."rm_id", format('QC count %s', c."id")
    FROM "qc_counts" c JOIN "qc_lots" l ON l."id" = c."lot_id"
    WHERE c."incoming_id" IN (SELECT "id" FROM open_incoming)
      AND (c."expected_qty" <> trunc(c."expected_qty") OR c."previous_qty" <> trunc(c."previous_qty")
           OR c."actual_qty" <> trunc(c."actual_qty") OR c."delta_qty" <> trunc(c."delta_qty"))
    UNION ALL
    SELECT l."rm_id", format('QC handover item %s', hi."id")
    FROM "qc_handover_items" hi
    JOIN "qc_handovers" h ON h."id" = hi."handover_id" AND h."status" NOT IN ('REJECTED', 'CANCELLED', 'REVERSED')
    JOIN "qc_lots" l ON l."id" = hi."lot_id"
    WHERE hi."qty" <> trunc(hi."qty")
    UNION ALL
    SELECT l."rm_id", format('QC issue item %s', ii."id")
    FROM "qc_issue_items" ii
    JOIN "qc_issues" qs ON qs."id" = ii."issue_id" AND qs."status" <> 'REVERSED'
    JOIN "qc_lots" l ON l."id" = ii."lot_id"
    WHERE ii."issued_qty" <> trunc(ii."issued_qty") OR ii."returned_qty" <> trunc(ii."returned_qty")
       OR ii."settled_qty" <> trunc(ii."settled_qty")
       OR EXISTS (SELECT 1 FROM "qc_returns" rt WHERE rt."issue_item_id" = ii."id" AND rt."qty" <> trunc(rt."qty"))
       OR EXISTS (SELECT 1 FROM "qc_loan_settlements" st WHERE st."issue_item_id" = ii."id" AND st."qty" <> trunc(st."qty"))
  )
  SELECT string_agg(format('item %s (%s): %s', f."item_id", f."sku", o."what"), '; ' ORDER BY f."sku", o."what")
    INTO failing
  FROM obligation o JOIN fg_rm f ON f."rm_id" = o."rm_id";
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P11: fractional obligation on an item with an active FG role: %', failing;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Categories, items, role rows, legacy refs, SKU registry, tombstone
-- ---------------------------------------------------------------------------------------------

-- Categories: one item_categories row per name in either list (trimmed, case-insensitive). The FG
-- row's name and slug win; a slug taken by another name gets a numeric suffix. New ids (remap below).
CREATE TEMP TABLE "_im_cat_src" AS
SELECT 'FG' AS "kind", c."id" AS "old_id", btrim(c."name") AS "name", c."slug", lower(btrim(c."name")) AS "name_key"
FROM "finish_good_categories" c
UNION ALL
SELECT 'RM', c."id", btrim(c."name"), c."slug", lower(btrim(c."name"))
FROM "raw_mat_categories" c;

CREATE TEMP TABLE "_im_cat" AS
SELECT g."name_key", g."name",
       CASE WHEN g."rn" = 1 THEN g."slug" ELSE g."slug" || '-' || g."rn" END AS "slug"
FROM (
  SELECT d.*, row_number() OVER (PARTITION BY d."slug" ORDER BY d."name_key") AS "rn"
  FROM (
    SELECT DISTINCT ON ("name_key") "name_key", "name", "slug"
    FROM "_im_cat_src" ORDER BY "name_key", ("kind" = 'FG') DESC, "old_id"
  ) d
) g;

-- BF-P12: after the suffixing, no two categories end with the same slug (item_categories_slug_key).
-- A suffixed slug (`x-2`) can equal the own slug of another category.
DO $$
DECLARE failing TEXT;
BEGIN
  SELECT string_agg(format('slug %s: %s', d."slug", d."names"), '; ' ORDER BY d."slug") INTO failing
  FROM (
    SELECT c."slug", string_agg(format('"%s"', c."name"), ', ' ORDER BY c."name_key") AS "names"
    FROM "_im_cat" c
    GROUP BY c."slug"
    HAVING count(*) > 1
  ) d;
  IF failing IS NOT NULL THEN
    RAISE EXCEPTION 'item_master_backfill BF-P12: category slug collision after suffixing: %', failing;
  END IF;
END;
$$;

INSERT INTO "item_categories" ("slug", "name", "updated_at")
SELECT "slug", "name", CURRENT_TIMESTAMP FROM "_im_cat" ORDER BY "name_key";

CREATE TEMP TABLE "_im_cat_map" AS
SELECT s."kind", s."old_id", ic."id" AS "new_id"
FROM "_im_cat_src" s
JOIN "_im_cat" c ON c."name_key" = s."name_key"
JOIN "item_categories" ic ON ic."slug" = c."slug";

-- Items (merge matrix): a pair takes id, slug, sku, name, category, unit, is_others, status, and
-- timestamps from F; an RM-only item takes them from R with status ACTIVE.
INSERT INTO "items" ("id", "sku", "slug", "name", "status", "category_id", "unit_id", "is_others", "updated_by",
                     "created_at", "updated_at", "deleted_at")
SELECT i."item_id",
       i."sku",
       i."slug",
       COALESCE(f."name", r."name"),
       CASE WHEN f."id" IS NULL THEN 'ACTIVE'::"ItemStatus"
            WHEN f."status" IN ('PENDING', 'FAVOURITE') THEN 'ACTIVE'::"ItemStatus"
            ELSE f."status"::TEXT::"ItemStatus" END,
       CASE WHEN f."id" IS NOT NULL THEN fc."new_id" ELSE rc."new_id" END,
       COALESCE(f."unit_id", r."unit_id"),
       COALESCE(f."is_others", r."is_others"),
       COALESCE(f."updated_by", r."updated_by"),
       COALESCE(f."created_at", r."created_at"),
       COALESCE(f."updated_at", r."updated_at", r."created_at"),
       i."deleted_at"
FROM "_im_item" i
LEFT JOIN "finish_goods" f ON f."id" = i."fg_id"
LEFT JOIN "raw_materials" r ON r."id" = i."rm_id"
LEFT JOIN "_im_cat_map" fc ON fc."kind" = 'FG' AND fc."old_id" = f."category_id"
LEFT JOIN "_im_cat_map" rc ON rc."kind" = 'RM' AND rc."old_id" = r."raw_mat_categories_id";

INSERT INTO "finish_good_details" ("item_id", "gender", "size_id", "description", "removed_at", "created_at", "updated_at")
SELECT i."item_id", f."gender", f."size_id", f."description", i."fg_removed_at", f."created_at", f."updated_at"
FROM "_im_item" i JOIN "finish_goods" f ON f."id" = i."fg_id";

INSERT INTO "raw_material_details" ("item_id", "min_stock", "removed_at", "created_at", "updated_at")
SELECT i."item_id", r."min_stock", i."rm_removed_at", r."created_at", COALESCE(r."updated_at", r."created_at")
FROM "_im_item" i JOIN "raw_materials" r ON r."id" = i."rm_id";

-- Legacy refs: one row per migrated FG and RM row (IM18).
INSERT INTO "item_legacy_refs" ("source_id", "source", "source_slug", "source_code", "item_id")
SELECT "source_id", "source", "source_slug", "source_code", "item_id" FROM "_im_src";

-- SKU registry (IM1): one row per FG code and RM barcode; a pair that shares its code has one row, and
-- the RM barcode of a merged pair points to the item. FG KA-0.4MM keeps its row with its old FG id
-- unless a migrated item already holds that SKU (the RM KA-0.4MM that stays, Q2).
INSERT INTO "item_sku_registry" ("sku", "item_id")
SELECT "source_code", "item_id" FROM "_im_src"
ORDER BY ("source" = 'FG') DESC, "source_code"
ON CONFLICT ("sku") DO NOTHING;

INSERT INTO "item_sku_registry" ("sku", "item_id")
SELECT "code", "id" FROM "_im_ka"
ON CONFLICT ("sku") DO NOTHING;

-- KA-0.4MM catalog tombstone (IM22): the integration FG catalog shape
-- (packages/shared/src/integration/catalog/fg/fg.schema.ts), read from finish_goods as the live
-- catalog serves it today (modules/integration/catalog/fg/fg.service.ts). Timestamps as ISO 8601 UTC.
INSERT INTO "item_catalog_tombstones" ("fg_id", "sku", "slug", "name", "deleted_at", "snapshot")
SELECT f."id", f."code", f."slug", f."name", f."deleted_at",
       jsonb_build_object(
         'slug', f."slug", 'code', f."code", 'name', f."name", 'gender', f."gender"::TEXT,
         'status', f."status"::TEXT, 'size', sz."size", 'category', fc."name", 'unit', u."name",
         'description', f."description", 'is_others', f."is_others",
         'created_at', to_char(f."created_at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'updated_at', to_char(f."updated_at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'deleted_at', to_char(f."deleted_at", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
FROM "finish_goods" f
JOIN "_im_ka" k ON k."id" = f."id"
LEFT JOIN "finish_good_sizes" sz ON sz."id" = f."size_id"
LEFT JOIN "finish_good_categories" fc ON fc."id" = f."category_id"
LEFT JOIN "units" u ON u."id" = f."unit_id";

-- BF-P4 (user decision 2026-11-15): after the tombstone snapshot, remove the 1:1 recipe and the forecast
-- parameter of FG KA-0.4MM, which would break the retargeted FKs (data.md mapping row FG KA-0.4MM).
-- One notice per removed row kind. These are the only old-table rows this file removes; BF-P4 above
-- has already stopped every other child row.
DO $$
DECLARE removed TEXT;
BEGIN
  WITH d AS (DELETE FROM "fg_recipe_items" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka")
             RETURNING "id", "fg_id", "rm_id", "quantity")
  SELECT string_agg(format('line %s FG %s RM %s qty %s', d."id", d."fg_id", d."rm_id", d."quantity"), '; ' ORDER BY d."id")
    INTO removed FROM d;
  IF removed IS NOT NULL THEN
    RAISE NOTICE 'item_master_backfill BF-P4: removed from fg_recipe_items: %', removed;
  END IF;

  WITH d AS (DELETE FROM "fg_recipes" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka") RETURNING "fg_id")
  SELECT string_agg(format('FG %s', d."fg_id"), '; ' ORDER BY d."fg_id") INTO removed FROM d;
  IF removed IS NOT NULL THEN
    RAISE NOTICE 'item_master_backfill BF-P4: removed from fg_recipes: %', removed;
  END IF;

  WITH d AS (DELETE FROM "finish_good_forecast_params" WHERE "fg_id" IN (SELECT "id" FROM "_im_ka") RETURNING "fg_id")
  SELECT string_agg(format('FG %s', d."fg_id"), '; ' ORDER BY d."fg_id") INTO removed FROM d;
  IF removed IS NOT NULL THEN
    RAISE NOTICE 'item_master_backfill BF-P4: removed from finish_good_forecast_params: %', removed;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. Stock, issuance, movements, condition documents
-- ---------------------------------------------------------------------------------------------

-- item_stocks (BF-P2): one side → copied. Both sides at one key (a pair):
--   both balances nonzero → the sum of both sides (qty and qty_before), listed by the BF-P2 notice;
--     for the Q3 keys the RM row is left out above, so the FG row (qty and qty_before) is kept;
--   one balance zero → the nonzero side (then the side with a nonzero qty_before, then FG).
-- A summed key takes updated_by and updated_at from the side updated last.
INSERT INTO "item_stocks" ("item_id", "location_id", "stock_condition", "period_month", "qty", "qty_before",
                           "updated_by", "updated_at")
SELECT DISTINCT ON (k."item_id", k."location_id", k."stock_condition", k."period_month")
       k."item_id", k."location_id", k."stock_condition", k."period_month",
       CASE WHEN k."nonzero_sides" > 1 THEN k."sum_qty" ELSE k."qty" END,
       CASE WHEN k."nonzero_sides" > 1 THEN k."sum_qty_before" ELSE k."qty_before" END,
       CASE WHEN k."nonzero_sides" > 1 THEN k."last_updated_by" ELSE k."updated_by" END,
       CASE WHEN k."nonzero_sides" > 1 THEN k."last_updated_at" ELSE k."updated_at" END
FROM (
  SELECT c.*,
         COUNT(*) FILTER (WHERE c."qty" <> 0) OVER w AS "nonzero_sides",
         SUM(c."qty") OVER w AS "sum_qty",
         SUM(c."qty_before") OVER w AS "sum_qty_before",
         MAX(c."updated_at") OVER w AS "last_updated_at",
         FIRST_VALUE(c."updated_by") OVER (PARTITION BY c."item_id", c."location_id", c."stock_condition", c."period_month"
                                           ORDER BY c."updated_at" DESC, c."side_rank") AS "last_updated_by"
  FROM (
    SELECT s."item_id", fs."location_id", fs."stock_condition", fs."period_month", fs."qty"::NUMERIC AS "qty",
           fs."qty_before"::NUMERIC AS "qty_before", fs."updated_by", fs."updated_at", 1 AS "side_rank"
    FROM "fg_stocks" fs JOIN "_im_src" s ON s."source" = 'FG' AND s."source_id" = fs."fg_id"
    UNION ALL
    SELECT s."item_id", rs."location_id", rs."stock_condition", rs."period_month", rs."qty", rs."qty_before",
           rs."updated_by", rs."updated_at", 2
    FROM "rm_stocks" rs JOIN "_im_src" s ON s."source" = 'RM' AND s."source_id" = rs."rm_id"
    WHERE rs."id" NOT IN (SELECT "rm_stock_id" FROM "_im_q3")
  ) c
  WINDOW w AS (PARTITION BY c."item_id", c."location_id", c."stock_condition", c."period_month")
) k
ORDER BY k."item_id", k."location_id", k."stock_condition", k."period_month",
         (k."qty" <> 0) DESC, (k."qty_before" <> 0) DESC, k."side_rank";

-- item_issuances: both sides at one key → the nonzero side (BF-P3); locked_at and locked_by from the
-- locked side, or from the later lock when both are locked. FG KA-0.4MM rows stay in the old table.
INSERT INTO "item_issuances" ("item_id", "channel_id", "year", "month", "qty", "locked_at", "locked_by",
                              "created_by", "updated_by", "created_at", "updated_at")
SELECT DISTINCT ON (c."item_id", c."channel_id", c."year", c."month")
       c."item_id", c."channel_id", c."year", c."month", c."qty", c."last_locked_at", c."last_locked_by",
       c."created_by", c."updated_by", c."created_at", c."updated_at"
FROM (
  SELECT u.*,
         MAX(u."locked_at") OVER k AS "last_locked_at",
         FIRST_VALUE(u."locked_by") OVER (PARTITION BY u."item_id", u."channel_id", u."year", u."month"
                                          ORDER BY u."locked_at" DESC NULLS LAST) AS "last_locked_by"
  FROM (
    SELECT s."item_id", fi."channel_id", fi."year", fi."month", fi."qty"::NUMERIC AS "qty", fi."locked_at",
           fi."locked_by", fi."created_by", fi."updated_by", fi."created_at", fi."updated_at", 1 AS "side_rank"
    FROM "fg_issuances" fi JOIN "_im_src" s ON s."source" = 'FG' AND s."source_id" = fi."fg_id"
    UNION ALL
    SELECT s."item_id", ri."channel_id", ri."year", ri."month", ri."qty", ri."locked_at",
           ri."locked_by", ri."created_by", ri."updated_by", ri."created_at", ri."updated_at", 2
    FROM "rm_issuances" ri JOIN "_im_src" s ON s."source" = 'RM' AND s."source_id" = ri."rm_id"
  ) u
  WINDOW k AS (PARTITION BY u."item_id", u."channel_id", u."year", u."month")
) c
ORDER BY c."item_id", c."channel_id", c."year", c."month", (c."qty" <> 0) DESC, c."side_rank";

-- stock_movements and stock_condition_documents: item_id from the legacy refs; entity_type and
-- entity_id stay as posted history. A row listed under BF-P7 keeps a null item_id (RC6).
UPDATE "stock_movements" m SET "item_id" = s."item_id"
FROM "_im_src" s
WHERE s."source_id" = m."entity_id" AND s."source"::TEXT = m."entity_type"::TEXT;

UPDATE "stock_condition_documents" c SET "item_id" = s."item_id"
FROM "_im_src" s
WHERE s."source_id" = c."entity_id" AND s."source"::TEXT = c."entity_type"::TEXT;

DROP TABLE IF EXISTS "_im_ka", "_im_src", "_im_item", "_im_q3", "_im_bf_p7_decided", "_im_cat_src", "_im_cat", "_im_cat_map";
