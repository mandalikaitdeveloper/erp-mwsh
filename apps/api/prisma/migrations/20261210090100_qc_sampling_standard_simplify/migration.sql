-- QC sampling standard simplified, folder 2 of 2 (docs/modules/qc/sampling-standard-simplify/data.md → Data rules,
-- Migration; plan 2026-12-09 note N1). Order: expand, guard replacement, backfill, validate.
-- Prisma generated the column changes and the drop of qc_sampling_standards_active_idx. It also generated three
-- DROP INDEX statements for partial indexes that live only in older migration SQL
-- (prqc_reject_replace_one_per_followup, prqc_reject_replace_reversal_one_per_followup,
-- stock_opnames_one_active_per_warehouse); those drops are unrelated to this change and were removed by hand (L014).
-- Everything else is hand-written: Prisma declares no CHECK, no trigger, and no expression index (D13, L261).
-- The file opens and commits its own transaction (precedent 20261113090000_supplier_material_currency_guard). The
-- ALTER TABLE statements hold ACCESS EXCLUSIVE on the changed tables until COMMIT, so no API writer sees a state
-- between the steps.

BEGIN;

-- ---------------------------------------------------------------------------------------------------
-- 1. Expand. Every new column is nullable or has a default, so no row trigger fires: an ADD COLUMN with a
-- constant default fills the old rows without an UPDATE (the append-only and frozen guards stay quiet).
-- ---------------------------------------------------------------------------------------------------

-- BR11: the effective date no longer selects a version.
DROP INDEX "qc_sampling_standards_active_idx";

-- BR1, BR9, BR19. iso_based is false on every row from before this change; new rows get true.
ALTER TABLE "qc_sampling_standards"
    ADD COLUMN "name" VARCHAR(100),
    ADD COLUMN "is_default" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "iso_based" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "qc_sampling_standards" ALTER COLUMN "iso_based" SET DEFAULT true;

-- BR20: every event from before this change has result_version 1; new events get 2.
ALTER TABLE "qc_sampling_standard_events" ADD COLUMN "result_version" SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE "qc_sampling_standard_events" ALTER COLUMN "result_version" SET DEFAULT 2;

-- BR13: empty on every plan from before this change.
ALTER TABLE "qc_decision_sampling_plans"
    ADD COLUMN "chosen_reason" VARCHAR(500),
    ADD COLUMN "was_default" BOOLEAN;

-- The checks that step 4 replaces. BR8: the document code and the revision are no longer publish fields.
ALTER TABLE "qc_sampling_standards" DROP CONSTRAINT "qc_sampling_standards_published_fields_check";
ALTER TABLE "qc_sampling_standard_events" DROP CONSTRAINT "qc_sampling_standard_events_states_check";

-- ---------------------------------------------------------------------------------------------------
-- 2. Guard replacement, before the backfill, so no guard is disabled. Each refusal raises check_violation
-- (23514) with CONSTRAINT = '<rule name>', and its message starts with the rule name: adapter-pg drops the
-- CONSTRAINT field, so isPrismaCheckViolationOn (src/lib/prisma-errors.ts) reads the prefix.
-- ---------------------------------------------------------------------------------------------------

-- Insert guard (BR7, BR19, AB11): a new version starts as DRAFT and is built from the ISO table. Only this
-- migration leaves iso_based false, on the rows from before the change.
CREATE OR REPLACE FUNCTION "qc_sampling_standards_insert_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'qc_sampling_read_committed: a write of sampling standard % needs read committed, not %',
      NEW."slug", current_setting('transaction_isolation')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_read_committed';
  END IF;
  IF NEW."status" IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'qc_sampling_standards_insert_as_draft: sampling standard % must be inserted as DRAFT, not %',
      NEW."slug", NEW."status"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_insert_as_draft';
  END IF;
  IF NEW."iso_based" IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'qc_sampling_standards_insert_iso_based: sampling standard % must be inserted with iso_based true',
      NEW."slug"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_insert_iso_based';
  END IF;
  RETURN NEW;
END;
$$;

-- State guard (BR7, BR10, BR19, AB7, AB11), one function on the existing BEFORE UPDATE OR DELETE trigger.
-- PostgreSQL locks the target row of an UPDATE or a DELETE before the trigger runs; the function is VOLATILE,
-- so at READ COMMITTED each query takes a new snapshot, also after a lock wait.
-- - A PUBLISHED or ARCHIVED row refuses a delete. Its update may change only status (PUBLISHED <-> ARCHIVED),
--   is_default, version, and updated_at; name only while it is null (the backfill of this migration). Every other
--   column, also a future one, stays frozen: the comparison runs on the whole row.
-- - An update to ARCHIVED of a row whose old is_default is true is refused, whatever else the statement changes.
-- - Marker part: an update never changes iso_based.
-- - A draft becomes PUBLISHED only, never ARCHIVED.
-- - Publish part: DRAFT -> PUBLISHED runs the range policy on the committed matrix. A row with iso_based true needs
--   the 15 ISO 2859-1 ranges, bound for bound (BR4); a legacy row keeps the old policy: 1 to 50 ranges, contiguous
--   from the first lot_min, exactly the last range open (BR19). Every range needs seven cells. The update holds
--   the row lock of the standard, and every matrix write locks that row FOR SHARE NOWAIT, so the matrix cannot
--   change while the policy reads it. The CHECK rules cover the publish fields, n unit, and Ac.
CREATE OR REPLACE FUNCTION "qc_sampling_standards_state_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  range_count INTEGER;
  broken_range_count INTEGER;
  incomplete_range_count INTEGER;
  iso_range_count INTEGER;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'qc_sampling_read_committed: a write of sampling standard % needs read committed, not %',
      OLD."slug", current_setting('transaction_isolation')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_read_committed';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'qc_sampling_standards_published_frozen: sampling standard % with status % refuses DELETE',
        OLD."slug", OLD."status"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_published_frozen';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW."iso_based" IS DISTINCT FROM OLD."iso_based" THEN
    RAISE EXCEPTION 'qc_sampling_standards_iso_based_fixed: sampling standard % cannot change iso_based',
      OLD."slug"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_iso_based_fixed';
  END IF;

  IF OLD."status" <> 'DRAFT' THEN
    IF NEW."status" NOT IN ('PUBLISHED', 'ARCHIVED')
       OR (to_jsonb(NEW) - ARRAY['status', 'is_default', 'version', 'updated_at', 'name'])
          IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'is_default', 'version', 'updated_at', 'name'])
       OR (OLD."name" IS NOT NULL AND NEW."name" IS DISTINCT FROM OLD."name") THEN
      RAISE EXCEPTION 'qc_sampling_standards_published_frozen: sampling standard % with status % may change only its status and its default mark',
        OLD."slug", OLD."status"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_published_frozen';
    END IF;
    IF NEW."status" = 'ARCHIVED' AND OLD."is_default" THEN
      RAISE EXCEPTION 'qc_sampling_standards_default_archive: sampling standard % is the default and cannot be archived',
        OLD."slug"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_default_archive';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."status" = 'ARCHIVED' THEN
    RAISE EXCEPTION 'qc_sampling_standards_status_transition: draft sampling standard % can only be published, not archived',
      OLD."slug"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_status_transition';
  END IF;

  IF NEW."status" = 'PUBLISHED' THEN
    SELECT count(*)::INTEGER,
           (count(*) FILTER (WHERE CASE
              WHEN ranges.next_lot_min IS NULL THEN ranges."lot_max" IS NOT NULL
              ELSE ranges."lot_max" IS NULL OR ranges.next_lot_min <> ranges."lot_max" + 1
            END))::INTEGER,
           (count(*) FILTER (WHERE ranges.cell_count <> 7))::INTEGER,
           (count(*) FILTER (WHERE ranges.is_iso_range))::INTEGER
      INTO range_count, broken_range_count, incomplete_range_count, iso_range_count
      FROM (
        SELECT r."lot_min",
               r."lot_max",
               lead(r."lot_min") OVER (ORDER BY r."lot_min") AS next_lot_min,
               (SELECT count(*) FROM "qc_sampling_cells" c WHERE c."range_id" = r."id") AS cell_count,
               EXISTS (
                 SELECT 1
                   FROM (VALUES (2, 8), (9, 15), (16, 25), (26, 50), (51, 90), (91, 150), (151, 280), (281, 500),
                                (501, 1200), (1201, 3200), (3201, 10000), (10001, 35000), (35001, 150000),
                                (150001, 500000), (500001, NULL::INTEGER)) AS iso("lot_min", "lot_max")
                  WHERE iso."lot_min" = r."lot_min" AND iso."lot_max" IS NOT DISTINCT FROM r."lot_max"
               ) AS is_iso_range
          FROM "qc_sampling_ranges" r
         WHERE r."standard_id" = OLD."id"
      ) ranges;

    IF NEW."iso_based" THEN
      -- lot_min is unique per standard, so 15 rows that all match an ISO range are exactly the 15 ISO ranges.
      IF range_count <> 15 OR iso_range_count <> 15 THEN
        RAISE EXCEPTION 'qc_sampling_standards_publish_ranges: sampling standard % must hold the 15 ISO 2859-1 ranges; it has % ranges, % of them ISO',
          OLD."slug", range_count, iso_range_count
          USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_publish_ranges';
      END IF;
    ELSE
      IF range_count < 1 OR range_count > 50 THEN
        RAISE EXCEPTION 'qc_sampling_standards_publish_ranges: sampling standard % has % ranges; a published version needs 1 to 50',
          OLD."slug", range_count
          USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_publish_ranges';
      END IF;
      IF broken_range_count > 0 THEN
        RAISE EXCEPTION 'qc_sampling_standards_publish_ranges: the ranges of sampling standard % must be contiguous from the first lot_min, and only the last range open',
          OLD."slug"
          USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_publish_ranges';
      END IF;
    END IF;
    IF incomplete_range_count > 0 THEN
      RAISE EXCEPTION 'qc_sampling_standards_publish_ranges: % ranges of sampling standard % do not have seven cells',
        incomplete_range_count, OLD."slug"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_publish_ranges';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 3. Backfill. The new state guard allows each statement: a published row gets its name while the name is null,
-- and is_default. No statement changes version or updated_at, so an expected_version that a client holds stays
-- valid.
-- ---------------------------------------------------------------------------------------------------

-- BR17: names. version_number is set on every published row (qc_sampling_standards_published_fields_check);
-- at most one draft exists (qc_sampling_standards_one_draft_key), so the names are unique.
UPDATE "qc_sampling_standards" SET "name" = 'Versi ' || "version_number" WHERE "status" = 'PUBLISHED';
UPDATE "qc_sampling_standards" SET "name" = 'Draft' WHERE "status" = 'DRAFT';

-- BR17: the default is the version active on the deploy date in Asia/Jakarta (the BR6 read of
-- ../sampling-standard/README.md: the latest effective date on or before today, then the highest version number).
-- When no version is active, it is the published version with the highest version number. Without a published
-- version no row is the default.
UPDATE "qc_sampling_standards" SET "is_default" = true
 WHERE "id" = COALESCE(
   (SELECT s."id" FROM "qc_sampling_standards" s
     WHERE s."status" = 'PUBLISHED' AND s."effective_from" <= (now() AT TIME ZONE 'Asia/Jakarta')::date
     ORDER BY s."effective_from" DESC, s."version_number" DESC
     LIMIT 1),
   (SELECT s."id" FROM "qc_sampling_standards" s
     WHERE s."status" = 'PUBLISHED'
     ORDER BY s."version_number" DESC
     LIMIT 1));

-- BR16: manage becomes read, write, and publish; qc:incoming:read also gets read. Each key is appended only when
-- the array lacks it, so no key appears twice. No role gets qc:incoming:sampling-choose. roles.permissions is the
-- only column that holds permission keys of the app (schema.prisma, L096).
UPDATE "roles" SET "permissions" = array_append("permissions", 'qc:sampling-standard:read')
 WHERE "permissions" && ARRAY['qc:sampling-standard:manage', 'qc:incoming:read']::TEXT[]
   AND NOT ("permissions" @> ARRAY['qc:sampling-standard:read']::TEXT[]);
UPDATE "roles" SET "permissions" = array_append("permissions", 'qc:sampling-standard:write')
 WHERE "permissions" @> ARRAY['qc:sampling-standard:manage']::TEXT[]
   AND NOT ("permissions" @> ARRAY['qc:sampling-standard:write']::TEXT[]);
UPDATE "roles" SET "permissions" = array_append("permissions", 'qc:sampling-standard:publish')
 WHERE "permissions" @> ARRAY['qc:sampling-standard:manage']::TEXT[]
   AND NOT ("permissions" @> ARRAY['qc:sampling-standard:publish']::TEXT[]);
UPDATE "roles" SET "permissions" = array_remove("permissions", 'qc:sampling-standard:manage')
 WHERE "permissions" @> ARRAY['qc:sampling-standard:manage']::TEXT[];

-- ---------------------------------------------------------------------------------------------------
-- 4. Validate.
-- ---------------------------------------------------------------------------------------------------

-- BR1, BR2: the name is required, holds a character that is not a space (L131), and is unique without case and
-- outer spaces. effective_from stays NOT NULL (L212).
ALTER TABLE "qc_sampling_standards" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_name_check"
    CHECK ("name" ~ '[^[:space:]]');
CREATE UNIQUE INDEX "qc_sampling_standards_name_key" ON "qc_sampling_standards" (lower(btrim("name")));

-- List search (S22, D02). A trigram index on the column serves name ILIKE '%x%', the form of the other list
-- searches (units_name_trgm_idx, outlets_name_trgm); schema.prisma declares it, so a later diff keeps it (L014).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "qc_sampling_standards_name_trgm" ON "qc_sampling_standards" USING GIN ("name" gin_trgm_ops);

-- BR8: a published or archived version keeps its publish fields; the document code and the revision may be blank.
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_published_fields_check"
    CHECK ("status" NOT IN ('PUBLISHED', 'ARCHIVED')
       OR ("version_number" IS NOT NULL AND "published_by" IS NOT NULL AND "published_at" IS NOT NULL));

-- BR9, BR10: at most one default, and only on PUBLISHED (schema.prisma declares the partial index).
CREATE UNIQUE INDEX "qc_sampling_standards_one_default_key" ON "qc_sampling_standards"("is_default") WHERE (is_default = true);
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_default_published_check"
    CHECK (NOT "is_default" OR "status" = 'PUBLISHED');

-- BR3, AB11: a version built from the ISO table has one of the six AQL values. A legacy row keeps its value (BR19).
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_iso_check"
    CHECK (NOT "iso_based" OR "aql" IN (0.65, 1.0, 1.5, 2.5, 4.0, 6.5));

-- BR13: an empty reason is NULL, never blank (L131).
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_chosen_reason_check"
    CHECK ("chosen_reason" IS NULL OR "chosen_reason" ~ '[^[:space:]]');

-- S14, S17: CREATED stores after_state only; DELETED stores before_state only; every other type, the three new
-- ones included, stores both. An event type that this list does not name is refused, so a later type needs a
-- decision here. A stored state is a JSON object, so a JSON null value cannot pass as a state.
ALTER TABLE "qc_sampling_standard_events" ADD CONSTRAINT "qc_sampling_standard_events_states_check"
    CHECK ((CASE "event_type"
              WHEN 'CREATED' THEN "before_state" IS NULL AND "after_state" IS NOT NULL
              WHEN 'DELETED' THEN "before_state" IS NOT NULL AND "after_state" IS NULL
              WHEN 'UPDATED' THEN "before_state" IS NOT NULL AND "after_state" IS NOT NULL
              WHEN 'PUBLISHED' THEN "before_state" IS NOT NULL AND "after_state" IS NOT NULL
              WHEN 'DEFAULT_SET' THEN "before_state" IS NOT NULL AND "after_state" IS NOT NULL
              WHEN 'ARCHIVED' THEN "before_state" IS NOT NULL AND "after_state" IS NOT NULL
              WHEN 'RESTORED' THEN "before_state" IS NOT NULL AND "after_state" IS NOT NULL
            END) IS TRUE
       AND ("before_state" IS NULL OR jsonb_typeof("before_state") = 'object')
       AND ("after_state" IS NULL OR jsonb_typeof("after_state") = 'object'));

-- BR9, BR10, AB7: when a PUBLISHED or ARCHIVED row exists, exactly one PUBLISHED default exists, checked at
-- commit, so the last default cannot leave PUBLISHED or lose its mark, in one statement or in two.
-- Only an UPDATE can break the rule: an insert is a DRAFT without the mark (insert guard, default_published_check),
-- and a delete removes only a draft (state guard). The WHEN clause queues an event only for a row that can break
-- it (L236): a row that loses the mark, and a draft that leaves DRAFT without the mark. A second default fails the
-- partial unique index at once. The function takes a transaction advisory lock before it counts (L321), so two
-- commits never check against each other's old state; it waits on no row lock while it holds it (L460).
CREATE FUNCTION "qc_sampling_standards_default_exists_check"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  released_count INTEGER;
  default_count INTEGER;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'qc_sampling_read_committed: a write of sampling standard % needs read committed, not %',
      NEW."slug", current_setting('transaction_isolation')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_read_committed';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('qc_sampling_standards_default_exists'));
  SELECT (count(*) FILTER (WHERE s."status" <> 'DRAFT'))::INTEGER,
         (count(*) FILTER (WHERE s."status" = 'PUBLISHED' AND s."is_default"))::INTEGER
    INTO released_count, default_count
    FROM "qc_sampling_standards" s;
  IF released_count > 0 AND default_count <> 1 THEN
    RAISE EXCEPTION 'qc_sampling_standards_default_exists: % published or archived sampling standards need exactly one PUBLISHED default; % found',
      released_count, default_count
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_default_exists';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "qc_sampling_standards_default_exists"
AFTER UPDATE OF "status", "is_default" ON "qc_sampling_standards"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
WHEN ((OLD."is_default" AND NOT NEW."is_default")
   OR (OLD."status" = 'DRAFT' AND NEW."status" <> 'DRAFT' AND NOT NEW."is_default"))
EXECUTE FUNCTION "qc_sampling_standards_default_exists_check"();

-- The backfill ran before the deferred trigger existed: check the rule once here.
DO $$
DECLARE
  released_count INTEGER;
  default_count INTEGER;
BEGIN
  SELECT (count(*) FILTER (WHERE "status" <> 'DRAFT'))::INTEGER,
         (count(*) FILTER (WHERE "status" = 'PUBLISHED' AND "is_default"))::INTEGER
    INTO released_count, default_count
    FROM "qc_sampling_standards";
  IF released_count > 0 AND default_count <> 1 THEN
    RAISE EXCEPTION 'qc_sampling_standards_default_exists: the backfill left % defaults for % published versions',
      default_count, released_count;
  END IF;
END;
$$;

-- BR12, AB2 (L457): a plan row names a PUBLISHED version only. A published version can now change status, so the
-- guard reads it FOR SHARE: an insert waits for an archive in progress and then reads the committed status.
-- FOR KEY SHARE did not conflict with that update.
CREATE OR REPLACE FUNCTION "qc_decision_sampling_plans_published_standard_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  standard_status "QCSamplingStandardStatus";
BEGIN
  SELECT s."status" INTO standard_status
    FROM "qc_sampling_standards" s
   WHERE s."id" = NEW."standard_id"
     FOR SHARE;
  -- An unknown standard is left to the foreign key, which answers 23503.
  IF FOUND AND standard_status <> 'PUBLISHED' THEN
    RAISE EXCEPTION 'qc_decision_sampling_plans_published_standard: the sampling plan of decision % names standard % with status %',
      NEW."decision_id", NEW."standard_id", standard_status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_decision_sampling_plans_published_standard';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
