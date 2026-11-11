-- PO discount constraints (docs/modules/purchase/po-discount/data.md, plan N1). Hand-made folder:
-- PostgreSQL refuses the enum value of 20261111040118_po_discount_treatment in the transaction that
-- adds it. Schema only: no row is updated or deleted. No stored row has the treatment DISCOUNT, so
-- each CHECK validates at once.

-- BR1 (D13): a DISCOUNT category is billed by the supplier.
ALTER TABLE "purchase_charge_categories"
  ADD CONSTRAINT "purchase_charge_categories_discount_billed_by_check"
    CHECK ("treatment" <> 'DISCOUNT' OR "billed_by" = 'SUPPLIER');

-- BR1 on the charge snapshot, and BR2 (S12): a discount amount is never negative. The amount CHECK
-- covers only DISCOUNT rows; the other rows keep purchase_order_charges_contract_check.
ALTER TABLE "purchase_order_charges"
  ADD CONSTRAINT "purchase_order_charges_discount_billed_by_check"
    CHECK ("treatment" <> 'DISCOUNT' OR "billed_by" = 'SUPPLIER'),
  ADD CONSTRAINT "purchase_order_charges_discount_amount_check"
    CHECK ("treatment" <> 'DISCOUNT' OR ("amount" >= 0 AND "amount_idr" >= 0));

-- BR3 (D13): the discount sum of a PO is not more than its subtotal, in the PO currency and in IDR.
-- The rules of 20261028125042_wo_single_approval stay as they are. Only DISCOUNT snapshots count, so
-- a stored LANDED_COST row named "Diskon" still passes.
CREATE OR REPLACE FUNCTION "purchase_order_charge_choice_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target_po_id TEXT;
  po RECORD;
  discount RECORD;
BEGIN
  IF TG_TABLE_NAME = 'purchase_orders' THEN
    target_po_id := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    target_po_id := OLD."po_id";
  ELSE
    target_po_id := NEW."po_id";
  END IF;

  SELECT "id", "no_additional_charges", "vat_exempt", "subtotal_amount", "subtotal_amount_idr" INTO po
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

  SELECT COALESCE(SUM("amount"), 0) AS "amount", COALESCE(SUM("amount_idr"), 0) AS "amount_idr" INTO discount
  FROM "purchase_order_charges" WHERE "po_id" = po."id" AND "treatment" = 'DISCOUNT';
  IF discount."amount" > po."subtotal_amount" OR discount."amount_idr" > po."subtotal_amount_idr" THEN
    RAISE EXCEPTION 'purchase_order_charge_choice_check: PO % has discount charges above its subtotal', po."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'purchase_order_charge_choice_check';
  END IF;

  RETURN NULL;
END;
$$;

-- AC26: a subtotal update fires the check too. The trigger keeps its name and stays deferred.
DROP TRIGGER "purchase_order_charge_choice_check" ON "purchase_orders";

CREATE CONSTRAINT TRIGGER "purchase_order_charge_choice_check"
AFTER INSERT OR UPDATE OF "no_additional_charges", "vat_exempt", "subtotal_amount", "subtotal_amount_idr" ON "purchase_orders"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "purchase_order_charge_choice_check"();
