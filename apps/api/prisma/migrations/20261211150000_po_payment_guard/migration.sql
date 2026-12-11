-- AlterTable
ALTER TABLE "purchase_order_payments" ADD COLUMN     "cancel_idempotency_key" UUID,
ADD COLUMN     "cancel_request_hash" VARCHAR(64);

-- CHECK: the cancel key pair is both null or both set, and set only on a cancelled row.
-- A row cancelled before this migration keeps both null (L527: accept every old row).
ALTER TABLE "purchase_order_payments"
  ADD CONSTRAINT "purchase_order_payments_cancel_key_check"
    CHECK (
      ("cancel_idempotency_key" IS NULL AND "cancel_request_hash" IS NULL)
      OR ("cancel_idempotency_key" IS NOT NULL AND "cancel_request_hash" IS NOT NULL AND "status" = 'CANCELLED')
    );

-- Payment total guard (D13, BR3): the active payments of a PO never exceed its term total.
-- The function takes the PO row lock first (L321), so two transactions of one PO check one after the other.
CREATE FUNCTION "purchase_order_payments_total_guard"() RETURNS trigger AS $$
DECLARE
  paid_total  NUMERIC;
  terms_total NUMERIC;
BEGIN
  PERFORM 1 FROM "purchase_orders" WHERE "id" = NEW."po_id" FOR UPDATE;

  SELECT COALESCE(SUM("amount"), 0) INTO paid_total
    FROM "purchase_order_payments"
    WHERE "po_id" = NEW."po_id" AND "status" = 'ACTIVE';
  SELECT COALESCE(SUM("amount"), 0) INTO terms_total
    FROM "purchase_order_payment_terms"
    WHERE "po_id" = NEW."po_id";

  IF paid_total > terms_total THEN
    RAISE EXCEPTION 'Active payments (%) of purchase order % exceed its term total (%)',
      paid_total, NEW."po_id", terms_total
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "purchase_order_payments_total_guard_trigger"
  AFTER INSERT OR UPDATE ON "purchase_order_payments"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION "purchase_order_payments_total_guard"();
