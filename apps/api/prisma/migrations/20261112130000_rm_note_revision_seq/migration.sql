-- RM note history order (docs/modules/forecast/rm-notes/api.md, lesson L140).
-- Two revisions can share one changed_at millisecond; the random uuid id gave them a random order.
-- seq records the insert order and breaks the tie. Existing rows get seq in table order; their
-- changed_at values almost never tie, so the old history order stays. Data-preserving: no row changes.
-- Named after 20261112090000_fg_rm_pair_invariant so it sorts last (L138).

-- DropIndex
DROP INDEX "rm_planning_note_revisions_rm_id_changed_at_idx";

-- AlterTable
ALTER TABLE "rm_planning_note_revisions" ADD COLUMN     "seq" SERIAL NOT NULL;

-- CreateIndex
CREATE INDEX "rm_planning_note_revisions_rm_id_changed_at_seq_idx" ON "rm_planning_note_revisions"("rm_id", "changed_at" DESC, "seq" DESC);
