-- QC sampling standard, QA finding Q4 (F8; docs/modules/qc/sampling-standard/data.md → Data rules).
-- A plan row of a decision names a published version only. The API stores the plan of the active published
-- version; this guard also refuses a direct SQL insert that names a draft. A published version never changes
-- status (qc_sampling_standards_published_frozen), so the read needs no row lock that blocks a publish:
-- FOR KEY SHARE matches the lock of the foreign key qc_decision_sampling_plans_standard_id_fkey.
-- The migration changes no existing row and inserts no row.

CREATE FUNCTION "qc_decision_sampling_plans_published_standard_guard"() RETURNS trigger
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
  standard_status "QCSamplingStandardStatus";
BEGIN
  SELECT s."status" INTO standard_status
    FROM "qc_sampling_standards" s
   WHERE s."id" = NEW."standard_id"
     FOR KEY SHARE;
  -- An unknown standard is left to the foreign key, which answers 23503.
  IF FOUND AND standard_status <> 'PUBLISHED' THEN
    RAISE EXCEPTION 'qc_decision_sampling_plans_published_standard: the sampling plan of decision % names standard % with status %',
      NEW."decision_id", NEW."standard_id", standard_status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'qc_decision_sampling_plans_published_standard';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "qc_decision_sampling_plans_published_standard_guard"
BEFORE INSERT ON "qc_decision_sampling_plans"
FOR EACH ROW EXECUTE FUNCTION "qc_decision_sampling_plans_published_standard_guard"();
