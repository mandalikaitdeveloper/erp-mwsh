-- FG paired RM link P11, P14, P15 (docs/modules/inventory/fg/README.md).
-- A paired FG and its paired RM keep the same unit, and the paired RM is not is_others.
-- The QC handover moves RM to FG one to one, so a pair with two units books wrong FG stock.
-- No column or index changes: schema.prisma stays the same (Prisma does not read triggers).

-- P15: refuse to apply while a pair breaks P11. Fix those pairs in the FG or RM edit dialog first.
DO $$
DECLARE
  broken_pairs INTEGER;
BEGIN
  SELECT COUNT(*) INTO broken_pairs
  FROM "raw_materials" rm
  JOIN "finish_goods" fg ON fg."id" = rm."paired_fg_id"
  WHERE rm."unit_id" IS NULL
     OR fg."unit_id" IS NULL
     OR rm."unit_id" <> fg."unit_id"
     OR rm."is_others";
  IF broken_pairs > 0 THEN
    RAISE EXCEPTION 'fg_rm_pair_invariant: % FG/RM pairs have different or empty units, or a paired RM is is_others. Fix them before this migration.', broken_pairs
      USING ERRCODE = 'check_violation', CONSTRAINT = 'fg_rm_pair_invariant';
  END IF;
END;
$$;

-- P14: the database backstop of P11. The services check first, under the FG -> RM lock (P13).
-- A unit change reads the other row of the pair FOR SHARE, so a parallel edit of the other side
-- waits for it and then sees the committed unit. The Others check and an unpaired row take no lock.
CREATE OR REPLACE FUNCTION "fg_rm_pair_invariant_check"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  other_unit_id INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'raw_materials' THEN
    IF NEW."paired_fg_id" IS NULL THEN
      RETURN NULL;
    END IF;
    IF NEW."is_others" THEN
      RAISE EXCEPTION 'fg_rm_pair_invariant: paired RM % is is_others', NEW."id"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'fg_rm_pair_invariant';
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW."unit_id" IS NOT DISTINCT FROM OLD."unit_id"
       AND NEW."paired_fg_id" IS NOT DISTINCT FROM OLD."paired_fg_id" THEN
      RETURN NULL;
    END IF;
    SELECT "unit_id" INTO other_unit_id FROM "finish_goods" WHERE "id" = NEW."paired_fg_id" FOR SHARE;
    IF NEW."unit_id" IS NULL OR other_unit_id IS NULL OR NEW."unit_id" <> other_unit_id THEN
      RAISE EXCEPTION 'fg_rm_pair_invariant: RM % and its paired FG % have different or empty units', NEW."id", NEW."paired_fg_id"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'fg_rm_pair_invariant';
    END IF;
    RETURN NULL;
  END IF;

  -- finish_goods: only a unit change reaches here (trigger column list).
  IF NEW."unit_id" IS NOT DISTINCT FROM OLD."unit_id" THEN
    RETURN NULL;
  END IF;
  SELECT "unit_id" INTO other_unit_id FROM "raw_materials" WHERE "paired_fg_id" = NEW."id" FOR SHARE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF NEW."unit_id" IS NULL OR other_unit_id IS NULL OR NEW."unit_id" <> other_unit_id THEN
    RAISE EXCEPTION 'fg_rm_pair_invariant: FG % and its paired RM have different or empty units', NEW."id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'fg_rm_pair_invariant';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "fg_rm_pair_invariant_rm"
AFTER INSERT OR UPDATE OF "unit_id", "is_others", "paired_fg_id" ON "raw_materials"
FOR EACH ROW EXECUTE FUNCTION "fg_rm_pair_invariant_check"();

CREATE CONSTRAINT TRIGGER "fg_rm_pair_invariant_fg"
AFTER UPDATE OF "unit_id" ON "finish_goods"
FOR EACH ROW EXECUTE FUNCTION "fg_rm_pair_invariant_check"();
