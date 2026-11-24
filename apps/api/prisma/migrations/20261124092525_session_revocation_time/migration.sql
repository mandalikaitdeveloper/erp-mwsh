-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "sessions_revoked_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "sso_revoked_at" TIMESTAMPTZ(3);

-- Plan N5, D13: a revocation time only grows. GREATEST ignores nulls, so a null or an earlier
-- value never overwrites a later one. A CHECK cannot read the old row, so the rule is a trigger.
CREATE OR REPLACE FUNCTION "accounts_sessions_revoked_at_monotonic"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."sessions_revoked_at" := GREATEST(OLD."sessions_revoked_at", NEW."sessions_revoked_at");
  RETURN NEW;
END;
$$;

CREATE TRIGGER "accounts_sessions_revoked_at_monotonic"
BEFORE UPDATE OF "sessions_revoked_at" ON "accounts"
FOR EACH ROW EXECUTE FUNCTION "accounts_sessions_revoked_at_monotonic"();

CREATE OR REPLACE FUNCTION "roles_sso_revoked_at_monotonic"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."sso_revoked_at" := GREATEST(OLD."sso_revoked_at", NEW."sso_revoked_at");
  RETURN NEW;
END;
$$;

CREATE TRIGGER "roles_sso_revoked_at_monotonic"
BEFORE UPDATE OF "sso_revoked_at" ON "roles"
FOR EACH ROW EXECUTE FUNCTION "roles_sso_revoked_at_monotonic"();
