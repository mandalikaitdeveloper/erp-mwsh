import { Prisma } from "@prisma/client";
import {
    RECOMMENDATION_APPROVAL_ERROR_CODE,
    type RecommendationApprovalStageDTO,
    type RecommendationUnitCauseDTO,
    type ResponseRecommendationActionResultDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { SIGN_OFF_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../../../../lib/errors.js";
import { unitKeyOf, type RecommendationUnitState } from "../internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContents, type SignOffUnit, type UnitContent } from "../internal/sign-off/sign-off-content.shared.js";
import { chunked, labelOf, loadProjectionNames, unitRefOf } from "./recommendation.read.shared.js";

/**
 * The parts that reject and confirm empty share (recommendation-approval api.md → Request errors and unit causes, Single-unit
 * rule; flow.md → Replay and idempotency). Both take a list of units and answer one result per unit. A refused unit is a
 * `Refusal`: it carries the cause of a multi-unit result and the error of a single-unit request. Every statement runs over
 * chunks of 1000 ids, so the query count depends on the row count only (D09).
 */

/** One request of several units holds at most this many WOs (api.md → Limits, S22, R18). A request of one unit has no bound. */
export const WORK_ORDER_BATCH_LIMIT = 2000;

export type Refusal = { cause: RecommendationUnitCauseDTO; error: AppError; currentStage?: RecommendationApprovalStageDTO };

export const legacyRefusal = (): Refusal => ({
    cause: "LEGACY",
    error: new ConflictError("Unit ini masih memakai alur lama", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LEGACY_UNIT),
});

export const wrongStageRefusal = (stage: RecommendationApprovalStageDTO): Refusal => ({
    cause: "WRONG_STAGE",
    currentStage: stage,
    error: new ConflictError(
        "Unit ini tidak bisa diproses pada tahap sekarang", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_WRONG_STAGE, { current_stage: stage },
    ),
});

export const staleRefusal = (): Refusal => ({
    cause: "SIGN_OFF_STALE",
    error: new ConflictError("Rekomendasi berubah. Muat ulang, lalu coba lagi.", SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE),
});

export const notEmptyRefusal = (): Refusal => ({
    cause: "NOT_EMPTY",
    error: new ValidationError("Unit ini masih punya Work Order di atas 0", undefined, 422, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_NOT_EMPTY),
});

/** The flow and the stage check that both actions run first, in this order (flow.md → check 5): a legacy unit, then the stage. */
export const flowAndStageRefusal = (state: RecommendationUnitState, allowed: readonly RecommendationApprovalStageDTO[]): Refusal | null => {
    if (state.flow === "LEGACY") return legacyRefusal();
    return allowed.includes(state.approvalStage) ? null : wrongStageRefusal(state.approvalStage);
};

/**
 * The bound of a request of several units (check 4, S22): the sum of the WO rows of all its units, also the rows of quantity 0.
 * It runs under the unit locks, on the content read there, so a WO writer between the first read and the locks cannot move the
 * request over the bound unseen (AC54b). Returns the content of each unit, so the caller can lock the WO rows without a second read.
 */
export const loadContentUnderBound = async (tx: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, UnitContent>> => {
    const contents = await loadUnitContents(tx, units);
    if (units.length > 1) {
        let total = 0;
        for (const content of contents.values()) total += content.workOrderIds.length;
        if (total > WORK_ORDER_BATCH_LIMIT) {
            throw new ValidationError(
                "Satu permintaan maksimal 2000 Work Order. Pecah menjadi beberapa permintaan.", undefined, 422,
                RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_BATCH_TOO_LARGE,
            );
        }
    }
    return contents;
};

/** Lock 7 of the order (flow.md → Lock order): the WO rows `FOR UPDATE`, ascending id, one statement per 1000 ids. */
export const lockWorkOrderRows = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<void> => {
    const ids = [...new Set(workOrderIds)].sort((left, right) => left - right);
    for (const part of chunked(ids)) {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "rm_work_orders" WHERE id = ANY(${part}::int[]) ORDER BY id FOR UPDATE`);
    }
};

/**
 * The Projection rows of the Prodev units, `FOR SHARE` in ascending id, one statement per 1000 ids (C3-R1-F2, F3; flow.md →
 * Lock order: after the unit locks (2), before the item rows (5)). A sign-off row of a Prodev unit points at its Projection, so a
 * writer that holds the Projection row `FOR UPDATE` (the Projection edit, which locks the items next) must not wait for a writer
 * that holds item rows and waits on the foreign key of the new row. A Projection that does not exist, or that a delete removed
 * before this lock, answers 404 NOT_FOUND here and never reaches the insert as a 500 (api.md → Request errors).
 */
export const lockProjectionRows = async (tx: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<void> => {
    const ids = [...new Set(units.flatMap((unit) => (unit.scope === "PRODEV" ? [unit.projectionId] : [])))].sort();
    let locked = 0;
    for (const part of chunked(ids)) {
        locked += (await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT id FROM "prodev_projections" WHERE id = ANY(${part}::text[]) ORDER BY id FOR SHARE`)).length;
    }
    if (locked !== ids.length) throw new NotFoundError("Projection tidak ditemukan");
};

/**
 * The label of each unit, keyed by `unitKeyOf`. It reads the Projection names in one pass, so a Projection that does not exist
 * answers 404 here (S01: the request names a unit that the server cannot find).
 */
export const loadUnitLabels = async (tx: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, string>> => {
    const projectionIds = [...new Set(units.flatMap((unit) => (unit.scope === "PRODEV" ? [unit.projectionId] : [])))];
    const names = await loadProjectionNames(tx, projectionIds);
    if (names.size !== projectionIds.length) throw new NotFoundError("Projection tidak ditemukan");
    return new Map(units.map((unit) => [unitKeyOf(unit), labelOf(unit, names)]));
};

/** One row of `results[]`: the done result, or SKIPPED with the cause (and the stage of a WRONG_STAGE). */
export const actionResultOf = (
    unit: SignOffUnit,
    label: string,
    done: "REJECTED" | "CONFIRMED_EMPTY",
    refusal: Refusal | null,
): ResponseRecommendationActionResultDTO =>
    refusal
        ? { unit: unitRefOf(unit), label, result: "SKIPPED", cause: refusal.cause, ...(refusal.currentStage ? { current_stage: refusal.currentStage } : {}) }
        : { unit: unitRefOf(unit), label, result: done, cause: null };

/**
 * A request of one unit answers the error status of its refusal (api.md → Single-unit rule); a request of several units
 * answers 200 and keeps the cause in the row. Call it with the refusals in the order of the request.
 */
export const throwIfSingleRefused = (refusals: ReadonlyArray<Refusal | null>): void => {
    const only = refusals.length === 1 ? refusals[0] : null;
    if (only) throw only.error;
};
