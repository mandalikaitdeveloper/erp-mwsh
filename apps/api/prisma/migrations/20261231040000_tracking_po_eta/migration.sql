-- PU4 T4: the first and latest PO ETA of a PO, the PO_ETA change target, the Packing List delete guard, and the
-- reference search index (docs/modules/purchase/tracking-simplify/data.md → Migration shape).
-- Data-preserving: it adds and fills; it never rewrites or drops an existing row. `migrate deploy` only.

-- CreateTable
CREATE TABLE "purchase_tracking_po_etas" (
    "po_id" TEXT NOT NULL,
    "initial_eta_date" DATE NOT NULL,
    "eta_date" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_tracking_po_etas_pkey" PRIMARY KEY ("po_id")
);

-- CreateIndex (step 6: pg_trgm exists since 20260627072814_add_suppliers)
CREATE INDEX "purchase_tracking_shipments_reference_trgm_idx" ON "purchase_tracking_shipments" USING GIN ("reference" gin_trgm_ops) WHERE (reference IS NOT NULL);

-- AddForeignKey
ALTER TABLE "purchase_tracking_po_etas" ADD CONSTRAINT "purchase_tracking_po_etas_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Step 1: the version CHECK (BR8) and the frozen first ETA (BR7, AB1).
ALTER TABLE "purchase_tracking_po_etas" ADD CONSTRAINT "purchase_tracking_po_etas_version_check" CHECK ("version" >= 1);

CREATE FUNCTION "purchase_tracking_po_etas_initial_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."initial_eta_date" IS DISTINCT FROM OLD."initial_eta_date" THEN
    RAISE EXCEPTION 'purchase_tracking_po_etas: initial_eta_date of PO % cannot change', OLD."po_id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'purchase_tracking_po_etas_initial_frozen';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_tracking_po_etas_initial_frozen"
BEFORE UPDATE ON "purchase_tracking_po_etas"
FOR EACH ROW EXECUTE FUNCTION "purchase_tracking_po_etas_initial_frozen"();

-- Step 2: backfill (BR19). One row per PO that has left DRAFT and holds an ETA. The first ETA is the `before` ETA of the
-- oldest AMENDED row whose ETA changed, else its `after` ETA, else the current ETA. ON CONFLICT makes a second run add nothing.
INSERT INTO "purchase_tracking_po_etas" ("po_id", "initial_eta_date", "eta_date", "version", "updated_by", "created_at", "updated_at")
SELECT
  po."id",
  COALESCE(first_change."before_eta", first_change."after_eta", po."expected_delivery_date"),
  COALESCE(po."expected_delivery_date", first_change."before_eta", first_change."after_eta"),
  1,
  'system:migration',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "purchase_orders" po
LEFT JOIN LATERAL (
  SELECT
    NULLIF(left(c."before" ->> 'expected_delivery_date', 10), '')::date AS "before_eta",
    NULLIF(left(c."after" ->> 'expected_delivery_date', 10), '')::date AS "after_eta"
  FROM "purchase_order_changes" c
  WHERE c."po_id" = po."id"
    AND c."type" = 'AMENDED'
    AND (c."before" ->> 'expected_delivery_date') IS DISTINCT FROM (c."after" ->> 'expected_delivery_date')
  ORDER BY c."created_at" ASC, c."id" ASC
  LIMIT 1
) first_change ON TRUE
WHERE po."status" IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')
  AND COALESCE(first_change."before_eta", first_change."after_eta", po."expected_delivery_date") IS NOT NULL
ON CONFLICT ("po_id") DO NOTHING;

-- Step 3: the target PO_ETA (L546, L261: the CHECK list is rewritten whole; the set of 20261214130000 is the newest).
-- Step 4: the operation CHECK stays (SET and UPDATE exist).
ALTER TABLE "purchase_tracking_changes" DROP CONSTRAINT "purchase_tracking_changes_target_valid";
ALTER TABLE "purchase_tracking_changes" ADD CONSTRAINT "purchase_tracking_changes_target_valid" CHECK ("target" IN ('PRODUCTION', 'SHIPMENT', 'REMARK', 'PRODUCTION_BATCH', 'PO_ETA'));

-- Step 5: the arrival document check. The body of 20261221100200_qc_delivery_note_names plus one branch (BR11, D13):
-- on a shipment incoming that awaits receipt, the removal or change of a Packing List needs another active Packing List.
-- CREATE OR REPLACE keeps the function oid, so the three constraint triggers stay as they are.
CREATE OR REPLACE FUNCTION "qc_arrival_delivery_note_document_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_incoming_id UUID;
  required_flag BOOLEAN;
  current_status "QCIncomingStatus";
  shipment_id TEXT;
  document_ok BOOLEAN;
  required_set TEXT;
BEGIN
  IF TG_TABLE_NAME = 'qc_incomings' THEN
    IF TG_OP = 'UPDATE' AND OLD."delivery_note_document_required" AND NOT NEW."delivery_note_document_required" THEN
      RAISE EXCEPTION 'qc_arrival_delivery_note_document: delivery_note_document_required of arrival % cannot go back to false', NEW."id"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_delivery_note_document';
    END IF;
    target_incoming_id := NEW."id";
  ELSE
    -- qc_attachments: an update or a delete can remove the last active file.
    target_incoming_id := OLD."incoming_id";
    IF target_incoming_id IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  SELECT "delivery_note_document_required", "status", "tracking_shipment_id" INTO required_flag, current_status, shipment_id
  FROM "qc_incomings" WHERE "id" = target_incoming_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- PU4 BR11: a shipment arrival keeps one active Packing List until Terima Fisik. Only a Packing List change reaches this
  -- branch, so no existing row is checked again and a legacy Surat Jalan only shipment stays valid.
  -- OLD has no document_type on qc_incomings and plpgsql does not short-circuit AND, so the checks are nested.
  IF TG_TABLE_NAME = 'qc_attachments' THEN
    IF shipment_id IS NOT NULL AND current_status = 'AWAITING_RECEIPT' THEN
      IF OLD."document_type" = 'PACKING_LIST' AND NOT EXISTS (
        SELECT 1 FROM "qc_attachments"
        WHERE "incoming_id" = target_incoming_id
          AND "document_type" = 'PACKING_LIST'
          AND "deleted_at" IS NULL
      ) THEN
        RAISE EXCEPTION 'qc_arrival_delivery_note_document: arrival % needs at least one active PACKING_LIST file before receipt', target_incoming_id
          USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_delivery_note_document';
      END IF;
    END IF;
  END IF;

  IF required_flag THEN
    IF current_status IN ('AWAITING_RECEIPT', 'CANCELLED') THEN
      required_set := 'DELIVERY_NOTE or PACKING_LIST';
      SELECT EXISTS (
        SELECT 1 FROM "qc_attachments"
        WHERE "incoming_id" = target_incoming_id
          AND "document_type" IN ('DELIVERY_NOTE', 'PACKING_LIST')
          AND "deleted_at" IS NULL
      ) INTO document_ok;
    ELSE
      required_set := 'PACKING_LIST';
      SELECT EXISTS (
        SELECT 1 FROM "qc_attachments"
        WHERE "incoming_id" = target_incoming_id
          AND "document_type" = 'PACKING_LIST'
          AND "deleted_at" IS NULL
      ) INTO document_ok;
      -- An arrival that was received before this rule can have a Surat Jalan only. A change of its files keeps the old rule.
      -- OLD has no document_type on qc_incomings, so the two conditions stay in separate statements.
      IF NOT document_ok AND TG_TABLE_NAME = 'qc_attachments' THEN
        IF OLD."document_type" = 'DELIVERY_NOTE' AND NOT EXISTS (
          SELECT 1 FROM "qc_attachments" WHERE "incoming_id" = target_incoming_id AND "document_type" = 'PACKING_LIST'
        ) THEN
          required_set := 'DELIVERY_NOTE';
          SELECT EXISTS (
            SELECT 1 FROM "qc_attachments"
            WHERE "incoming_id" = target_incoming_id
              AND "document_type" = 'DELIVERY_NOTE'
              AND "deleted_at" IS NULL
          ) INTO document_ok;
        END IF;
      END IF;
    END IF;
    IF NOT document_ok THEN
      RAISE EXCEPTION 'qc_arrival_delivery_note_document: arrival % needs at least one active % file', target_incoming_id, required_set
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_arrival_delivery_note_document';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
