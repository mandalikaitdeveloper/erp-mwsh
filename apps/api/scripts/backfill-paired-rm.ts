/**
 * Obsolete since the item master release (IM12, IM16, K1): an item holds the FG and the RM role at
 * once, so there is no `paired_fg_id` to backfill, and the old `raw_materials` and `finish_goods`
 * tables are frozen history that no script writes. The file stays until P5 (impact checklist
 * IM-SEED-W02) so a stale runbook gets a clear refusal instead of a missing-file error.
 * Every entry point refuses and writes nothing.
 */
export const BACKFILL_PAIRED_RM_REFUSAL =
    "backfill-paired-rm sudah tidak berlaku: item master menyatukan FG dan RM dalam satu item, dan tabel lama dibekukan (IM16). Tidak ada yang ditulis.";

export const planBackfill = (): Promise<never> => Promise.reject(new Error(BACKFILL_PAIRED_RM_REFUSAL));

export const applyBackfill = (): Promise<never> => Promise.reject(new Error(BACKFILL_PAIRED_RM_REFUSAL));

if (import.meta.main) {
    console.error(BACKFILL_PAIRED_RM_REFUSAL);
    process.exit(1);
}
