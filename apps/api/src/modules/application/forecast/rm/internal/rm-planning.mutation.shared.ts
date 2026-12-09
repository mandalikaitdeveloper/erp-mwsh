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
import { lockWritableItems, type WritableItem } from "./rm-write-eligibility.shared.js";

export type PlanningHorizonRequest = Required<
    Pick<RequestRmPlanningDTO, "item_ids" | "total_need_horizon">
>;
export type PlanningOverrideRequest = Required<
    Pick<RequestRmPlanningDTO, "item_id" | "month" | "year" | "quantity">
>;
export type PlanningOverrideResetRequest = Required<
    Pick<RequestRmPlanningDTO, "item_id" | "month" | "year">
>;
export type PlanningVisibilityRequest = Required<
    Pick<RequestRmPlanningDTO, "item_ids" | "month" | "year" | "hidden">
>;

/**
 * Lock the selected items in deterministic id order (BR1, BR3, AB2). An unknown, trashed, or unplanned item fails the
 * whole request with 404 — no partial write reaches the DB. D14: the eligibility check runs in the write transaction.
 */
const lockPlanningItems = (tx: Prisma.TransactionClient, itemIds: readonly string[]): Promise<WritableItem[]> =>
    lockWritableItems(tx, itemIds);

/** Lock the item lifecycle row (if any) and reject finalized periods. Item rows only (BR3). */
const lockForecastStatus = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    month: number,
    year: number,
): Promise<void> => {
    const [forecast] = await tx.$queryRaw<Array<{ status: string }>>(Prisma.sql`
        SELECT status FROM rm_forecasts
        WHERE item_id = ${itemId} AND month = ${month} AND year = ${year}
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
        const items = await lockPlanningItems(tx, body.item_ids);
        // Insert missing params first, then normalize every selected item to the requested horizon in one
        // statement — no awaited upsert loop (BR25: one parameter row per item).
        await tx.rawMaterialForecastParam.createMany({
            data: items.map((item) => ({ item_id: item.id, item_type: item.type, total_need_horizon: horizon })),
            skipDuplicates: true,
        });
        await tx.rawMaterialForecastParam.updateMany({
            where: { item_id: { in: items.map((item) => item.id) } },
            data: { total_need_horizon: horizon },
        });
        return { count: items.length };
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
                const [item] = await lockPlanningItems(tx, [body.item_id]);
                await lockForecastStatus(tx, item!.id, month, year);
                await tx.rMNeedOverride.upsert({
                    where: { item_id_month_year: { item_id: item!.id, month, year } },
                    create: { item_id: item!.id, item_type: item!.type, month, year, quantity, created_by: actorEmail },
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
                const [item] = await lockPlanningItems(tx, [body.item_id]);
                await lockForecastStatus(tx, item!.id, month, year);
                await tx.rMNeedOverride.deleteMany({ where: { item_id: item!.id, month, year } });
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
        // Item row locks serialise concurrent hide/show of the same items.
        const items = await lockPlanningItems(tx, body.item_ids);
        // Visibility is independent of Work Orders: an item without one can be hidden too.
        if (body.hidden) {
            await tx.rMPlanningVisibility.createMany({
                data: items.map((item) => ({ item_id: item.id, item_type: item.type, month, year, hidden_by: actorEmail })),
                skipDuplicates: true,
            });
        } else {
            await tx.rMPlanningVisibility.deleteMany({ where: { item_id: { in: items.map((item) => item.id) }, month, year } });
        }
        return { count: items.length };
    });
};
