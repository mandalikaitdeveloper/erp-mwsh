-- Step 1: add the column nullable, so existing links stay valid until the backfill.
ALTER TABLE "supplier_materials" ADD COLUMN "currency" "SupplierCurrency";

-- Step 2: fill a missing currency from the supplier on insert, so a writer that omits the column (the old API version) still gets a valid row (AC13).
CREATE FUNCTION "supplier_materials_fill_currency"() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."currency" IS NULL THEN
    SELECT s."currency" INTO NEW."currency" FROM "suppliers" s WHERE s."id" = NEW."supplier_id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "supplier_materials_fill_currency"
BEFORE INSERT ON "supplier_materials"
FOR EACH ROW EXECUTE FUNCTION "supplier_materials_fill_currency"();

-- Step 3: backfill every link from its supplier, so each stored price keeps the currency it is read in today (BR2). No price changes.
UPDATE "supplier_materials" sm SET "currency" = s."currency" FROM "suppliers" s WHERE sm."supplier_id" = s."id" AND sm."currency" IS NULL;

-- Step 4: every link has a currency (BR1, D13). No default: the trigger fills a missing value.
ALTER TABLE "supplier_materials" ALTER COLUMN "currency" SET NOT NULL;
