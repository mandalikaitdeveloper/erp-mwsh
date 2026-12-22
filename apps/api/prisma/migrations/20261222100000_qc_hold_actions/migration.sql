-- The three texts of a Hold for part IV of its Berita Acara (docs/modules/qc/form-templates/data.md). A new table with its CHECKs and two
-- triggers: it changes no row and removes no row. A Hold from before this change has no row, so its Berita Acara prints empty lines.
-- Forward-only: never drop qc_hold_actions after a revision exists, because its rows are the history of BR19 (S17).
-- Prisma generated the table, its indexes, and its foreign keys (prisma migrate diff, L085). It also generated DROP INDEX statements for
-- five indexes that live only in older migration SQL; those drops are unrelated to this change and were removed by hand (L014).

-- CreateTable
CREATE TABLE "qc_hold_actions" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "decision_id" UUID,
    "count_id" UUID,
    "revision" INTEGER NOT NULL,
    "root_cause" VARCHAR(2000),
    "corrective_action" VARCHAR(2000),
    "preventive_action" VARCHAR(2000),
    "changed_by" VARCHAR(100) NOT NULL,
    "changed_by_id" VARCHAR(36) NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qc_hold_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "qc_hold_actions_slug_key" ON "qc_hold_actions"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "qc_hold_actions_decision_id_revision_key" ON "qc_hold_actions"("decision_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "qc_hold_actions_count_id_revision_key" ON "qc_hold_actions"("count_id", "revision");

-- AddForeignKey
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "qc_decisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "qc_counts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The rules below are in this file only. schema.prisma cannot express a CHECK or a trigger (L261).

-- I1: a revision has exactly one owner, a quality Hold or a quantity Hold.
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_owner_check" CHECK (num_nonnulls("decision_id", "count_id") = 1);

-- I3: an empty text is NULL, never blank. The set is the one of JavaScript trim, as in qc_lots_supplier_batch_check.
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_root_cause_check"
    CHECK ("root_cause" IS NULL OR "root_cause" ~ '[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]');
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_corrective_action_check"
    CHECK ("corrective_action" IS NULL OR "corrective_action" ~ '[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]');
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_preventive_action_check"
    CHECK ("preventive_action" IS NULL OR "preventive_action" ~ '[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]');

-- I4, I6: the numbers start at 1, and the first revision has at least one text. A later one can clear all three.
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_revision_check" CHECK ("revision" >= 1);
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_first_revision_check"
    CHECK ("revision" > 1 OR num_nonnulls("root_cause", "corrective_action", "preventive_action") > 0);

-- I2, I4: the owner is a Hold, and the number is the newest one plus 1. The result of a saved check never changes, so the read of the
-- owner needs no lock. Two parallel inserts of one number meet the unique indexes. A row without exactly one owner meets I1.
CREATE FUNCTION "qc_hold_actions_insert_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  newest INTEGER;
BEGIN
  IF num_nonnulls(NEW."decision_id", NEW."count_id") <> 1 THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "qc_decisions" WHERE "id" = NEW."decision_id" AND "result" = 'HOLD')
    AND NOT EXISTS (SELECT 1 FROM "qc_counts" WHERE "id" = NEW."count_id" AND "outcome" = 'HOLD') THEN
    RAISE EXCEPTION 'qc_hold_actions_insert_guard: the owner of revision % is not a Hold', NEW."revision"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_hold_actions_insert_guard';
  END IF;
  IF NEW."decision_id" IS NOT NULL THEN
    SELECT max("revision") INTO newest FROM "qc_hold_actions" WHERE "decision_id" = NEW."decision_id";
  ELSE
    SELECT max("revision") INTO newest FROM "qc_hold_actions" WHERE "count_id" = NEW."count_id";
  END IF;
  IF NEW."revision" <> COALESCE(newest, 0) + 1 THEN
    RAISE EXCEPTION 'qc_hold_actions_insert_guard: revision % does not follow revision %', NEW."revision", COALESCE(newest, 0)
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_hold_actions_insert_guard';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_hold_actions_insert_guard"
BEFORE INSERT ON "qc_hold_actions"
FOR EACH ROW EXECUTE FUNCTION "qc_hold_actions_insert_guard"();

-- I5 (D11, S13): a revision never changes and is never deleted.
CREATE FUNCTION "qc_hold_actions_frozen_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
BEGIN
  RAISE EXCEPTION 'qc_hold_actions_frozen_guard: row % of % refuses %', OLD."id", TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_hold_actions_frozen_guard';
END;
$$;

CREATE TRIGGER "qc_hold_actions_frozen_guard"
BEFORE UPDATE OR DELETE ON "qc_hold_actions"
FOR EACH ROW EXECUTE FUNCTION "qc_hold_actions_frozen_guard"();
