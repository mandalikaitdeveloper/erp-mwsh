-- Trigram indexes for the activity log contains (ILIKE) filters on description and email (plan Amendment 1, BR14).
-- pg_trgm already exists (20260708062748_outlet_crud). The diff also proposed DROP INDEX for three raw-SQL partial
-- indexes that schema.prisma does not declare; they are removed here on purpose (backend-database, Migration workflow).

-- CreateIndex
CREATE INDEX "logging_activities_description_trgm_idx" ON "logging_activities" USING GIN ("description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "logging_activities_email_trgm_idx" ON "logging_activities" USING GIN ("email" gin_trgm_ops);
