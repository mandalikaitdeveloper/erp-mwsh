-- Hand-written SQL (D01, D13, N1): Prisma cannot express a data update or a trigger.
-- docs/modules/item/purchase-csv/data.md → Data migration and Constraint trigger (BR9).
-- schema.prisma does not change. Prisma shows no trigger (L261); this file and data.md name it.

-- Data migration: an item with supplier rows and no preferred row gets its oldest row preferred.
-- Data preserving, idempotent, and safe with the partial unique index "item_suppliers_one_preferred_per_item":
-- it touches only items without a preferred row, and one row per item.
UPDATE item_suppliers SET is_preferred = TRUE, updated_at = NOW() AT TIME ZONE 'UTC'
WHERE id IN (
  SELECT DISTINCT ON (s.item_id) s.id
  FROM item_suppliers s
  WHERE NOT EXISTS (SELECT 1 FROM item_suppliers p WHERE p.item_id = s.item_id AND p.is_preferred)
  ORDER BY s.item_id, s.id
);

-- "At least one preferred row": checked at commit for the item of the new row and the item of the old row.
-- The message starts with the constraint name: adapter-pg drops the CONSTRAINT field, so
-- `isPrismaCheckViolationOn` (src/lib/prisma-errors.ts) reads the prefix.
CREATE FUNCTION item_suppliers_one_preferred() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target_item_id TEXT;
BEGIN
  FOREACH target_item_id IN ARRAY ARRAY[
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN NEW.item_id END,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN OLD.item_id END
  ]
  LOOP
    IF target_item_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM item_suppliers WHERE item_id = target_item_id)
      AND NOT EXISTS (SELECT 1 FROM item_suppliers WHERE item_id = target_item_id AND is_preferred)
    THEN
      RAISE EXCEPTION 'item_suppliers_one_preferred_check: an item with supplier rows needs one preferred row'
        USING ERRCODE = '23514', DETAIL = 'item_id = ' || target_item_id;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

-- Deferred to commit: a writer may delete, update, and insert rows in one transaction.
-- A permanent delete of the item cascades to every row; the item then has no row and the check passes.
CREATE CONSTRAINT TRIGGER item_suppliers_one_preferred_check
AFTER INSERT OR UPDATE OR DELETE ON item_suppliers
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION item_suppliers_one_preferred();
