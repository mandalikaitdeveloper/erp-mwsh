/**
 * The cutover step of the Recommendation approval revision (docs/modules/forecast/recommendation-approval/data.md → Migration
 * notes 4, README BR20, A20, A27, R17). Run once per environment, after migrations A and B:
 * `bun run --cwd apps/api recommendation:legacy-backfill`.
 *
 * Migration B already stored the Prodev and Discontinue legacy units that SQL can name. This script adds the General units:
 * the planning group of a General WO comes from its item, so only code resolves it (`unitsOfWorkOrders`, the helper of the
 * runtime). A General unit is legacy when it has an active sign-off, or holds a WO that is APPROVED or has an allocation.
 * Then it stores `approval_released_at`. The new API answers 503 until that value exists.
 *
 * One transaction. It takes the row lock of the release setting first and ends with no change when `approval_released_at`
 * already exists (exit 0), so a second run never adds a unit. Every write also carries the guard `approval_released_at IS NULL`.
 * The membership rows and the release time commit together, so a reader never sees one without the other.
 *
 * Completeness check (A20, L2-R1-F1): after the insert and before the release update, the same transaction proves that every
 * WO that is APPROVED or holds an allocation, and every active sign-off, is inside the legacy set. A WO whose item is in
 * Trash (or has no planning group) has no unit, so it is a gap. A gap stops the run: the transaction rolls back, nothing is
 * stored, and the error names the WO ids and the sign-off units to settle. The operator fixes them and runs the script again.
 */
import { Prisma, type PrismaClient } from "@prisma/client";
import prisma, { closeDatabase } from "../src/config/prisma.js";
import {
    unitKeyOf, unitsOfWorkOrders, type WorkOrderRef,
} from "../src/modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { unitKeyOfShape, type SignOffUnit } from "../src/modules/application/forecast/internal/sign-off/sign-off-content.shared.js";

export type LegacyBackfillRun = {
    outcome: "RELEASED" | "ALREADY_RELEASED";
    /** The General units this run stored (a unit that B or an earlier run stored is not counted). */
    inserted_units: number;
    approval_released_at: Date;
};

/** Test seam: `afterInsert` runs after the membership insert and before the release update, inside the transaction. */
export type LegacyBackfillHooks = { afterInsert?: () => Promise<void> };

const TX_OPTIONS = { maxWait: 10_000, timeout: 120_000 };

/** The legacy set is not complete: the rows to settle before the release can be stored. */
export class LegacyBackfillGapError extends Error {
    constructor(readonly workOrderIds: number[], readonly signOffUnits: string[]) {
        const parts = [
            workOrderIds.length > 0 ? `Work Order id(s) outside the legacy set (an item in Trash or without a planning group): ${workOrderIds.join(", ")}` : null,
            signOffUnits.length > 0 ? `active sign-off unit(s) outside the legacy set: ${signOffUnits.join(", ")}` : null,
        ].filter((part) => part !== null);
        super(`recommendation:legacy-backfill: stopped, nothing was stored. ${parts.join("; ")}. Settle them (restore the item or fix its group), then run the script again.`);
        this.name = "LegacyBackfillGapError";
    }
}

type GeneralUnit = Extract<SignOffUnit, { scope: "RM_GROUP" }>;

/** The General units that the rules of data.md step 2.3 name: an active sign-off, an APPROVED WO, or any allocation. */
const findGeneralLegacyUnits = async (tx: Prisma.TransactionClient): Promise<GeneralUnit[]> => {
    const signedUnits = await tx.recommendationSignOff.findMany({
        where: { scope: "RM_GROUP", ended_at: null },
        select: { planning_group: true, month: true, year: true },
        distinct: ["planning_group", "month", "year"],
    });
    const workOrders: WorkOrderRef[] = await tx.rMWorkOrder.findMany({
        where: { source: "GENERAL", OR: [{ status: "APPROVED" }, { po_allocations: { some: {} } }] },
        select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
    });
    const units = await unitsOfWorkOrders(tx, workOrders);
    const byKey = new Map<string, GeneralUnit>();
    for (const row of signedUnits) {
        if (row.planning_group) byKey.set(unitKeyOf({ scope: "RM_GROUP", group: row.planning_group, month: row.month, year: row.year }), { scope: "RM_GROUP", group: row.planning_group, month: row.month, year: row.year });
    }
    // A WO whose item has no planning group has no unit: nobody can sign it, so it is no legacy unit.
    for (const unit of units) {
        if (unit?.scope === "RM_GROUP") byKey.set(unitKeyOf(unit), unit);
    }
    return [...byKey.values()];
};

/** One set-based insert. The guard keeps it from acting after a release; ON CONFLICT skips a unit that B or an earlier run stored. */
const insertGeneralUnits = async (tx: Prisma.TransactionClient, units: readonly GeneralUnit[]): Promise<number> =>
    tx.$executeRaw`
        INSERT INTO "recommendation_legacy_units" ("id", "scope", "planning_group", "month", "year")
        SELECT gen_random_uuid()::text, 'RM_GROUP'::"RecommendationSignOffScope", u.planning_group::"RmPlanningGroup", u.month, u.year
        FROM unnest(${units.map((unit) => unit.group)}::text[], ${units.map((unit) => unit.month)}::smallint[], ${units.map((unit) => unit.year)}::smallint[])
            AS u(planning_group, month, year)
        WHERE EXISTS (SELECT 1 FROM "recommendation_release_settings" WHERE "id" = 1 AND "approval_released_at" IS NULL)
        ON CONFLICT DO NOTHING`;

const unitOfSignOffRow = (row: { scope: SignOffUnit["scope"]; planning_group: string | null; prodev_projection_id: string | null; month: number; year: number }): SignOffUnit | null => {
    if (row.scope === "RM_GROUP") return row.planning_group ? { scope: "RM_GROUP", group: row.planning_group as GeneralUnit["group"], month: row.month, year: row.year } : null;
    if (row.scope === "PRODEV") return row.prodev_projection_id ? { scope: "PRODEV", projectionId: row.prodev_projection_id, month: row.month, year: row.year } : null;
    return { scope: "DISCONTINUE", month: row.month, year: row.year };
};

/**
 * The post-deploy checks of data.md → Migration notes 5, run inside the transaction (A20): the WOs that are APPROVED or hold an
 * allocation (any source), and the active sign-offs, that no legacy unit holds. The legacy unit identities are read once (the table holds
 * a few rows) and each WO and sign-off is matched against that set in memory (L2-R2-F1): no statement carries a branch or a parameter
 * per WO.
 */
const assertLegacySetComplete = async (tx: Prisma.TransactionClient): Promise<void> => {
    const workOrders: WorkOrderRef[] = await tx.rMWorkOrder.findMany({
        where: { OR: [{ status: "APPROVED" }, { po_allocations: { some: {} } }] },
        select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
        orderBy: { id: "asc" },
    });
    const signOffRows = await tx.recommendationSignOff.findMany({
        where: { ended_at: null },
        select: { scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
        distinct: ["scope", "planning_group", "prodev_projection_id", "month", "year"],
    });
    const workOrderUnits = await unitsOfWorkOrders(tx, workOrders);
    const signOffUnits = signOffRows.map(unitOfSignOffRow);
    const known = new Set((await tx.recommendationLegacyUnit.findMany({
        select: { scope: true, planning_group: true, prodev_projection_id: true, month: true, year: true },
    })).map(unitKeyOfShape));
    const workOrderGaps = workOrders.flatMap((ref, index) => {
        const unit = workOrderUnits[index];
        return ref.id !== undefined && (!unit || !known.has(unitKeyOf(unit))) ? [ref.id] : [];
    });
    const signOffGaps = signOffUnits.flatMap((unit) => (unit && known.has(unitKeyOf(unit)) ? [] : [unit ? unitKeyOf(unit) : "unit without a key"]));
    if (workOrderGaps.length > 0 || signOffGaps.length > 0) throw new LegacyBackfillGapError(workOrderGaps, [...new Set(signOffGaps)].sort());
};

export async function runLegacyBackfill(db: PrismaClient, hooks: LegacyBackfillHooks = {}): Promise<LegacyBackfillRun> {
    return db.$transaction(async (tx): Promise<LegacyBackfillRun> => {
        const [setting] = await tx.$queryRaw<Array<{ approval_released_at: Date | null }>>`
            SELECT "approval_released_at" FROM "recommendation_release_settings" WHERE "id" = 1 FOR UPDATE`;
        if (!setting) throw new Error("recommendation_release_settings has no row: run migrate deploy first");
        if (setting.approval_released_at) {
            return { outcome: "ALREADY_RELEASED", inserted_units: 0, approval_released_at: setting.approval_released_at };
        }

        const units = await findGeneralLegacyUnits(tx);
        const inserted = units.length > 0 ? await insertGeneralUnits(tx, units) : 0;
        await assertLegacySetComplete(tx);
        await hooks.afterInsert?.();

        const [released] = await tx.$queryRaw<Array<{ approval_released_at: Date }>>`
            UPDATE "recommendation_release_settings" SET "approval_released_at" = NOW() AT TIME ZONE 'UTC'
            WHERE "id" = 1 AND "approval_released_at" IS NULL
            RETURNING "approval_released_at"`;
        if (!released) throw new Error("the release time was stored by another run while this run held the row lock");
        return { outcome: "RELEASED", inserted_units: inserted, approval_released_at: released.approval_released_at };
    }, TX_OPTIONS);
}

export const reportOf = (run: LegacyBackfillRun): string =>
    run.outcome === "RELEASED"
        ? `recommendation:legacy-backfill: released at ${run.approval_released_at.toISOString()}; ${run.inserted_units} General legacy unit(s) added`
        : `recommendation:legacy-backfill: already released at ${run.approval_released_at.toISOString()}; nothing changed`;

if (import.meta.main) {
    try {
        console.log(reportOf(await runLegacyBackfill(prisma)));
    } catch (error) {
        // A gap is an expected stop: print the rows to settle, exit non-zero, and leave no stack trace.
        console.error(error instanceof LegacyBackfillGapError ? error.message : error);
        process.exitCode = 1;
    } finally {
        await closeDatabase();
    }
}
