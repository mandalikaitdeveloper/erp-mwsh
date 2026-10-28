-- AlterTable
ALTER TABLE "purchase_approvals" ADD COLUMN     "auto_published" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "purchase_orders" ADD COLUMN     "no_additional_charges" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vat_exempt" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "purchase_order_decision_requests" (
    "id" TEXT NOT NULL,
    "idempotency_scope" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "po_id" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_decision_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "purchase_order_decision_requests_po_id_idx" ON "purchase_order_decision_requests"("po_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_decision_requests_idempotency_scope_idempote_key" ON "purchase_order_decision_requests"("idempotency_scope", "idempotency_key");

-- AddForeignKey
ALTER TABLE "purchase_order_decision_requests" ADD CONSTRAINT "purchase_order_decision_requests_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Charge choice check (BR11, D13). Deferred to commit, so a replace that deletes and recreates
-- charges in one transaction is checked once. The PO row lock serializes two transactions that
-- change the flags and the charges of one PO; the services already take it first (lockPurchaseOrder).
CREATE FUNCTION "purchase_order_charge_choice_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_po_id TEXT;
  po RECORD;
BEGIN
  IF TG_TABLE_NAME = 'purchase_orders' THEN
    target_po_id := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    target_po_id := OLD."po_id";
  ELSE
    target_po_id := NEW."po_id";
  END IF;

  SELECT "id", "no_additional_charges", "vat_exempt" INTO po
  FROM "purchase_orders" WHERE "id" = target_po_id FOR UPDATE;
  -- The PO was deleted later in the same transaction (charges cascade with it).
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF po."no_additional_charges"
     AND EXISTS (SELECT 1 FROM "purchase_order_charges" WHERE "po_id" = po."id") THEN
    RAISE EXCEPTION 'purchase_order_charge_choice_check: PO % has no_additional_charges and a charge row', po."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'purchase_order_charge_choice_check';
  END IF;

  IF po."vat_exempt"
     AND EXISTS (
       SELECT 1 FROM "purchase_order_charges"
       WHERE "po_id" = po."id" AND "treatment" = 'INPUT_VAT'
     ) THEN
    RAISE EXCEPTION 'purchase_order_charge_choice_check: PO % is vat_exempt and has an INPUT_VAT charge', po."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'purchase_order_charge_choice_check';
  END IF;

  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "purchase_order_charge_choice_check"
AFTER INSERT OR UPDATE OF "no_additional_charges", "vat_exempt" ON "purchase_orders"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "purchase_order_charge_choice_check"();

CREATE CONSTRAINT TRIGGER "purchase_order_charge_choice_check"
AFTER INSERT OR UPDATE OR DELETE ON "purchase_order_charges"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "purchase_order_charge_choice_check"();

-- Role grant (BR8, BR16). Roles that order POs of a category keep amend and get publish.
-- Permission keys live in "roles"."permissions" (see 20261016120000_rbac_org_structure).
-- Data only. Appends a key only when absent, so a second run changes nothing.
UPDATE "roles" r
SET "permissions" = r."permissions" || ARRAY(
  SELECT key
  FROM unnest(ARRAY['fragrance', 'import', 'local']) WITH ORDINALITY AS c(category, category_order)
  CROSS JOIN unnest(ARRAY['amend', 'publish']) WITH ORDINALITY AS a(action, action_order)
  CROSS JOIN LATERAL (SELECT 'purchase:po:' || c.category || ':' || a.action AS key) k
  WHERE ('purchase:po:' || c.category || ':order') = ANY(r."permissions")
    AND NOT (k.key = ANY(r."permissions"))
  ORDER BY c.category_order, a.action_order
)
WHERE EXISTS (
  SELECT 1
  FROM unnest(ARRAY['fragrance', 'import', 'local']) AS c(category)
  CROSS JOIN unnest(ARRAY['amend', 'publish']) AS a(action)
  WHERE ('purchase:po:' || c.category || ':order') = ANY(r."permissions")
    AND NOT (('purchase:po:' || c.category || ':' || a.action) = ANY(r."permissions"))
);
