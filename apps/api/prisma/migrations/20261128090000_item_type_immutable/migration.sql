-- Item type is immutable (BR1, D13, CODE r1 F1).
-- The CHECK items_type_fields_check only validates the column shape per type. It does not stop
-- a row from changing its type together with its fields. This trigger refuses any change of "type".
-- No column or index changes: schema.prisma stays the same (Prisma does not read triggers).

CREATE OR REPLACE FUNCTION "items_type_immutable_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."type" IS DISTINCT FROM OLD."type" THEN
    RAISE EXCEPTION 'items_type_immutable: the type of item % cannot change from % to %', OLD."id", OLD."type", NEW."type"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'items_type_immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "items_type_immutable" ON "items";
CREATE TRIGGER "items_type_immutable"
  BEFORE UPDATE OF "type" ON "items"
  FOR EACH ROW
  EXECUTE FUNCTION "items_type_immutable_check"();
