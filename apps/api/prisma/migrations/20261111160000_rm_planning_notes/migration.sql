-- CreateTable
CREATE TABLE "rm_planning_notes" (
    "id" TEXT NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "note" VARCHAR(2000) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_planning_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rm_planning_note_revisions" (
    "id" TEXT NOT NULL,
    "rm_id" VARCHAR(36) NOT NULL,
    "month" SMALLINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "note_before" VARCHAR(2000),
    "note_after" VARCHAR(2000),
    "version_after" INTEGER NOT NULL,
    "changed_by" VARCHAR(100) NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rm_planning_note_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rm_planning_notes_rm_id_month_year_key" ON "rm_planning_notes"("rm_id", "month", "year");

-- CreateIndex
CREATE INDEX "rm_planning_note_revisions_rm_id_changed_at_idx" ON "rm_planning_note_revisions"("rm_id", "changed_at" DESC);

-- CreateIndex
CREATE INDEX "rm_planning_note_revisions_rm_id_year_month_idx" ON "rm_planning_note_revisions"("rm_id", "year", "month");

-- AddForeignKey
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- CHECK constraints (plan N1; Prisma cannot express them)
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_month_check" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_year_check" CHECK ("year" BETWEEN 2000 AND 2100);
-- btrim() without a second argument removes only spaces; the class also refuses newlines and tabs.
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_note_check" CHECK ("note" ~ '[^[:space:]]');
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_month_check" CHECK ("month" BETWEEN 1 AND 12);
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_year_check" CHECK ("year" BETWEEN 2000 AND 2100);
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_text_check" CHECK ("note_before" IS NOT NULL OR "note_after" IS NOT NULL);
