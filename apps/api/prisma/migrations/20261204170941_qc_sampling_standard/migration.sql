-- QC sampling standard (docs/modules/qc/sampling-standard/data.md, plan 2026-12-04 note N1).
-- Prisma generated the enums, the five tables, their keys, indexes, and foreign keys. It also generated
-- three DROP INDEX statements for partial indexes that live only in older migration SQL
-- (prqc_reject_replace_one_per_followup, prqc_reject_replace_reversal_one_per_followup,
-- stock_opnames_one_active_per_warehouse); those drops are unrelated to this change and were removed by
-- hand (L014). The CHECK rules and the six guard triggers at the end are hand-written: Prisma declares
-- neither (D13). Prisma shows no trigger (L261); this file and data.md name them.
-- The migration changes no existing table and inserts no row.

-- CreateEnum
CREATE TYPE "QCSamplingStandardStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "QCInspectionLevel" AS ENUM ('S1', 'S2', 'S3', 'S4', 'I', 'II', 'III');

-- CreateEnum
CREATE TYPE "QCFullInspectionReason" AS ENUM ('LIMIT', 'LOT_NOT_ABOVE_SAMPLE');

-- CreateEnum
CREATE TYPE "QCSamplingStandardEventType" AS ENUM ('CREATED', 'UPDATED', 'PUBLISHED', 'DELETED');

-- CreateTable
CREATE TABLE "qc_sampling_standards" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "status" "QCSamplingStandardStatus" NOT NULL DEFAULT 'DRAFT',
    "version_number" INTEGER,
    "document_code" VARCHAR(50) NOT NULL DEFAULT '',
    "revision" VARCHAR(20) NOT NULL DEFAULT '',
    "basis" VARCHAR(200) NOT NULL DEFAULT '',
    "aql" DECIMAL(7,3) NOT NULL,
    "default_level" "QCInspectionLevel" NOT NULL,
    "full_inspection_limit" INTEGER NOT NULL,
    "effective_from" DATE NOT NULL,
    "notes" VARCHAR(1000) NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "published_by" VARCHAR(100),
    "published_at" TIMESTAMP(3),

    CONSTRAINT "qc_sampling_standards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_sampling_ranges" (
    "id" UUID NOT NULL,
    "standard_id" UUID NOT NULL,
    "lot_min" INTEGER NOT NULL,
    "lot_max" INTEGER,

    CONSTRAINT "qc_sampling_ranges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "qc_sampling_cells" (
    "range_id" UUID NOT NULL,
    "level" "QCInspectionLevel" NOT NULL,
    "sample_size" INTEGER NOT NULL,
    "ac" INTEGER NOT NULL,

    CONSTRAINT "qc_sampling_cells_pkey" PRIMARY KEY ("range_id","level")
);

-- CreateTable
CREATE TABLE "qc_decision_sampling_plans" (
    "decision_id" UUID NOT NULL,
    "standard_id" UUID NOT NULL,
    "level" "QCInspectionLevel" NOT NULL,
    "lot_min" INTEGER NOT NULL,
    "lot_max" INTEGER,
    "lot_qty" DECIMAL(18,2) NOT NULL,
    "cell_sample_size" INTEGER NOT NULL,
    "cell_ac" INTEGER NOT NULL,
    "sample_size" INTEGER NOT NULL,
    "ac" INTEGER NOT NULL,
    "full_inspection_reason" "QCFullInspectionReason",

    CONSTRAINT "qc_decision_sampling_plans_pkey" PRIMARY KEY ("decision_id")
);

-- CreateTable
CREATE TABLE "qc_sampling_standard_events" (
    "id" UUID NOT NULL,
    "event_type" "QCSamplingStandardEventType" NOT NULL,
    "standard_id" UUID NOT NULL,
    "standard_slug" VARCHAR(255) NOT NULL,
    "actor_id" VARCHAR(36) NOT NULL,
    "actor_email" VARCHAR(100) NOT NULL,
    "idempotency_scope" VARCHAR(100) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "before_state" JSONB,
    "after_state" JSONB,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_sampling_standard_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_sampling_standards_slug_key" ON "qc_sampling_standards"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_sampling_standards_version_number_key" ON "qc_sampling_standards"("version_number");

-- CreateIndex
CREATE INDEX "qc_sampling_standards_active_idx" ON "qc_sampling_standards"("status", "effective_from", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "qc_sampling_standards_one_draft_key" ON "qc_sampling_standards"("status") WHERE (status = 'DRAFT');

-- CreateIndex
CREATE UNIQUE INDEX "qc_sampling_ranges_standard_id_lot_min_key" ON "qc_sampling_ranges"("standard_id", "lot_min");

-- CreateIndex
CREATE INDEX "qc_decision_sampling_plans_standard_id_idx" ON "qc_decision_sampling_plans"("standard_id");

-- CreateIndex
CREATE INDEX "qc_sampling_standard_events_standard_id_created_at_idx" ON "qc_sampling_standard_events"("standard_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "qc_sampling_standard_events_idempotency_key" ON "qc_sampling_standard_events"("idempotency_scope", "idempotency_key");

-- AddForeignKey
ALTER TABLE "qc_sampling_ranges" ADD CONSTRAINT "qc_sampling_ranges_standard_id_fkey" FOREIGN KEY ("standard_id") REFERENCES "qc_sampling_standards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_sampling_cells" ADD CONSTRAINT "qc_sampling_cells_range_id_fkey" FOREIGN KEY ("range_id") REFERENCES "qc_sampling_ranges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "qc_decisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_standard_id_fkey" FOREIGN KEY ("standard_id") REFERENCES "qc_sampling_standards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------------
-- Hand-written: CHECK rules (data.md → Models, D13). One rule per name, so a test matches one name
-- (SQLSTATE 23514). A rule that compares two columns skips the comparison only where the other column
-- breaks its own rule and no value can pass both: Ac against n unit below 1, n unit against lot_qty
-- below 1. Together the rules accept the same rows; a row with one wrong field fails on one name.
-- ---------------------------------------------------------------------------------------------------

-- BR5: a draft has no publish fields. A published row has all three, and a document code and a
-- revision that are not blank (L131).
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_draft_fields_check"
    CHECK ("status" <> 'DRAFT'
       OR ("version_number" IS NULL AND "published_by" IS NULL AND "published_at" IS NULL));
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_published_fields_check"
    CHECK ("status" <> 'PUBLISHED'
       OR ("version_number" IS NOT NULL AND "published_by" IS NOT NULL AND "published_at" IS NOT NULL
           AND "document_code" ~ '[^[:space:]]' AND "revision" ~ '[^[:space:]]'));
-- The column keeps three decimals, the scale of the rule, so no round() term (L116).
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_aql_check"
    CHECK ("aql" > 0 AND "aql" <= 1000);
ALTER TABLE "qc_sampling_standards" ADD CONSTRAINT "qc_sampling_standards_full_inspection_limit_check"
    CHECK ("full_inspection_limit" >= 0 AND "full_inspection_limit" <= 1000000);

-- A range: lot_min 1 to 1,000,000,000. Only the open range has no lot_max.
ALTER TABLE "qc_sampling_ranges" ADD CONSTRAINT "qc_sampling_ranges_lot_bounds_check"
    CHECK ("lot_min" >= 1 AND "lot_min" <= 1000000000
       AND ("lot_max" IS NULL OR ("lot_max" >= "lot_min" AND "lot_max" <= 1000000000)));

-- BR5: n unit 1 to 1,000,000; Ac below n unit. Re = Ac + 1 is not stored.
ALTER TABLE "qc_sampling_cells" ADD CONSTRAINT "qc_sampling_cells_sample_size_check"
    CHECK ("sample_size" >= 1 AND "sample_size" <= 1000000);
ALTER TABLE "qc_sampling_cells" ADD CONSTRAINT "qc_sampling_cells_ac_check"
    CHECK ("ac" >= 0 AND ("sample_size" < 1 OR "ac" < "sample_size"));

-- BR12: the stored plan. lot_qty is whole (the column has two decimals, L116). The cell values follow
-- the cell rules, the range values the range rule. A full inspection has a reason exactly when
-- n unit equals lot_qty (BR10, L434).
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_lot_qty_check"
    CHECK ("lot_qty" = trunc("lot_qty") AND "lot_qty" >= 1 AND "lot_qty" <= 999999999999);
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_sample_size_check"
    CHECK ("sample_size" >= 1 AND "sample_size" <= 1000000
       AND ("lot_qty" < 1 OR "sample_size" <= "lot_qty"));
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_ac_check"
    CHECK ("ac" >= 0 AND ("sample_size" < 1 OR "ac" < "sample_size"));
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_cell_check"
    CHECK ("cell_sample_size" >= 1 AND "cell_sample_size" <= 1000000
       AND "cell_ac" >= 0 AND "cell_ac" < "cell_sample_size");
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_lot_bounds_check"
    CHECK ("lot_min" >= 1 AND "lot_min" <= 1000000000
       AND ("lot_max" IS NULL OR ("lot_max" >= "lot_min" AND "lot_max" <= 1000000000)));
ALTER TABLE "qc_decision_sampling_plans" ADD CONSTRAINT "qc_decision_sampling_plans_full_inspection_reason_check"
    CHECK (("full_inspection_reason" IS NOT NULL) = ("sample_size" = "lot_qty"));

-- S14: CREATED stores after_state only; DELETED stores before_state only; UPDATED and PUBLISHED store
-- both. A stored state is a JSON object, so a JSON null value cannot pass as a state.
ALTER TABLE "qc_sampling_standard_events" ADD CONSTRAINT "qc_sampling_standard_events_states_check"
    CHECK (("before_state" IS NULL) = ("event_type" = 'CREATED')
       AND ("after_state" IS NULL) = ("event_type" = 'DELETED')
       AND ("before_state" IS NULL OR jsonb_typeof("before_state") = 'object')
       AND ("after_state" IS NULL OR jsonb_typeof("after_state") = 'object'));

-- ---------------------------------------------------------------------------------------------------
-- Hand-written: guard triggers (data.md → Data rules, plan note N1, D13, D14).
-- Each refusal raises check_violation (23514) with CONSTRAINT = '<rule name>', and its message starts
-- with the rule name: adapter-pg drops the CONSTRAINT field, so isPrismaCheckViolationOn
-- (src/lib/prisma-errors.ts) reads the prefix.
-- Every guard is a BEFORE ROW trigger: PostgreSQL locks the target row of an UPDATE or a DELETE before
-- the trigger runs. The functions are VOLATILE, so at READ COMMITTED each query takes a new snapshot,
-- also after a lock wait. The four standard guards refuse any other isolation level first: a
-- REPEATABLE READ snapshot would hide a committed matrix change from the publish guard.
-- TRUNCATE is not guarded: row triggers do not fire on it, and the test resets truncate the tables.
-- ---------------------------------------------------------------------------------------------------

-- Insert guard (BR2): a new standard starts as DRAFT, so the publish transition is the only way to a
-- published version.
CREATE FUNCTION "qc_sampling_standards_insert_guard"() RETURNS trigger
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
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_sampling_standards_insert_guard"
BEFORE INSERT ON "qc_sampling_standards"
FOR EACH ROW EXECUTE FUNCTION "qc_sampling_standards_insert_guard"();

-- Published guard (BR2) and publish guard (BR5), one function and one trigger.
-- A row whose stored status is PUBLISHED is never updated or deleted.
-- DRAFT -> PUBLISHED runs the range policy on the committed matrix: 1 to 50 ranges, contiguous from
-- the first lot_min, exactly the last range open, seven cells per range. The update holds the row lock
-- of the standard, and every matrix write locks that row FOR SHARE NOWAIT, so the matrix cannot change
-- while the policy reads it. The CHECK rules cover the document fields, n unit, and Ac.
CREATE FUNCTION "qc_sampling_standards_state_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  range_count INTEGER;
  broken_range_count INTEGER;
  incomplete_range_count INTEGER;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'qc_sampling_read_committed: a write of sampling standard % needs read committed, not %',
      OLD."slug", current_setting('transaction_isolation')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_read_committed';
  END IF;

  IF OLD."status" = 'PUBLISHED' THEN
    RAISE EXCEPTION 'qc_sampling_standards_published_frozen: published sampling standard % refuses %',
      OLD."slug", TG_OP
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_published_frozen';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW."status" = 'PUBLISHED' THEN
    SELECT count(*)::INTEGER,
           (count(*) FILTER (WHERE CASE
              WHEN ranges.next_lot_min IS NULL THEN ranges."lot_max" IS NOT NULL
              ELSE ranges."lot_max" IS NULL OR ranges.next_lot_min <> ranges."lot_max" + 1
            END))::INTEGER,
           (count(*) FILTER (WHERE ranges.cell_count <> 7))::INTEGER
      INTO range_count, broken_range_count, incomplete_range_count
      FROM (
        SELECT r."lot_min",
               r."lot_max",
               lead(r."lot_min") OVER (ORDER BY r."lot_min") AS next_lot_min,
               (SELECT count(*) FROM "qc_sampling_cells" c WHERE c."range_id" = r."id") AS cell_count
          FROM "qc_sampling_ranges" r
         WHERE r."standard_id" = OLD."id"
      ) ranges;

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
    IF incomplete_range_count > 0 THEN
      RAISE EXCEPTION 'qc_sampling_standards_publish_ranges: % ranges of sampling standard % do not have seven cells',
        incomplete_range_count, OLD."slug"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standards_publish_ranges';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_sampling_standards_state_guard"
BEFORE UPDATE OR DELETE ON "qc_sampling_standards"
FOR EACH ROW EXECUTE FUNCTION "qc_sampling_standards_state_guard"();

-- Matrix guard (BR2, D14) on ranges. Order: isolation level, parent move, then the parent status.
-- The parent standard is locked FOR SHARE NOWAIT before its status is read. A conflicting parent lock
-- fails the statement at once with 55P03, so the trigger never waits while it holds its child row lock.
-- An insert or an update needs a parent that the trigger can see, lock, and read as DRAFT. A delete
-- without a visible parent passes: that is the cascade of a draft delete in the same transaction.
CREATE FUNCTION "qc_sampling_ranges_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  parent_id UUID;
  parent_status "QCSamplingStandardStatus";
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'qc_sampling_read_committed: a write of a sampling range needs read committed, not %',
      current_setting('transaction_isolation')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_read_committed';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW."standard_id" IS DISTINCT FROM OLD."standard_id" THEN
    RAISE EXCEPTION 'qc_sampling_matrix_parent_move: sampling range % cannot move from standard % to %',
      OLD."id", OLD."standard_id", NEW."standard_id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_matrix_parent_move';
  END IF;

  IF TG_OP = 'DELETE' THEN
    parent_id := OLD."standard_id";
  ELSE
    parent_id := NEW."standard_id";
  END IF;

  SELECT s."status" INTO parent_status
    FROM "qc_sampling_standards" s
   WHERE s."id" = parent_id
     FOR SHARE NOWAIT;

  IF parent_status IS NULL AND TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF parent_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'qc_sampling_matrix_draft_parent: a sampling range can change only under a visible DRAFT standard; standard % is %',
      parent_id, coalesce(parent_status::TEXT, 'not visible')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_matrix_draft_parent';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_sampling_ranges_guard"
BEFORE INSERT OR UPDATE OR DELETE ON "qc_sampling_ranges"
FOR EACH ROW EXECUTE FUNCTION "qc_sampling_ranges_guard"();

-- Matrix guard on cells: the rules of the range guard. The cell finds its parent standard through its
-- range, in one statement that locks only the standard row (FOR SHARE OF s NOWAIT).
CREATE FUNCTION "qc_sampling_cells_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  target_range_id UUID;
  parent_status "QCSamplingStandardStatus";
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'qc_sampling_read_committed: a write of a sampling cell needs read committed, not %',
      current_setting('transaction_isolation')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_read_committed';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW."range_id" IS DISTINCT FROM OLD."range_id" THEN
    RAISE EXCEPTION 'qc_sampling_matrix_parent_move: sampling cell % of range % cannot move to range %',
      OLD."level", OLD."range_id", NEW."range_id"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_matrix_parent_move';
  END IF;

  IF TG_OP = 'DELETE' THEN
    target_range_id := OLD."range_id";
  ELSE
    target_range_id := NEW."range_id";
  END IF;

  SELECT s."status" INTO parent_status
    FROM "qc_sampling_ranges" r
    JOIN "qc_sampling_standards" s ON s."id" = r."standard_id"
   WHERE r."id" = target_range_id
     FOR SHARE OF s NOWAIT;

  IF parent_status IS NULL AND TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF parent_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'qc_sampling_matrix_draft_parent: a sampling cell can change only under a visible DRAFT standard; the standard of range % is %',
      target_range_id, coalesce(parent_status::TEXT, 'not visible')
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_matrix_draft_parent';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_sampling_cells_guard"
BEFORE INSERT OR UPDATE OR DELETE ON "qc_sampling_cells"
FOR EACH ROW EXECUTE FUNCTION "qc_sampling_cells_guard"();

-- Frozen plan guard (BR12, D11): the plan of a decision is never updated or deleted.
CREATE FUNCTION "qc_decision_sampling_plans_frozen_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  RAISE EXCEPTION 'qc_decision_sampling_plans_frozen: the sampling plan of decision % refuses %',
    OLD."decision_id", TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_decision_sampling_plans_frozen';
END;
$$;

CREATE TRIGGER "qc_decision_sampling_plans_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_decision_sampling_plans"
FOR EACH ROW EXECUTE FUNCTION "qc_decision_sampling_plans_frozen_guard"();

-- Append-only event guard (S11, S14, S17): the history and the replay answer never change.
CREATE FUNCTION "qc_sampling_standard_events_append_only_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  RAISE EXCEPTION 'qc_sampling_standard_events_append_only: sampling standard event % refuses %',
    OLD."id", TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_sampling_standard_events_append_only';
END;
$$;

CREATE TRIGGER "qc_sampling_standard_events_append_only_guard"
BEFORE UPDATE OR DELETE ON "qc_sampling_standard_events"
FOR EACH ROW EXECUTE FUNCTION "qc_sampling_standard_events_append_only_guard"();

