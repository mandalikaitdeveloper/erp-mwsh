import type { PrismaClient } from "@prisma/client";
import { logActivityForTransaction } from "../../src/lib/activity-logger.js";
import { ControlTotalMismatch, findMismatches, formatTotals, type ControlTotal } from "./control-totals.js";
import { parseMappingFile } from "./mapping-file.js";
import { readPlan } from "./plan.js";
import { checkPreconditions } from "./preconditions.js";
import { formatBlockers, formatCounts, formatMappingRefusals, formatPreconditionRefusals, type RunReport } from "./report.js";
import { issuanceStage } from "./stage-issuance.js";
import { itemKeysStage } from "./stage-item-keys.js";
import { itemsStage } from "./stage-items.js";
import { suppliersRecipesStage } from "./stage-suppliers-recipes.js";
import { MigrationRefusal, SCRIPT_ACTOR, type Stage, type StageContext } from "./stage.js";

/**
 * The stages of the write transaction, in order (flow.md §2). T9 adds stage 5 (stock): one module that exports a
 * `Stage`, appended here. Nothing else changes. Stage 4 reads the map that stage 3 leaves in `itemMap`.
 */
export const STAGES: readonly Stage[] = [itemsStage, suppliersRecipesStage, itemKeysStage, issuanceStage];

/** Key of the transaction-scoped advisory lock: two runs of the script never write at the same time (D14). */
const LOCK_KEY = "item-migration";

type TransactionRunner = Pick<PrismaClient, "$transaction">;

export type ApplyResult = { exitCode: 0 | 1; lines: string[]; report: RunReport };

/**
 * `--apply` (flow.md §2 steps 4–6): one transaction. Its first statement takes the advisory lock; the preconditions,
 * the plan, and the blockers run again inside it; then each stage writes; the control totals are compared before the
 * commit. A refusal or blocker writes nothing and returns exit code 1. A total mismatch or a database error throws
 * inside the transaction, so nothing is written (BR13); a mismatch returns exit code 1.
 */
export async function runApply(db: TransactionRunner, options: { mapping: Buffer | null; stages?: readonly Stage[] }): Promise<ApplyResult> {
    const parsed = options.mapping ? parseMappingFile(options.mapping) : { rows: [], refusals: [] };
    const stages = options.stages ?? STAGES;
    const base = { mode: "APPLY" as const, cutover_month: null, counts: null, refusals: [], mapping_refusals: [], blockers: [] };

    try {
        return await db.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY}))`;
            // Sized from the rehearsal (T10): a stage that waits on a lock or runs too long fails and rolls back.
            await tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
            await tx.$executeRaw`SET LOCAL statement_timeout = '600s'`;

            const preconditionRefusals = await checkPreconditions(tx);
            if (preconditionRefusals.length > 0) {
                return { exitCode: 1 as const, lines: formatPreconditionRefusals(preconditionRefusals), report: { ...base, refusals: preconditionRefusals } };
            }

            const plan = await readPlan(tx, parsed);
            if (plan.refusals.length > 0 || plan.blockers.length > 0) {
                const lines = [...formatMappingRefusals(plan.refusals), ...(plan.blockers.length > 0 ? formatBlockers(plan.blockers) : [])];
                return {
                    exitCode: 1 as const, lines: [...lines, ...formatCounts(plan.planned)],
                    report: { ...base, cutover_month: plan.month, counts: plan.planned, mapping_refusals: plan.refusals, blockers: plan.blockers },
                };
            }

            const context: StageContext = { tx, month: plan.month, snapshot: plan.snapshot, applied: plan.applied, identity: plan.identity, itemIdByRef: new Map(), itemMap: [], keyRowsBefore: new Map() };
            // Stages write in order and share one connection: no concurrent statement (D03).
            for (const stage of stages) await stage.run(context);

            const totals: ControlTotal[] = [];
            for (const stage of stages) totals.push(...(await stage.totals(context)));
            const mismatches = findMismatches(totals);
            if (mismatches.length > 0) throw new ControlTotalMismatch(mismatches);

            const { planned } = plan;
            await logActivityForTransaction(
                tx, SCRIPT_ACTOR, "CREATE",
                `Migrasi item dari FG/RM: ${planned.items} item (${planned.items_fg} FG, ${planned.items_rm} RM), ${planned.supplier_rows} supplier, ${planned.recipes} resep`,
            );

            return {
                exitCode: 0 as const,
                lines: ["APPLY: selesai.", ...formatCounts(planned), ...formatTotals(totals)],
                report: { ...base, cutover_month: plan.month, counts: planned, control_totals: totals, item_map: context.itemMap },
            };
        }, { maxWait: 10_000, timeout: 900_000 });
    } catch (error) {
        if (error instanceof MigrationRefusal) return { exitCode: 1, lines: [...error.lines], report: base };
        if (error instanceof ControlTotalMismatch) {
            return {
                exitCode: 1, lines: ["ROLLBACK: total kontrol sumber dan target tidak sama, tidak ada yang ditulis.", ...formatTotals(error.mismatches)],
                report: { ...base, control_totals: [...error.mismatches] },
            };
        }
        throw error;
    }
}
