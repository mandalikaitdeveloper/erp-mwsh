-- The four Berita Acara texts of a HOLD, one append-only row per change (docs/modules/qc/form-templates/data.md; BR1, BR10, BR11).
-- A new table, six CHECKs, and two triggers: it changes no row and removes no row. A HOLD from before it has no row.
-- Forward-only: never drop qc_hold_actions after a revision exists, because its rows are the history of BR10 (I6).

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
    "conclusion" VARCHAR(2000),
    "changed_by" VARCHAR(100) NOT NULL,
    "changed_by_id" VARCHAR(36) NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL,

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

-- I1: a row has exactly one owner, a quality HOLD or a quantity HOLD.
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_owner_check" CHECK (num_nonnulls("decision_id", "count_id") = 1);

-- I3 (BR11): a text is NULL, or has a character that is not whitespace. A text can have line breaks. VARCHAR(2000) bounds the length.
-- The set is the one of JavaScript trim (ECMAScript WhiteSpace and LineTerminator), as in qc_lots_supplier_batch_check.
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_root_cause_check" CHECK (
  "root_cause" IS NULL OR "root_cause" ~ '[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]'
);
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_corrective_action_check" CHECK (
  "corrective_action" IS NULL OR "corrective_action" ~ '[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]'
);
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_preventive_action_check" CHECK (
  "preventive_action" IS NULL OR "preventive_action" ~ '[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]'
);
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_conclusion_check" CHECK (
  "conclusion" IS NULL OR "conclusion" ~ '[^\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]'
);

-- I5: the first revision has at least one text. A later revision can clear all four.
ALTER TABLE "qc_hold_actions" ADD CONSTRAINT "qc_hold_actions_first_revision_check" CHECK (
  "revision" <> 1 OR num_nonnulls("root_cause", "corrective_action", "preventive_action", "conclusion") >= 1
);

-- I2 and I4: the owner is a HOLD, and the revision is the newest one of that owner plus 1. The result of a saved check never changes,
-- so the owner needs no lock. Two parallel inserts read the same newest revision; the unique indexes refuse the second one.
-- A row without exactly one owner goes on to qc_hold_actions_owner_check, and an unknown owner to its foreign key.
CREATE FUNCTION "qc_hold_actions_insert_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  owner_result TEXT;
  newest_revision INTEGER;
BEGIN
  IF num_nonnulls(NEW."decision_id", NEW."count_id") <> 1 THEN
    RETURN NEW;
  END IF;

  IF NEW."decision_id" IS NOT NULL THEN
    SELECT "result"::text INTO owner_result FROM "qc_decisions" WHERE "id" = NEW."decision_id";
    SELECT MAX("revision") INTO newest_revision FROM "qc_hold_actions" WHERE "decision_id" = NEW."decision_id";
  ELSE
    SELECT "outcome"::text INTO owner_result FROM "qc_counts" WHERE "id" = NEW."count_id";
    SELECT MAX("revision") INTO newest_revision FROM "qc_hold_actions" WHERE "count_id" = NEW."count_id";
  END IF;

  IF owner_result <> 'HOLD' THEN
    RAISE EXCEPTION 'qc_hold_actions_insert_guard: the owner of row % is %, not HOLD', NEW."id", owner_result
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_hold_actions_insert_guard';
  END IF;
  IF NEW."revision" IS DISTINCT FROM COALESCE(newest_revision, 0) + 1 THEN
    RAISE EXCEPTION 'qc_hold_actions_insert_guard: row % has revision %, expected %', NEW."id", NEW."revision", COALESCE(newest_revision, 0) + 1
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_hold_actions_insert_guard';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_hold_actions_insert_guard"
BEFORE INSERT ON "qc_hold_actions"
FOR EACH ROW EXECUTE FUNCTION "qc_hold_actions_insert_guard"();

-- I6 (D11): a revision never changes and is never deleted.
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
