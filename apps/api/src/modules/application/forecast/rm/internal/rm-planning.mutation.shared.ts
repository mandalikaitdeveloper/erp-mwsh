import { Prisma } from "@prisma/client";
import {
    BadRequestError,
    ConflictError,
    NotFoundError,
} from "../../../../../lib/errors.js";
import {
    isPrismaSerializationError,
    isPrismaUniqueError,
} from "../../../../../lib/prisma-errors.js";
import type { RequestRmPlanningDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type {
    ResponseForecastRmCountDTO,
    ResponseForecastRmMutationDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ForecastRmPlanningMutationDb } from "./rm-forecast.db.shared.js";
import { lockRmItemsBySlug } from "./rm-item-lock.shared.js";

export type PlanningHorizonRequest = Required<
    Pick<RequestRmPlanningDTO, "rm_slugs" | "total_need_horizon">
>;
export type PlanningOverrideRequest = Required<
    Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year" | "quantity">
>;
export type PlanningOverrideResetRequest = Required<
    Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year">
>;
export type PlanningVisibilityRequest = Required<
    Pick<RequestRmPlanningDTO, "rm_slugs" | "month" | "year" | "hidden">
>;

/**
 * Lock the selected RM items (regular and Others) with lib/item-lock.ts: ids ascending, one statement
 * (N3, IM4). A missing item, an item in Trash, or an item without an active RM role fails the whole
 * request (404 ITEM_NOT_FOUND) — no partial write reaches the DB.
 */
const lockPlanningRms = async (
    tx: Prisma.TransactionClient,
    slugs: string[],
): Promise<string[]> => {
    const bySlug = await lockRmItemsBySlug(tx, slugs, "Satu atau lebih RM tidak ditemukan / sudah dihapus");
    return [...bySlug.values()].map((row) => row.id).sort();
};

/** Lock the RM lifecycle row (if any) and reject finalized periods. */
const lockForecastStatus = async (
    tx: Prisma.TransactionClient,
    rmId: string,
    month: number,
    year: number,
): Promise<void> => {
    const [forecast] = await tx.$queryRaw<Array<{ status: string }>>(Prisma.sql`
        SELECT status FROM rm_forecasts
        WHERE rm_id = ${rmId} AND month = ${month} AND year = ${year}
        FOR UPDATE
    `);
    if (forecast?.status === "FINALIZED") {
        throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);
    }
};

/**
 * BR10: a member override changes the anchor need, so a finalized anchor period blocks it too.
 * Locks the RM and, for a group member, its anchor, in id order.
 */
const lockOverridePeriod = async (
    tx: Prisma.TransactionClient,
    rmId: string,
    month: number,
    year: number,
): Promise<void> => {
    const anchors = await tx.$queryRaw<Array<{ rm_id: string }>>(Prisma.sql`
        SELECT anchor.rm_id FROM rm_anchor_group_items member
        JOIN rm_anchor_group_items anchor ON anchor.group_id = member.group_id AND anchor.role = 'ANCHOR'
        WHERE member.rm_id = ${rmId} AND member.role = 'MEMBER'
    `);
    const rmIds = [...new Set([rmId, ...anchors.map((row) => row.rm_id)])].sort();
    for (const id of rmIds) await lockForecastStatus(tx, id, month, year);
};

/**
 * READ COMMITTED on purpose (item master IM4, plan N3). A writer waits on the item lock (lib/item-lock.ts) and then
 * reads the role: under SERIALIZABLE the snapshot starts at the first statement, before the wait, so a role
 * removal committed meanwhile would stay invisible. The item row lock and the forecast row lock serialize the
 * writers; a concurrent first insert is a unique violation that maps to 409 below.
 */
const OVERRIDE_ISOLATION = Prisma.TransactionIsolationLevel.ReadCommitted;

const mapOverrideError = (err: unknown): never => {
    if (
        err instanceof ConflictError ||
        err instanceof NotFoundError ||
        err instanceof BadRequestError
    ) {
        throw err;
    }
    if (isPrismaUniqueError(err) || isPrismaSerializationError(err)) {
        throw new ConflictError("Periode perencanaan sedang diproses request lain, coba lagi");
    }
    throw err;
};

export const setPlanningHorizon = async (
    db: ForecastRmPlanningMutationDb,
    body: PlanningHorizonRequest,
    _actorEmail: string,
): Promise<ResponseForecastRmCountDTO> => {
    const horizon = Number(body.total_need_horizon);
    return db.$transaction(async (tx) => {
        const rmIds = await lockPlanningRms(tx, body.rm_slugs);
        // Insert missing params first, then normalize every selected RM to the
        // requested horizon in one statement — no awaited upsert loop.
        await tx.rawMaterialForecastParam.createMany({
            data: rmIds.map((rm_id) => ({ rm_id, total_need_horizon: horizon })),
            skipDuplicates: true,
        });
        await tx.rawMaterialForecastParam.updateMany({
            where: { rm_id: { in: rmIds } },
            data: { total_need_horizon: horizon },
        });
        return { count: rmIds.length };
    });
};

export const savePlanningOverride = async (
    db: ForecastRmPlanningMutationDb,
    body: PlanningOverrideRequest,
    actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    const month = Number(body.month);
    const year = Number(body.year);
    const quantity = new Prisma.Decimal(Number(body.quantity));
    try {
        return await db.$transaction(
            async (tx) => {
                const rmIds = await lockPlanningRms(tx, [body.rm_slug]);
                const rmId = rmIds[0]!;
                await lockOverridePeriod(tx, rmId, month, year);
                await tx.rMNeedOverride.upsert({
                    where: { rm_id_month_year: { rm_id: rmId, month, year } },
                    create: { rm_id: rmId, month, year, quantity, created_by: actorEmail },
                    update: { quantity, updated_by: actorEmail },
                });
                return { message: "Need override berhasil disimpan." };
            },
            { isolationLevel: OVERRIDE_ISOLATION },
        );
    } catch (err) {
        return mapOverrideError(err);
    }
};

export const resetPlanningOverride = async (
    db: ForecastRmPlanningMutationDb,
    body: PlanningOverrideResetRequest,
    _actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
    const month = Number(body.month);
    const year = Number(body.year);
    try {
        return await db.$transaction(
            async (tx) => {
                const rmIds = await lockPlanningRms(tx, [body.rm_slug]);
                const rmId = rmIds[0]!;
                await lockOverridePeriod(tx, rmId, month, year);
                await tx.rMNeedOverride.deleteMany({ where: { rm_id: rmId, month, year } });
                return { message: "Need override berhasil direset." };
            },
            { isolationLevel: OVERRIDE_ISOLATION },
        );
    } catch (err) {
        return mapOverrideError(err);
    }
};

export const setPlanningVisibility = async (
    db: ForecastRmPlanningMutationDb,
    body: PlanningVisibilityRequest,
    actorEmail: string,
): Promise<ResponseForecastRmCountDTO> => {
    const month = Number(body.month);
    const year = Number(body.year);
    return db.$transaction(async (tx) => {
        // RM row locks serialise concurrent hide/show of the same RMs.
        const rmIds = await lockPlanningRms(tx, body.rm_slugs);
        // Visibility is independent of Work Orders: an RM without one can be hidden too.
        if (body.hidden) {
            await tx.rMPlanningVisibility.createMany({
                data: rmIds.map((rm_id) => ({ rm_id, month, year, hidden_by: actorEmail })),
                skipDuplicates: true,
            });
        } else {
            await tx.rMPlanningVisibility.deleteMany({ where: { rm_id: { in: rmIds }, month, year } });
        }
        return { count: rmIds.length };
    });
};
