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
import { guardHistoryPeriods } from "../../history/history.transaction.shared.js";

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

type LockedRmRow = { id: string; is_others: boolean };

/**
 * Lock the selected regular RMs in deterministic id order. Missing/deleted RMs
 * and Others RMs fail the whole request — no partial write reaches the DB.
 */
const lockRegularRms = async (
    tx: Prisma.TransactionClient,
    slugs: string[],
): Promise<string[]> => {
    const unique = [...new Set(slugs)];
    const rows = await tx.$queryRaw<LockedRmRow[]>(Prisma.sql`
        SELECT id, is_others FROM raw_materials
        WHERE slug IN (${Prisma.join(unique)}) AND deleted_at IS NULL
        ORDER BY id
        FOR UPDATE
    `);
    if (rows.length !== unique.length) {
        throw new NotFoundError("Satu atau lebih RM tidak ditemukan / sudah dihapus");
    }
    if (rows.some((row) => row.is_others)) {
        throw new BadRequestError("Aksi perencanaan hanya berlaku untuk RM reguler");
    }
    return rows.map((row) => row.id);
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
        const rmIds = await lockRegularRms(tx, body.rm_slugs);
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
                await guardHistoryPeriods(tx, [{ scope: "RM", year, month }]);
                const rmIds = await lockRegularRms(tx, [body.rm_slug]);
                const rmId = rmIds[0]!;
                await lockForecastStatus(tx, rmId, month, year);
                await tx.rMNeedOverride.upsert({
                    where: { rm_id_month_year: { rm_id: rmId, month, year } },
                    create: { rm_id: rmId, month, year, quantity, created_by: actorEmail },
                    update: { quantity, updated_by: actorEmail },
                });
                return { message: "Need override berhasil disimpan." };
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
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
                await guardHistoryPeriods(tx, [{ scope: "RM", year, month }]);
                const rmIds = await lockRegularRms(tx, [body.rm_slug]);
                const rmId = rmIds[0]!;
                await lockForecastStatus(tx, rmId, month, year);
                await tx.rMNeedOverride.deleteMany({ where: { rm_id: rmId, month, year } });
                return { message: "Need override berhasil direset." };
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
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
        await guardHistoryPeriods(tx, [{ scope: "RM", year, month }]);
        const rmIds = await lockRegularRms(tx, body.rm_slugs);
        // Lock the existing Work Orders for the exact period before updating.
        // RM without a Work Order is simply untouched (no implicit WO created).
        await tx.$queryRaw<Array<{ id: number }>>(Prisma.sql`
            SELECT id FROM rm_work_orders
            WHERE rm_id IN (${Prisma.join(rmIds)}) AND month = ${month} AND year = ${year}
            ORDER BY id
            FOR UPDATE
        `);
        const updated = await tx.rMWorkOrder.updateMany({
            where: { rm_id: { in: rmIds }, month, year },
            data: { hidden_at: body.hidden ? new Date() : null, updated_by: actorEmail },
        });
        return { count: updated.count };
    });
};
