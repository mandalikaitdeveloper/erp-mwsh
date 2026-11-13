-- The rollout is complete. Every writer must provide the currency of its price.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TRIGGER "supplier_materials_fill_currency" ON "supplier_materials";
DROP FUNCTION "supplier_materials_fill_currency"();
COMMIT;
