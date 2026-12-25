import type { Prisma } from "@prisma/client";
import { RECOMMENDATION_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ConflictError, ServiceUnavailableError, ValidationError } from "../../../../../lib/errors.js";
import {
    assertUnitStage, findLegacyWorkOrderIds, lockUnits, lockUnitsByMode, unitKeyOf, unitsOfWorkOrders,
    type StageGate, type WorkOrderRef,
} from "./recommendation-stage.shared.js";
import { assertLegacyUnitsOpen } from "./recommendation-legacy-guard.shared.js";
import { findLegacyUnitKeys, type SignOffUnit } from "./sign-off-content.shared.js";

/**
 * Gates of the unit stages (docs/modules/forecast/wo-signature/flow.md → Gate points, BR22, BR25, BR28, BR29).
 * Every writer calls `lockWorkOrderUnits` before its row locks, then `assertWorkOrderUnits` after them.
 */
const messages = {
    locked: "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.",
    notSubmitted: "Rekomendasi belum diajukan pembuat",
    released: "Rekomendasi sudah dirilis. Batalkan tanda tangan Diketahui dulu.",
    notReleased: "Rekomendasi belum dirilis. Tanda tangan Diketahui dulu.",
    changed: "Rekomendasi berubah. Muat ulang, lalu coba lagi.",
    flowUnit: "Work Order ini disetujui lewat approval Rekomendasi, bukan approve per baris",
    notActive: "Fitur belum aktif.",
} as const;

const lockedError = () => new ConflictError(messages.locked, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_LOCKED);

/**
 * WO writers (RM save and reset, Prodev upsert and discard and corrections, Discontinue save). A legacy unit: DRAFT only
 * (BR22). A new-flow unit: DRAFT, REVISION_REQUIRED, and CONFIRMED_EMPTY; WAITING_APPROVAL and APPROVED answer 409 (BR3).
 */
export const WRITER_GATE: StageGate = {
    allow: ["DRAFT"],
    refuse: lockedError,
    recommendation: { allow: ["DRAFT", "REVISION_REQUIRED", "CONFIRMED_EMPTY"], refuse: lockedError },
};

/** WO approve, single and bulk: DIAJUKAN only for a legacy unit (BR25). A new-flow unit answers 409 RECOMMENDATION_FLOW_UNIT (BR21, AC28). */
export const APPROVE_GATE: StageGate = {
    allow: ["DIAJUKAN"],
    refuse: () => new ValidationError(messages.notSubmitted, undefined, 422, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_SUBMITTED),
    recommendation: { allow: [], refuse: () => new ConflictError(messages.flowUnit, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_FLOW_UNIT) },
};

/** RM correction save and delete: DIAJUKAN only; DRAFT is 422, DIRILIS is 409 (BR29, A7). */
export const CORRECTION_GATE: StageGate = {
    allow: ["DIAJUKAN"],
    refuse: (stage) => stage === "DIRILIS"
        ? new ConflictError(messages.released, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_RELEASED)
        : new ValidationError(messages.notSubmitted, undefined, 422, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_SUBMITTED),
};

/** PO allocation writers: DIRILIS only (BR28); a legacy WO passes (BR30). */
export const ALLOCATION_GATE: StageGate = {
    allow: ["DIRILIS"],
    refuse: () => new ValidationError(messages.notReleased, undefined, 422, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_RELEASED),
};

export const stageMessages = messages;

/**
 * The guard of every endpoint of the recommendation approval module (BR20, A20): 503 RECOMMENDATION_NOT_RELEASED until
 * the legacy backfill stores `approval_released_at`, so a half-filled legacy set is never used.
 */
export const assertApprovalReleased = async (db: Prisma.TransactionClient): Promise<void> => {
    const setting = await db.recommendationReleaseSetting.findUnique({ where: { id: 1 }, select: { approval_released_at: true } });
    if (!setting?.approval_released_at) throw new ServiceUnavailableError(messages.notActive, RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_RELEASED);
};

/**
 * Reads the unit of each WO without a lock, then takes the unit locks (SHARED by default, ascending key). Call it before
 * any row lock of the writer. Returns the units that it locked.
 */
export const lockWorkOrderUnits = async (
    tx: Prisma.TransactionClient,
    refs: readonly WorkOrderRef[],
    mode: "SHARED" | "EXCLUSIVE" = "SHARED",
): Promise<Array<SignOffUnit | null>> => {
    const units = await unitsOfWorkOrders(tx, refs);
    await lockUnits(tx, units, mode);
    return units;
};

const keyOrNull = (unit: SignOffUnit | null): string | null => (unit ? unitKeyOf(unit) : null);

/**
 * The lock-set check of every gate (D14), run after the row locks. It reads the unit of each ref again and returns the
 * current units in the order of `refs`. Two changes since the unit locks make the call fail with 409 STALE_RM_WORK_ORDER,
 * and the client retries: the unit of a WO moved (a planning group change), or a WO row that the writer locked has no ref
 * because it became visible after the unit read (B3-R1-F1). `lockedIds` are the ids of the WO rows that the writer locked
 * FOR UPDATE: the check reads no row again, so the lock set, the pairing, the gate, and the write all use the same rows
 * (B1-R2-F1). A WO that does not exist is not in `lockedIds`: the caller refuses it with its own check.
 */
export const assertLockedWorkOrderUnits = async (
    tx: Prisma.TransactionClient,
    refs: readonly WorkOrderRef[],
    lockedUnits: ReadonlyArray<SignOffUnit | null>,
    lockedIds: readonly number[] = [],
): Promise<Array<SignOffUnit | null>> => {
    if (lockedIds.length > 0) {
        const known = new Set(refs.flatMap((ref) => (ref.id === undefined ? [] : [ref.id])));
        if (lockedIds.some((id) => !known.has(id))) throw new ConflictError(messages.changed, "STALE_RM_WORK_ORDER");
    }
    const current = await unitsOfWorkOrders(tx, refs);
    if (current.some((unit, index) => keyOrNull(unit) !== keyOrNull(lockedUnits[index] ?? null))) {
        throw new ConflictError(messages.changed, "STALE_RM_WORK_ORDER");
    }
    return current;
};

/**
 * Reads the stage after the row locks and applies the gate. When the lock set is stale (`assertLockedWorkOrderUnits`),
 * the call fails with 409 STALE_RM_WORK_ORDER and the client retries.
 * `skipLegacy` lets a legacy WO pass the gate (BR30): the approve and allocation gates use it, the writer gates do not.
 */
export const assertWorkOrderUnits = async (
    tx: Prisma.TransactionClient,
    refs: readonly WorkOrderRef[],
    lockedUnits: ReadonlyArray<SignOffUnit | null>,
    gate: StageGate,
    options: { skipLegacy?: boolean } = {},
): Promise<void> => {
    const current = await assertLockedWorkOrderUnits(tx, refs, lockedUnits);
    const legacy = options.skipLegacy
        ? await findLegacyWorkOrderIds(tx, refs.flatMap((ref) => (ref.id === undefined ? [] : [ref.id])))
        : new Set<number>();
    const checked = current.filter((_unit, index) => !(refs[index]?.id !== undefined && legacy.has(refs[index]!.id as number)));
    await assertUnitStage(tx, checked, gate);
};

/** Units that a writer locked before its row locks, with the refs they were computed from. */
export type LockedWorkOrderUnits = { refs: WorkOrderRef[]; units: Array<SignOffUnit | null> };

/**
 * The closure guard of an old per-unit endpoint (BR21, BR27, AC27c, AC28), run after the unit lock and the item lock. The lock
 * set is checked first (409 STALE_RM_WORK_ORDER when the unit of a WO moved since the lock), then only an unfinished legacy unit
 * passes: 409 RECOMMENDATION_FLOW_UNIT for a new-flow unit, 409 RECOMMENDATION_LEGACY_CLOSED for a finished one. A WO without a
 * unit (an item in no group) has nothing to check and keeps its old answer.
 * `workOrderExists` is true when the caller found the WO of its own request after the locks. The first read of the lock set
 * (`lockUnitsOfWorkOrderId`) answers null for a WO that was not visible then. Such a WO was created after that read, so no unit
 * lock covers it: 409 STALE_RM_WORK_ORDER, and the client retries with the locks in order (L1-R1-F1, D14). The Forecast RM and
 * the Kandidat WO approve and correction services share this one helper (L1-R1-F7).
 */
export const assertLegacyUnitsOpenAfterLock = async (
    tx: Prisma.TransactionClient,
    locked: LockedWorkOrderUnits | null,
    options: { workOrderExists?: boolean } = {},
): Promise<void> => {
    if (!locked) {
        if (options.workOrderExists) throw new ConflictError(messages.changed, "STALE_RM_WORK_ORDER");
        return;
    }
    const current = await assertLockedWorkOrderUnits(tx, locked.refs, locked.units);
    await assertLegacyUnitsOpen(tx, current.filter((unit): unit is SignOffUnit => unit !== null));
};

/** The General WO unit of an item and month (BR13, BR14); an item Work Order is never ungated. Null when the item is not live. */
export const lockUnitsOfItemPeriod = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    month: number,
    year: number,
): Promise<LockedWorkOrderUnits | null> => {
    const refs: WorkOrderRef[] = [{ rm_id: null, item_id: itemId, month, year, source: "GENERAL", prodev_projection_id: null }];
    const units = await lockWorkOrderUnits(tx, refs);
    return units[0] ? { refs, units } : null;
};

/** The unit of an existing WO, read without a lock, then locked SHARED (approve single). Null when the WO does not exist. */
export const lockUnitsOfWorkOrderId = async (tx: Prisma.TransactionClient, workOrderId: number): Promise<LockedWorkOrderUnits | null> => {
    const wo = await tx.rMWorkOrder.findUnique({
        where: { id: workOrderId },
        select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
    });
    if (!wo) return null;
    const refs: WorkOrderRef[] = [wo];
    return { refs, units: await lockWorkOrderUnits(tx, refs) };
};

/**
 * The units of the WOs of a PO draft write (allocation writers), read without a lock, then locked in one ascending key
 * order (D14). A legacy unit takes EXCLUSIVE and a new-flow unit takes SHARED (B3-R2-F3): the closure guard reads the
 * allocations of the whole unit, and a write of this transaction can close a unit that another allocation writer reads. With
 * SHARED locks, two writers that each close one legacy unit and change an allocation in the other both pass the guard,
 * though each serial order refuses one (write skew). `workOrderIds` are the WOs of the request plus the WOs of the stored
 * allocations that the write changes. Null without WO ids.
 */
export const lockUnitsOfWorkOrderIds = async (
    tx: Prisma.TransactionClient,
    workOrderIds: readonly number[],
): Promise<LockedWorkOrderUnits | null> => {
    const ids = [...new Set(workOrderIds)].sort((a, b) => a - b);
    if (ids.length === 0) return null;
    const refs: WorkOrderRef[] = await tx.rMWorkOrder.findMany({
        where: { id: { in: ids } },
        orderBy: { id: "asc" },
        select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
    });
    const units = await unitsOfWorkOrders(tx, refs);
    const legacyKeys = await findLegacyUnitKeys(tx, units.filter((unit): unit is SignOffUnit => unit !== null));
    await lockUnitsByMode(tx, units, (unit) => (legacyKeys.has(unitKeyOf(unit)) ? "EXCLUSIVE" : "SHARED"));
    return { refs, units };
};
