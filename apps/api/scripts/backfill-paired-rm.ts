/**
 * One-off backfill of `RawMaterial.paired_fg_id` by equal code (anchor groups, BR5).
 * Run by hand per deployment: `bun run --cwd apps/api backfill:paired-rm [--apply]`.
 * Default is a dry run that prints its changes. It writes only with `--apply`.
 */
import type { PrismaClient } from "@prisma/client";
import prisma from "../src/config/prisma.js";

type BackfillDb = Pick<PrismaClient, "$queryRaw" | "$transaction">;

export type BackfillPair = { rm_id: string; fg_id: string; code: string };
export type BackfillSkip = { code: string; reason: string };
export type BackfillPlan = { pairs: BackfillPair[]; skipped: BackfillSkip[] };

type CandidateRow = {
    code: string;
    rm_ids: string[];
    fg_ids: string[];
    rm_deleted: boolean;
    fg_deleted: boolean;
    rm_others: boolean;
    unit_mismatch: boolean;
    rm_paired: boolean;
    fg_taken: boolean;
    rm_grouped: boolean;
};

/**
 * Candidates are RM and FG that share `UPPER(TRIM(code)) = UPPER(TRIM(barcode))`. One query
 * returns every code with the facts needed to accept or skip it (no query per row).
 */
export const planBackfill = async (db: BackfillDb): Promise<BackfillPlan> => {
    const rows = await db.$queryRaw<CandidateRow[]>`
        SELECT
            UPPER(TRIM(rm.barcode)) AS code,
            ARRAY_AGG(DISTINCT rm.id) AS rm_ids,
            ARRAY_AGG(DISTINCT fg.id) AS fg_ids,
            BOOL_OR(rm.deleted_at IS NOT NULL) AS rm_deleted,
            BOOL_OR(fg.deleted_at IS NOT NULL) AS fg_deleted,
            BOOL_OR(rm.is_others) AS rm_others,
            -- FG README P11: a pair keeps one non-empty unit (the fg_rm_pair_invariant trigger refuses others).
            BOOL_OR(rm.unit_id IS NULL OR fg.unit_id IS NULL OR rm.unit_id <> fg.unit_id) AS unit_mismatch,
            BOOL_OR(rm.paired_fg_id IS NOT NULL) AS rm_paired,
            BOOL_OR(EXISTS (SELECT 1 FROM raw_materials taken WHERE taken.paired_fg_id = fg.id)) AS fg_taken,
            BOOL_OR(EXISTS (SELECT 1 FROM rm_anchor_group_items item WHERE item.rm_id = rm.id)) AS rm_grouped
        FROM raw_materials rm
        JOIN finish_goods fg ON UPPER(TRIM(fg.code)) = UPPER(TRIM(rm.barcode))
        WHERE rm.barcode IS NOT NULL
        GROUP BY UPPER(TRIM(rm.barcode))
        ORDER BY UPPER(TRIM(rm.barcode))
    `;

    const plan: BackfillPlan = { pairs: [], skipped: [] };
    for (const row of rows) {
        const skip = (reason: string) => plan.skipped.push({ code: row.code, reason });
        if (row.rm_ids.length > 1 || row.fg_ids.length > 1) skip("Cocok dengan lebih dari satu RM atau FG (ambiguous)");
        else if (row.rm_deleted) skip("RM sudah dihapus");
        else if (row.fg_deleted) skip("FG sudah dihapus");
        else if (row.rm_others) skip("RM bertipe Others");
        else if (row.unit_mismatch) skip("Unit FG dan RM berbeda atau kosong");
        else if (row.rm_paired) skip("RM sudah punya paired_fg_id");
        else if (row.fg_taken) skip("FG sudah dipasangkan ke RM lain");
        else if (row.rm_grouped) skip("RM sudah menjadi item grup anchor");
        else plan.pairs.push({ rm_id: row.rm_ids[0]!, fg_id: row.fg_ids[0]!, code: row.code });
    }

    // Regular, live, unpaired RM that no FG matches by code: reported so the operator can pair them by hand.
    const unmatched = await db.$queryRaw<Array<{ code: string }>>`
        SELECT DISTINCT UPPER(TRIM(rm.barcode)) AS code
        FROM raw_materials rm
        WHERE rm.barcode IS NOT NULL
          AND rm.deleted_at IS NULL
          AND rm.is_others = false
          AND rm.paired_fg_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM finish_goods fg WHERE UPPER(TRIM(fg.code)) = UPPER(TRIM(rm.barcode)))
        ORDER BY 1
    `;
    for (const row of unmatched) plan.skipped.push({ code: row.code, reason: "unmatched" });
    return plan;
};

export type BackfillResult = { updated: number; guarded: number };

/**
 * Writes the planned pairs in one transaction. Each update rechecks `paired_fg_id IS NULL`, so a
 * row paired after the plan is left alone and counted as guarded. Without `apply` it writes nothing.
 */
export const applyBackfill = async (
    db: BackfillDb,
    plan: BackfillPlan,
    options: { apply: boolean },
): Promise<BackfillResult> => {
    if (!options.apply || plan.pairs.length === 0) return { updated: 0, guarded: 0 };
    return db.$transaction(async (tx) => {
        const rmIds = plan.pairs.map((pair) => pair.rm_id);
        const fgIds = plan.pairs.map((pair) => pair.fg_id);
        // Lock both sides in id order first, so the guards below read committed, stable rows (D14).
        // FG before RM: the pair lock order of every pair writer (FG README P13).
        await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ANY(${[...fgIds].sort()}::text[]) ORDER BY id FOR SHARE`;
        await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ANY(${[...rmIds].sort()}::text[]) ORDER BY id FOR UPDATE`;
        // One statement for all pairs; the guards recheck every candidate rule of the plan at write time.
        const updated = await tx.$executeRaw`
            UPDATE raw_materials rm
            SET paired_fg_id = pair.fg_id
            FROM UNNEST(${rmIds}::text[], ${fgIds}::text[]) AS pair(rm_id, fg_id)
            JOIN finish_goods fg ON fg.id = pair.fg_id
            WHERE rm.id = pair.rm_id
              AND rm.paired_fg_id IS NULL
              AND rm.deleted_at IS NULL
              AND rm.is_others = false
              AND rm.unit_id IS NOT NULL
              AND rm.unit_id = fg.unit_id
              AND fg.deleted_at IS NULL
              AND UPPER(TRIM(rm.barcode)) = UPPER(TRIM(fg.code))
              AND (SELECT COUNT(*) FROM raw_materials same WHERE UPPER(TRIM(same.barcode)) = UPPER(TRIM(fg.code))) = 1
              AND (SELECT COUNT(*) FROM finish_goods same WHERE UPPER(TRIM(same.code)) = UPPER(TRIM(fg.code))) = 1
              AND NOT EXISTS (SELECT 1 FROM rm_anchor_group_items item WHERE item.rm_id = rm.id)
              AND NOT EXISTS (SELECT 1 FROM raw_materials taken WHERE taken.paired_fg_id = pair.fg_id)
        `;
        return { updated, guarded: plan.pairs.length - updated };
    });
};

const printPlan = (plan: BackfillPlan, apply: boolean): void => {
    console.log(`${apply ? "APPLY" : "DRY RUN"}: ${plan.pairs.length} pair(s), ${plan.skipped.length} skipped`);
    for (const pair of plan.pairs) console.log(`  pair    ${pair.code}  rm=${pair.rm_id}  fg=${pair.fg_id}`);
    for (const entry of plan.skipped) console.log(`  skipped ${entry.code}  ${entry.reason}`);
};

if (import.meta.main) {
    const apply = process.argv.includes("--apply");
    const plan = await planBackfill(prisma);
    printPlan(plan, apply);
    const result = await applyBackfill(prisma, plan, { apply });
    if (apply) console.log(`Updated ${result.updated} row(s), ${result.guarded} guarded.`);
    else console.log("No row written. Re-run with --apply to write.");
    await prisma.$disconnect();
}
