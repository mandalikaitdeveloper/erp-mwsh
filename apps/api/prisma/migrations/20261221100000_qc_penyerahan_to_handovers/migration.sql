-- Back-merge of the QC final decision (#995): the #995 Penyerahan (qc_handovers) is the only Penyerahan model.
-- Every posted staging qc_penyerahan line moves into qc_handovers / qc_handover_items, then the staging tables go
-- (docs/plans/2026-12-21-back-merge-qc-final-decision.md: BR6, BR10, BR12, Design -> Migrations step 2).
-- Hand-written data migration (L072). The stock movements of the moved lines stay and stay linked through the posting
-- group ids. The audit enum is rebuilt in the next migration, after no row holds a PENYERAHAN_* value.

-- ===== Prechecks: each failure names the rule that the data breaks =====

DO $$
DECLARE
  bad_count INTEGER;
BEGIN
  -- BR10: a posted or reversed line has a quantity and a posting group, and its lot sits in the QC Warehouse of the line.
  SELECT count(*) INTO bad_count
    FROM "qc_penyerahan_lines" l
    JOIN "qc_penyerahan" p ON p."id" = l."penyerahan_id"
   WHERE p."status" <> 'DRAFT'
     AND (l."qty" IS NULL OR l."qty" <= 0 OR l."posting_group_id" IS NULL
          OR NOT EXISTS (SELECT 1 FROM "qc_lots" lot WHERE lot."id" = l."lot_id" AND lot."qc_warehouse_id" = l."qc_warehouse_id"));
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'BR10: % non-DRAFT qc_penyerahan_lines without qty > 0, posting_group_id, or a lot in the QC Warehouse of the line', bad_count;
  END IF;

  -- BR10: a document without a destination Warehouse cannot become a handover.
  SELECT count(*) INTO bad_count
    FROM "qc_penyerahan" p
   WHERE p."status" <> 'DRAFT'
     AND (p."destination_warehouse_id" IS NULL OR p."penyerahan_number" IS NULL OR p."submitted_at" IS NULL
          OR p."submitted_by_id" IS NULL OR p."submitted_by" IS NULL
          OR p."destination_warehouse_id" = p."qc_warehouse_id");
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'BR10: % non-DRAFT qc_penyerahan without number, destination Warehouse, or submit fields', bad_count;
  END IF;

  -- #995 qc_handovers_reversal_check: a reversed line has its reverse posting group, and the document its reversal fields.
  SELECT count(*) INTO bad_count
    FROM "qc_penyerahan_lines" l
    JOIN "qc_penyerahan" p ON p."id" = l."penyerahan_id"
   WHERE p."status" = 'REVERSED'
     AND (l."reverse_posting_group_id" IS NULL OR p."reversed_at" IS NULL OR p."reverse_reason" IS NULL OR p."reversed_by_id" IS NULL);
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'BR10: % REVERSED qc_penyerahan_lines without reverse_posting_group_id or reversal fields', bad_count;
  END IF;

  -- BR10: a POSTED document has no reversed line.
  SELECT count(*) INTO bad_count
    FROM "qc_penyerahan_lines" l
    JOIN "qc_penyerahan" p ON p."id" = l."penyerahan_id"
   WHERE p."status" = 'POSTED' AND l."reverse_posting_group_id" IS NOT NULL;
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'BR10: % lines of a POSTED qc_penyerahan hold a reverse_posting_group_id', bad_count;
  END IF;

  -- BR10: a line group is not already used by a handover.
  SELECT count(*) INTO bad_count
    FROM "qc_penyerahan_lines" l
   WHERE EXISTS (SELECT 1 FROM "qc_handovers" h
                  WHERE h."receive_posting_group_id" IN (l."posting_group_id", l."reverse_posting_group_id")
                     OR h."reverse_posting_group_id" IN (l."posting_group_id", l."reverse_posting_group_id"));
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'BR10: % qc_penyerahan_lines already used as a posting group of qc_handovers', bad_count;
  END IF;
END $$;

-- ===== Mapping: one target document per non-DRAFT line (BR10) =====

CREATE TEMPORARY TABLE "tmp_qc_penyerahan_map" ON COMMIT DROP AS
SELECT gen_random_uuid() AS "new_id",
       l."id" AS "line_id",
       l."slug" AS "line_slug",
       l."lot_id",
       l."qty",
       l."posting_group_id",
       l."reverse_posting_group_id",
       l."created_at" AS "line_created_at",
       p."id" AS "document_id",
       p."status"::text AS "document_status",
       p."qc_warehouse_id",
       p."destination_kind",
       p."destination_warehouse_id",
       p."submitted_by",
       p."submitted_by_id",
       p."submitted_at",
       p."reversed_by",
       p."reversed_by_id",
       p."reversed_at",
       p."reverse_reason",
       CASE WHEN row_number() OVER (PARTITION BY p."id" ORDER BY l."created_at", l."id") = 1
            THEN p."penyerahan_number"
            ELSE p."penyerahan_number" || '-' || row_number() OVER (PARTITION BY p."id" ORDER BY l."created_at", l."id")::text
       END AS "handover_number"
  FROM "qc_penyerahan_lines" l
  JOIN "qc_penyerahan" p ON p."id" = l."penyerahan_id"
 WHERE p."status" <> 'DRAFT';

DO $$
DECLARE
  bad_count INTEGER;
BEGIN
  -- BR10: every target number fits the column, is unique, and is free in qc_handovers.
  SELECT count(*) INTO bad_count
    FROM "tmp_qc_penyerahan_map" m
   WHERE length(m."handover_number") > 30
      OR EXISTS (SELECT 1 FROM "qc_handovers" h WHERE h."handover_number" = m."handover_number");
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'BR10: % target handover numbers longer than 30 characters or already in qc_handovers', bad_count;
  END IF;
  SELECT count(*) - count(DISTINCT "handover_number") INTO bad_count FROM "tmp_qc_penyerahan_map";
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'BR10: % duplicate target handover numbers among the moved lines', bad_count;
  END IF;
END $$;

-- BR10: the DRAFT documents have no number, no destination, and no stock effect; they are not moved.
DO $$
DECLARE
  draft_documents INTEGER;
  draft_lines INTEGER;
BEGIN
  SELECT count(*) INTO draft_documents FROM "qc_penyerahan" WHERE "status" = 'DRAFT';
  SELECT count(*) INTO draft_lines
    FROM "qc_penyerahan_lines" l JOIN "qc_penyerahan" p ON p."id" = l."penyerahan_id" WHERE p."status" = 'DRAFT';
  RAISE NOTICE 'qc_penyerahan: % DRAFT documents with % lines are dropped (BR10)', draft_documents, draft_lines;
END $$;

-- ===== Move =====

-- One qc_handovers row per line. A POSTED line is RECEIVED in full, with no named receiver; a REVERSED line is REVERSED.
INSERT INTO "qc_handovers" (
  "id", "slug", "handover_number", "status", "source_warehouse_id", "destination_warehouse_id", "destination_kind",
  "occurred_on", "surrendered_by_id", "surrendered_by_name", "received_by_name", "received_at",
  "receive_posting_group_id", "reversed_by", "reversed_by_id", "reversed_at", "reverse_reason",
  "reverse_posting_group_id", "created_by", "created_by_id", "created_at", "updated_at"
)
SELECT m."new_id",
       'penyerahan-lama-' || m."line_slug",
       m."handover_number",
       CASE WHEN m."document_status" = 'REVERSED' THEN 'REVERSED' ELSE 'RECEIVED' END::"QCHandoverStatus",
       m."qc_warehouse_id",
       m."destination_warehouse_id",
       m."destination_kind",
       m."submitted_at"::date,
       m."submitted_by_id",
       m."submitted_by",
       'Penyerahan lama (langsung diterima)',
       m."submitted_at",
       m."posting_group_id",
       m."reversed_by",
       m."reversed_by_id",
       m."reversed_at",
       m."reverse_reason",
       m."reverse_posting_group_id",
       m."submitted_by",
       m."submitted_by_id",
       m."line_created_at",
       now()
  FROM "tmp_qc_penyerahan_map" m;

-- Its one item: received in full, no FG pair on items (BR13).
INSERT INTO "qc_handover_items" (
  "id", "slug", "handover_id", "lot_id", "source_warehouse_id", "destination_warehouse_id", "qty", "received_qty",
  "fg_id", "created_at", "updated_at"
)
SELECT gen_random_uuid(),
       'penyerahan-lama-' || m."line_slug",
       m."new_id",
       m."lot_id",
       m."qc_warehouse_id",
       m."destination_warehouse_id",
       m."qty",
       m."qty",
       NULL,
       m."line_created_at",
       now()
  FROM "tmp_qc_penyerahan_map" m;

-- ===== Audit remap (BR12) =====
-- A PENYERAHAN_POSTED row matches the line by its posting group, a PENYERAHAN_REVERSED row by the reverse posting
-- group. The row moves to the new document: owner handover_id (the owner check allows one owner), source = the document.

CREATE TEMPORARY TABLE "tmp_qc_penyerahan_audit_map" ON COMMIT DROP AS
SELECT e."id" AS "event_id", m."new_id", e."event_type"::text AS "old_type"
  FROM "qc_audit_events" e
  JOIN "tmp_qc_penyerahan_map" m
    ON (e."event_type" = 'PENYERAHAN_POSTED' AND e."posting_group_id" = m."posting_group_id")
    OR (e."event_type" = 'PENYERAHAN_REVERSED' AND e."posting_group_id" = m."reverse_posting_group_id");

DO $$
DECLARE
  event_count INTEGER;
  mapped_count INTEGER;
  distinct_count INTEGER;
BEGIN
  SELECT count(*) INTO event_count FROM "qc_audit_events" WHERE "event_type" IN ('PENYERAHAN_POSTED', 'PENYERAHAN_REVERSED');
  SELECT count(*), count(DISTINCT "event_id") INTO mapped_count, distinct_count FROM "tmp_qc_penyerahan_audit_map";
  IF event_count <> mapped_count OR mapped_count <> distinct_count THEN
    RAISE EXCEPTION 'BR12: % PENYERAHAN_* audit rows, % matched a moved line by posting group, % distinct; each row must match exactly one line',
      event_count, mapped_count, distinct_count;
  END IF;
END $$;

UPDATE "qc_audit_events" e
   SET "event_type" = (CASE a."old_type" WHEN 'PENYERAHAN_POSTED' THEN 'HANDOVER_RECEIVED' ELSE 'HANDOVER_REVERSED' END)::"QCAuditEventType",
       "handover_id" = a."new_id",
       "incoming_id" = NULL,
       "issue_id" = NULL,
       "source_type" = 'QC_HANDOVER',
       "source_id" = a."new_id"
  FROM "tmp_qc_penyerahan_audit_map" a
 WHERE e."id" = a."event_id";

-- ===== Drop the staging model (BR6) =====

DROP TABLE "qc_penyerahan_lines";
DROP TABLE "qc_penyerahan";

-- The triggers went with the tables; their functions stay until dropped.
DROP FUNCTION "qc_penyerahan_lines_delete_guard_check"();
DROP FUNCTION "qc_penyerahan_delete_guard_check"();
DROP FUNCTION "qc_penyerahan_state_guard_line"();
DROP FUNCTION "qc_penyerahan_state_guard_header"();
DROP FUNCTION "qc_penyerahan_state_check"(UUID);

DROP TYPE "QCPenyerahanStatus";

DROP TABLE "tmp_qc_penyerahan_audit_map";
DROP TABLE "tmp_qc_penyerahan_map";
