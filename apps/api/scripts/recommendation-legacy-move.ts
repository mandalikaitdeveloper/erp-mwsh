/**
 * The release step of the Purchase Estimate job (docs/modules/forecast/purchase-estimate/flow.md → Release step, Move algorithm;
 * README BR11-BR13, BR16, BR17). Run once per environment, after `recommendation:legacy-backfill`:
 * `bun run --cwd apps/api recommendation:legacy-move --actor <email> [--apply]`.
 *
 * Every unfinished legacy unit becomes a unit of the new flow at stage DRAFT: its active sign-offs end with `LEGACY_MOVED`, each
 * APPROVED WO returns to DRAFT with a `RESET` change row, one `LEGACY_MOVED` event is stored, and `moved_at` is set. The script
 * never deletes a row and never changes an allocation, a PO, or a PO line. A finished legacy unit stays as read-only history (R7).
 * Without `--apply` the run does the same reads and writes under the same locks, prints the report, and rolls back (`DRY_RUN`).
 *
 * One transaction. The row lock of the release setting comes first (lock 0), so a second run waits and then finds nothing (AB5).
 * Every write carries its own guard (`ended_at IS NULL`, `moved_at IS NULL`, the unique index of the event); a guard that matches
 * fewer rows than expected stops the run and rolls back every write. Every batch statement runs on chunks of at most 1000 ids (D09).
 */
import { parseArgs } from "node:util";
import { Prisma, type PrismaClient } from "@prisma/client";
import prisma, { closeDatabase } from "../src/config/prisma.js";
import { lockWorkOrderRows } from "../src/modules/application/forecast/recommendation/recommendation.bulk.shared.js";
import { chunked } from "../src/modules/application/forecast/recommendation/recommendation.read.shared.js";
import {
    findLinkedLines, lockLinkedPurchaseOrders, resetApprovedWorkOrdersOfUnits, type UnitWorkOrders,
} from "../src/modules/application/forecast/recommendation/recommendation.revise.shared.js";
import { resolveUnitFlows } from "../src/modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import {
    computeRecommendationStates, lockUnits, unitKeyOf, type RecommendationUnitState,
} from "../src/modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../src/modules/application/forecast/internal/sign-off/sign-off-content.shared.js";

export type LegacyMoveOutcome = "MOVED" | "NOTHING_TO_MOVE" | "DRY_RUN" | "NOT_RELEASED";

export type LegacyMoveReport = {
    outcome: LegacyMoveOutcome;
    /** The units this run moved (or would move on a dry run), per scope. */
    moved_units: { RM_GROUP: number; PRODEV: number; DISCONTINUE: number };
    /** The finished legacy units that stay as read-only history (BR12, R7). */
    finished_kept: number;
    signoffs_ended: number;
    work_orders_reset: number;
    /** Moved units with a WO in a finalized RM period (E3): Admin Forecast unfinalizes each period before PPIC submits. */
    finalized_period_units: number;
    /** Moved Prodev units whose Projection is not OPEN (E6): the Sheet does not show them. */
    prodev_not_open_units: number;
    moved_at: Date | null;
};

export type LegacyMoveOptions = { actor: string; apply: boolean };

/**
 * Test seam. `onStep(n)` runs at the start of step n of flow.md → Move algorithm (inside the transaction, so a test can act between
 * two steps). `afterLock` runs after the row lock of step 1 is held.
 */
export type LegacyMoveHooks = {
    onStep?: (step: number) => void | Promise<void>;
    afterLock?: () => Promise<void>;
};

/** The database client the run needs: tests wrap it. */
export type LegacyMoveDb = Pick<PrismaClient, "$transaction" | "account">;

/** The actor email has no account: the run stops before any lock. */
export class LegacyMoveActorError extends Error {
    constructor(email: string) {
        super(`recommendation:legacy-move: the --actor email "${email}" does not belong to an account. Nothing was stored.`);
        this.name = "LegacyMoveActorError";
    }
}

/** A guard or a check of the move failed: the transaction rolls back and nothing is stored. */
export class LegacyMoveStopError extends Error {
    constructor(reason: string) {
        super(`recommendation:legacy-move: stopped, nothing was stored. ${reason}`);
        this.name = "LegacyMoveStopError";
    }
}

const TX_OPTIONS = { maxWait: 10_000, timeout: 120_000 };

/** Thrown inside the transaction by a dry run: it carries the report and rolls every write back. */
class DryRunRollback extends Error {
    constructor(readonly report: LegacyMoveReport) {
        super("dry run");
    }
}

const emptyReport = (outcome: LegacyMoveOutcome): LegacyMoveReport => ({
    outcome,
    moved_units: { RM_GROUP: 0, PRODEV: 0, DISCONTINUE: 0 },
    finished_kept: 0,
    signoffs_ended: 0,
    work_orders_reset: 0,
    finalized_period_units: 0,
    prodev_not_open_units: 0,
    moved_at: null,
});

type LegacyRow = { id: string; scope: SignOffUnit["scope"]; planning_group: string | null; prodev_projection_id: string | null; month: number; year: number };

const unitOfLegacyRow = (row: LegacyRow): SignOffUnit => {
    if (row.scope === "RM_GROUP" && row.planning_group) return { scope: "RM_GROUP", group: row.planning_group as Extract<SignOffUnit, { scope: "RM_GROUP" }>["group"], month: row.month, year: row.year };
    if (row.scope === "PRODEV" && row.prodev_projection_id) return { scope: "PRODEV", projectionId: row.prodev_projection_id, month: row.month, year: row.year };
    if (row.scope === "DISCONTINUE") return { scope: "DISCONTINUE", month: row.month, year: row.year };
    throw new LegacyMoveStopError(`The legacy unit row ${row.id} has no group or Projection for its scope.`);
};

const unitShapeOf = (unit: SignOffUnit) => ({
    scope: unit.scope,
    month: unit.month,
    year: unit.year,
    planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
    prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
});

/** The units of the kept set whose WOs include one in a finalized RM period (E3): one read per chunk of WO ids. */
const countFinalizedPeriodUnits = async (tx: Prisma.TransactionClient, units: readonly UnitWorkOrders[]): Promise<number> => {
    const unitOfWorkOrder = new Map<number, string>();
    for (const { unit, workOrderIds } of units) for (const id of workOrderIds) unitOfWorkOrder.set(id, unitKeyOf(unit));
    const finalized = new Set<string>();
    for (const part of chunked([...unitOfWorkOrder.keys()])) {
        const rows = await tx.$queryRaw<Array<{ id: number }>>(Prisma.sql`
            SELECT wo.id FROM "rm_work_orders" wo
            JOIN "rm_forecasts" f ON f.item_id = wo.item_id AND f.month = wo.month AND f.year = wo.year
            WHERE wo.id = ANY(${part}::int[]) AND f.status = 'FINALIZED'`);
        for (const row of rows) finalized.add(unitOfWorkOrder.get(row.id) as string);
    }
    return finalized.size;
};

/** The moved Prodev units whose Projection is not OPEN (E6): one read per chunk of Projection ids. */
const countProdevNotOpen = async (tx: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<number> => {
    const projectionIds = [...new Set(units.flatMap((unit) => (unit.scope === "PRODEV" ? [unit.projectionId] : [])))];
    let notOpen = 0;
    for (const part of chunked(projectionIds)) {
        notOpen += await tx.prodevProjection.count({ where: { id: { in: part }, status: { not: "OPEN" } } });
    }
    return notOpen;
};

const assertMovedToDraft = (units: readonly SignOffUnit[], states: ReadonlyMap<string, RecommendationUnitState>): void => {
    for (const unit of units) {
        const state = states.get(unitKeyOf(unit));
        if (!state || state.flow !== "RECOMMENDATION" || state.approvalStage !== "DRAFT" || state.maker !== null || state.approver !== null) {
            throw new LegacyMoveStopError(`The unit ${unitKeyOf(unit)} is not a DRAFT unit of the new flow after the move.`);
        }
    }
};

export async function runLegacyMove(db: LegacyMoveDb, options: LegacyMoveOptions, hooks: LegacyMoveHooks = {}): Promise<LegacyMoveReport> {
    // The actor is checked before any lock (README BR17): the account email becomes `ended_by` and the event actor.
    const account = await db.account.findFirst({ where: { email: { equals: options.actor.trim(), mode: "insensitive" } }, select: { email: true } });
    if (!account) throw new LegacyMoveActorError(options.actor);
    const actorEmail = account.email;
    const step = async (n: number): Promise<void> => { await hooks.onStep?.(n); };

    try {
        return await db.$transaction(async (tx): Promise<LegacyMoveReport> => {
            // 1. The row lock of the release setting serializes this run with another move run and the backfill (AB5).
            await step(1);
            const [setting] = await tx.$queryRaw<Array<{ approval_released_at: Date | null }>>`
                SELECT "approval_released_at" FROM "recommendation_release_settings" WHERE "id" = 1 FOR UPDATE`;
            if (!setting) throw new LegacyMoveStopError("recommendation_release_settings has no row: run migrate deploy first.");
            await hooks.afterLock?.();
            if (!setting.approval_released_at) return emptyReport("NOT_RELEASED");

            // 2. The legacy units with moved_at null, without a lock.
            await step(2);
            const legacyRows = await tx.recommendationLegacyUnit.findMany({
                where: { moved_at: null },
                select: { id: true, scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
                orderBy: { id: "asc" },
            });
            const candidates = legacyRows.map(unitOfLegacyRow);
            const legacyIdOf = new Map(legacyRows.map((row, index) => [unitKeyOf(candidates[index] as SignOffUnit), row.id]));

            // 3. The unit locks EXCLUSIVE, one statement, ascending key order.
            await step(3);
            await lockUnits(tx, candidates, "EXCLUSIVE");

            // 4. The flows again under the locks. A finished unit stays (R7). Nothing left: NOTHING_TO_MOVE.
            await step(4);
            const flows = candidates.length === 0 ? new Map() : await resolveUnitFlows(tx, candidates);
            const kept = candidates.filter((unit) => {
                const flow = flows.get(unitKeyOf(unit));
                return flow?.flow === "LEGACY" && !flow.finished;
            });
            const finishedKept = candidates.filter((unit) => flows.get(unitKeyOf(unit))?.finished === true).length;
            if (kept.length === 0) return { ...emptyReport("NOTHING_TO_MOVE"), finished_kept: finishedKept };

            // 5. The state of the kept units: the active MAKER and APPROVER rows and the WO ids of the legacy content (E5).
            await step(5);
            const states = await computeRecommendationStates(tx, kept);
            const unitWorkOrders: UnitWorkOrders[] = kept.map((unit) => ({ unit, workOrderIds: (states.get(unitKeyOf(unit)) as RecommendationUnitState).workOrderIds }));
            const allWorkOrderIds = unitWorkOrders.flatMap((entry) => entry.workOrderIds);
            const signOffIds = kept.flatMap((unit) => {
                const state = states.get(unitKeyOf(unit)) as RecommendationUnitState;
                return [state.maker?.id, state.approver?.id].filter((id): id is string => id !== undefined);
            });

            // 6. The PO side as the revise: supplier rows and PO rows FOR SHARE, then the WO rows FOR UPDATE.
            await step(6);
            await lockLinkedPurchaseOrders(tx, await findLinkedLines(tx, allWorkOrderIds));
            await lockWorkOrderRows(tx, allWorkOrderIds);

            // 7. End the active sign-offs. The updated count must equal the id count.
            await step(7);
            const movedAt = new Date();
            let ended = 0;
            for (const part of chunked(signOffIds)) {
                ended += (await tx.recommendationSignOff.updateMany({
                    where: { id: { in: part }, ended_at: null },
                    data: { ended_at: movedAt, ended_by: actorEmail, end_reason: "LEGACY_MOVED" },
                })).count;
            }
            if (ended !== signOffIds.length) throw new LegacyMoveStopError(`${ended} of ${signOffIds.length} active sign-off rows ended: a row changed during the run.`);

            // 8. Reset the APPROVED WOs; one RESET change row each. Allocations are not touched (R6).
            await step(8);
            const reset = await resetApprovedWorkOrdersOfUnits(tx, unitWorkOrders, actorEmail);

            // 9. One LEGACY_MOVED event per unit. The partial unique index refuses a second event of a unit (R3).
            await step(9);
            try {
                for (const part of chunked(kept)) {
                    await tx.recommendationUnitEvent.createMany({
                        data: part.map((unit) => ({ ...unitShapeOf(unit), event_type: "LEGACY_MOVED" as const, actor_email: actorEmail, occurred_at: movedAt })),
                    });
                }
            } catch (error) {
                if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
                    throw new LegacyMoveStopError("A unit already has a LEGACY_MOVED event (a second event is refused).");
                }
                throw error;
            }

            // 10. moved_at, once (R2). The updated count must equal the unit count.
            await step(10);
            const legacyIds = kept.map((unit) => legacyIdOf.get(unitKeyOf(unit)) as string);
            let stamped = 0;
            for (const part of chunked(legacyIds)) {
                stamped += (await tx.recommendationLegacyUnit.updateMany({ where: { id: { in: part }, moved_at: null }, data: { moved_at: movedAt } })).count;
            }
            if (stamped !== kept.length) throw new LegacyMoveStopError(`${stamped} of ${kept.length} legacy unit rows took moved_at: a row changed during the run.`);

            // 11. Every moved unit must be flow RECOMMENDATION, stage DRAFT, with no active sign-off.
            await step(11);
            assertMovedToDraft(kept, await computeRecommendationStates(tx, kept));

            // 12. The report. Without --apply the transaction rolls back.
            await step(12);
            const report: LegacyMoveReport = {
                outcome: options.apply ? "MOVED" : "DRY_RUN",
                moved_units: {
                    RM_GROUP: kept.filter((unit) => unit.scope === "RM_GROUP").length,
                    PRODEV: kept.filter((unit) => unit.scope === "PRODEV").length,
                    DISCONTINUE: kept.filter((unit) => unit.scope === "DISCONTINUE").length,
                },
                finished_kept: finishedKept,
                signoffs_ended: ended,
                work_orders_reset: reset,
                finalized_period_units: await countFinalizedPeriodUnits(tx, unitWorkOrders),
                prodev_not_open_units: await countProdevNotOpen(tx, kept),
                moved_at: options.apply ? movedAt : null,
            };
            if (!options.apply) throw new DryRunRollback(report);
            return report;
        }, TX_OPTIONS);
    } catch (error) {
        if (error instanceof DryRunRollback) return error.report;
        throw error;
    }
}

export const reportOf = (report: LegacyMoveReport): string => {
    if (report.outcome === "NOT_RELEASED") {
        return "recommendation:legacy-move: NOT_RELEASED. approval_released_at is null: run recommendation:legacy-backfill first. Nothing stored.";
    }
    const moved = report.moved_units;
    return [
        `recommendation:legacy-move: ${report.outcome}${report.outcome === "DRY_RUN" ? " (nothing stored)" : ""}`,
        `  units moved: RM_GROUP ${moved.RM_GROUP}, PRODEV ${moved.PRODEV}, DISCONTINUE ${moved.DISCONTINUE}`,
        `  finished legacy units kept: ${report.finished_kept}`,
        `  sign-offs ended: ${report.signoffs_ended}`,
        `  work orders reset: ${report.work_orders_reset}`,
        `  moved units with a finalized RM period (E3): ${report.finalized_period_units}`,
        `  moved Prodev units with a Projection that is not OPEN (E6): ${report.prodev_not_open_units}`,
    ].join("\n");
};

if (import.meta.main) {
    try {
        const { values } = parseArgs({ args: Bun.argv.slice(2), options: { actor: { type: "string" }, apply: { type: "boolean", default: false } }, strict: true });
        if (!values.actor) {
            console.error("recommendation:legacy-move: --actor <email> is required (the release owner). Usage: recommendation:legacy-move --actor <email> [--apply]");
            process.exitCode = 1;
        } else {
            const report = await runLegacyMove(prisma, { actor: values.actor, apply: values.apply === true });
            console.log(reportOf(report));
            if (report.outcome === "NOT_RELEASED") process.exitCode = 1;
        }
    } catch (error) {
        console.error(error instanceof LegacyMoveActorError || error instanceof LegacyMoveStopError ? error.message : error);
        process.exitCode = 1;
    } finally {
        await closeDatabase();
    }
}
