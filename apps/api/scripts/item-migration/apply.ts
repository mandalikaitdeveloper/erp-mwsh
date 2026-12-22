import { Prisma, type PrismaClient } from "@prisma/client";
import { logActivityForTransaction } from "../../src/lib/activity-logger.js";
import { formatSkippedTrashStock } from "./carried-stock.js";
import { ControlTotalMismatch, findMismatches, formatTotals, type ControlTotal } from "./control-totals.js";
import { ITEM_KEY_TABLES } from "./item-key-tables.js";
import { parseMappingFile } from "./mapping-file.js";
import { formatAppliedOverlay, prepareOverlay } from "./pair-overlay.js";
import { readPlan } from "./plan.js";
import { formatDeletedAttachments } from "./snapshot-history.js";
import { checkPreconditions } from "./preconditions.js";
import { formatBlockers, formatCounts, formatMappingRefusals, formatPreconditionRefusals, type RunReport } from "./report.js";
import { anchorConversionStage } from "./stage-anchor-conversion.js";
import { issuanceStage } from "./stage-issuance.js";
import { itemKeysStage } from "./stage-item-keys.js";
import { historyStage } from "./stage-history.js";
import { itemsStage } from "./stage-items.js";
import { stockStage } from "./stage-stock.js";
import { suppliersRecipesStage } from "./stage-suppliers-recipes.js";
import { MigrationRefusal, SCRIPT_ACTOR, type Stage, type StageContext } from "./stage.js";

/**
 * The stages of the write transaction, in order (flow.md §2). Stages 4 and 5 read the map that stage 3 leaves in `itemMap`.
 */
export const STAGES: readonly Stage[] = [itemsStage, suppliersRecipesStage, anchorConversionStage, itemKeysStage, issuanceStage, stockStage, historyStage];

/** Key of the transaction-scoped advisory lock: two runs of the script never write at the same time (D14). */
const LOCK_KEY = "item-migration";

/**
 * Every legacy table that the plan, the stages, and the preconditions read, plus the 24 key tables of ADR 0029 that
 * stage 3 updates. One `LOCK TABLE … IN SHARE ROW EXCLUSIVE MODE` holds them all: an app writer waits or fails, so every
 * read of the run sees the same rows (review finding 1). The list is a constant; no value comes from input.
 */
export const LEGACY_SOURCE_TABLES = [
    "finish_goods", "raw_materials", "finish_good_categories", "raw_mat_categories", "supplier_materials",
    "fg_recipes", "fg_recipe_items", "fg_issuances", "rm_issuances", "issuance_channels",
    "fg_stocks", "rm_stocks", "warehouses", "outlets",
    "stock_transfers", "stock_opnames", "rm_anchor_groups", "rm_anchor_group_items",
    // S12f: the history stages read these and convert the LEGACY documents in place.
    "stock_movements", "stock_condition_documents", "stock_document_attachments", "stock_opname_items", "stock_transfer_items", "purchase_receipt_items",
    ...ITEM_KEY_TABLES,
] as const;

/**
 * The tables besides the legacy source that the plan reads (`suppliers`: the supplier codes) or that the preconditions
 * and the stages write (CODE review r1, s2-F2 and s3-F1). The ledger tables stay with the ledger locks. A fixed list,
 * in this order, in the same LOCK TABLE statement.
 */
export const ITEM_TARGET_TABLES = [
    "suppliers", "item_categories", "items", "item_suppliers", "production_recipes", "production_recipe_lines", "item_issuances",
    "units", "unit_conversions", "unit_conversion_levels",
    "item_stock_history_movements", "item_stock_history_snapshots", "item_stock_condition_documents", "item_stock_document_attachments",
] as const;

const LOCKED_TABLES = [...LEGACY_SOURCE_TABLES, ...ITEM_TARGET_TABLES] as const;

/** `lock_timeout` of the run: the wait for the advisory lock and for the table locks (review findings 1 and 3). */
const DEFAULT_LOCK_TIMEOUT = "10s";

type TransactionRunner = Pick<PrismaClient, "$transaction">;

/** SQLSTATE 55P03 (lock_not_available) anywhere in the error chain of Prisma and the pg adapter. */
function isLockTimeout(error: unknown): boolean {
    const seen = new Set<unknown>();
    let current: unknown = error;
    while (current && typeof current === "object" && !seen.has(current)) {
        seen.add(current);
        const { code, message, cause, meta } = current as { code?: unknown; message?: unknown; cause?: unknown; meta?: unknown };
        if (code === "55P03" || (typeof message === "string" && /55P03|lock timeout/i.test(message))) return true;
        if (meta && typeof meta === "object" && JSON.stringify(meta).includes("55P03")) return true;
        current = cause;
    }
    return false;
}

export type ApplyResult = { exitCode: 0 | 1; lines: string[]; report: RunReport };

/**
 * `--apply` (flow.md §2 steps 4–6): one transaction. Its first statement takes the advisory lock; the preconditions,
 * the plan, and the blockers run again inside it; then each stage writes; the control totals are compared before the
 * commit. A refusal or blocker writes nothing and returns exit code 1. A total mismatch or a database error throws
 * inside the transaction, so nothing is written (BR13); a mismatch returns exit code 1.
 */
export async function runApply(db: TransactionRunner, options: { mapping: Buffer | null; stages?: readonly Stage[]; lockTimeout?: string }): Promise<ApplyResult> {
    const parsed = options.mapping ? parseMappingFile(options.mapping) : { rows: [], refusals: [] };
    const stages = options.stages ?? STAGES;
    const base = { mode: "APPLY" as const, cutover_month: null, counts: null, refusals: [], mapping_refusals: [], blockers: [] };

    try {
        return await db.$transaction(async (tx) => {
            // Sized from the rehearsal (T10): a stage that waits on a lock or runs too long fails and rolls back.
            // `lock_timeout` comes first, so the wait for the advisory lock has a limit too (review finding 3).
            await tx.$executeRaw`SELECT set_config('lock_timeout', ${options.lockTimeout ?? DEFAULT_LOCK_TIMEOUT}, true)`;
            await tx.$executeRaw`SELECT set_config('statement_timeout', '600s', true)`;
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY}))`;
            // Review finding 1 and CODE review r1: one statement holds every source and target table; names are constants.
            await tx.$executeRaw(Prisma.sql`LOCK TABLE ${Prisma.raw(LOCKED_TABLES.map((table) => `"${table}"`).join(", "))} IN SHARE ROW EXCLUSIVE MODE`);

            // PAIR, UNIT, and OTHERS rows act on every read below, the preconditions included (Q42).
            const prepared = await prepareOverlay(tx, parsed.rows);
            const preconditionRefusals = await checkPreconditions(tx);
            if (preconditionRefusals.length > 0) {
                return { exitCode: 1 as const, lines: formatPreconditionRefusals(preconditionRefusals), report: { ...base, refusals: preconditionRefusals } };
            }

            const plan = await readPlan(tx, parsed, prepared);
            if (plan.refusals.length > 0 || plan.blockers.length > 0) {
                const lines = [...formatMappingRefusals(plan.refusals), ...(plan.blockers.length > 0 ? formatBlockers(plan.blockers) : [])];
                return {
                    exitCode: 1 as const, lines: [...lines, ...formatCounts(plan.planned)],
                    report: { ...base, cutover_month: plan.month, counts: plan.planned, mapping_refusals: plan.refusals, blockers: plan.blockers },
                };
            }

            const context: StageContext = { tx, month: plan.month, snapshot: plan.snapshot, applied: plan.applied, overlay: plan.overlay, identity: plan.identity, itemIdByRef: new Map(), itemMap: [], keyRowsBefore: new Map() };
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
                lines: ["APPLY: selesai.", ...formatAppliedOverlay(plan.overlay), ...formatCounts(planned), ...formatSkippedTrashStock(plan.stock_skipped_trash), ...formatDeletedAttachments(plan.history_deleted_attachments), ...formatTotals(totals)],
                report: {
                    ...base, cutover_month: plan.month, counts: planned, stock_skipped_trash: plan.stock_skipped_trash, history_deleted_attachments: plan.history_deleted_attachments,
                    control_totals: totals, item_map: context.itemMap,
                },
            };
        }, { maxWait: 10_000, timeout: 900_000 });
    } catch (error) {
        if (error instanceof MigrationRefusal) return { exitCode: 1, lines: [...error.lines], report: base };
        if (isLockTimeout(error)) {
            const lines = ["DITOLAK: tidak bisa mengunci tabel sumber atau lock migrasi dalam batas waktu (ada proses lain), tidak ada yang ditulis."];
            return { exitCode: 1, lines, report: { ...base, refusals: [{ kind: "LOCK_TIMEOUT", message: lines[0]! }] } };
        }
        if (error instanceof ControlTotalMismatch) {
            return {
                exitCode: 1, lines: ["ROLLBACK: total kontrol sumber dan target tidak sama, tidak ada yang ditulis.", ...formatTotals(error.mismatches)],
                report: { ...base, control_totals: [...error.mismatches] },
            };
        }
        throw error;
    }
}
