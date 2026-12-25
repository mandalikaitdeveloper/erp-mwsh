import { Prisma, type ItemType } from "@prisma/client";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { userHasPerm } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { WRITER_GATE, assertApprovalReleased, assertLockedWorkOrderUnits } from "../internal/sign-off/recommendation-gate.shared.js";
import {
    assertUnitStage, computeRecommendationStatesSnapshot, lockUnits, unitKeyOf, unitsOfWorkOrders, type RecommendationUnitState,
} from "../internal/sign-off/recommendation-stage.shared.js";
import { changeRowUnitIdentityOf } from "../internal/sign-off/recommendation-unit-identity.shared.js";
import { findLegacyUnitKeys, type SignOffUnit } from "../internal/sign-off/sign-off-content.shared.js";
import { enumerateUnits, loadUnitReads, naturalKeyOf, type UnitRead } from "./recommendation.read.shared.js";
import { loadDraftPos, loadHistoryPage } from "./recommendation.history.shared.js";
import type {
    QueryRecommendationDraftPosDTO,
    QueryRecommendationHistoryDTO,
    QueryRecommendationUnitDTO,
    QueryRecommendationUnitsDTO,
    RequestRecommendationWorkOrderPriorityDTO,
    ResponseRecommendationDraftPoListDTO,
    ResponseRecommendationHistoryListDTO,
    ResponseRecommendationUnitDTO,
    ResponseRecommendationUnitsDTO,
    ResponseRecommendationUnitsRowDTO,
    ResponseRecommendationWorkOrderPriorityDTO,
} from "./recommendation.schema.js";

/** 503 RECOMMENDATION_NOT_RELEASED until the legacy backfill stores `approval_released_at` (BR20, A20, N9). */
export const assertReleased = (): Promise<void> => assertApprovalReleased(prisma);

/**
 * The key of each unit scope for a read (api.md → Keys, A13): the read key of the screen of the scope, or either of the two new
 * keys. The service checks it from the `kind` of the request before it looks up any unit id, so a Projection that does not exist
 * and a Projection that the user may not read both answer 403 (S05, AC50, AB10).
 */
const SCOPE_READ_KEY = {
    RM_GROUP: PERMISSIONS.forecastRm.read,
    DISCONTINUE: PERMISSIONS.forecastRm.read,
    PRODEV: PERMISSIONS.prodev.read,
} as const;

const assertCanReadScope = (actor: RequestUser, scope: keyof typeof SCOPE_READ_KEY): void => {
    const keys = [SCOPE_READ_KEY[scope], PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve];
    if (!keys.some((key) => userHasPerm(actor, key))) throw new ForbiddenError("Anda tidak punya akses ke unit Rekomendasi ini");
};

/**
 * Runs the reads of the facts around a unit in one read-only `RepeatableRead` transaction, so the strip does not mix two
 * moments. The stage itself comes from `computeRecommendationStatesSnapshot` of be-basis (B1-R1-F2).
 */
const readOnly = <T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> =>
    prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return run(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

const unitOfQuery = (query: Pick<QueryRecommendationUnitDTO, "kind" | "key" | "month" | "year">): SignOffUnit => {
    const { kind, key, month, year } = query;
    if (kind === "RM_GROUP") return { scope: "RM_GROUP", group: key as Extract<SignOffUnit, { scope: "RM_GROUP" }>["group"], month, year };
    if (kind === "PRODEV") return { scope: "PRODEV", projectionId: key, month, year };
    return { scope: "DISCONTINUE", month, year };
};

const unitRef = (unit: SignOffUnit) => ({ kind: unit.scope, key: naturalKeyOf(unit), month: unit.month, year: unit.year });

const mapState = (state: RecommendationUnitState, read: UnitRead) =>
    state.flow === "LEGACY"
        ? { flow: "LEGACY" as const, stage: state.stage, legacy_finished: read.legacyFinished ?? false }
        : { flow: "RECOMMENDATION" as const, stage: state.approvalStage, legacy_finished: null };

/**
 * The unit of a read request. The key of the scope comes first, so a Projection that does not exist and one that the user may
 * not read both answer 403 (AC50); only then does a missing Projection answer 404.
 */
const readableUnitOf = async (actor: RequestUser, query: QueryRecommendationUnitDTO): Promise<SignOffUnit> => {
    assertCanReadScope(actor, query.kind);
    const unit = unitOfQuery(query);
    if (unit.scope === "PRODEV") {
        const projection = await prisma.prodevProjection.findUnique({ where: { id: unit.projectionId }, select: { id: true } });
        if (!projection) throw new NotFoundError("Projection tidak ditemukan");
    }
    return unit;
};

/** GET unit: the panel read of one unit in both flows (api.md → Request and response shape). */
export const getUnit = async (actor: RequestUser, query: QueryRecommendationUnitDTO): Promise<ResponseRecommendationUnitDTO> => {
    const unit = await readableUnitOf(actor, query);
    const states = await computeRecommendationStatesSnapshot(prisma, [unit]);
    const read = (await readOnly((tx) => loadUnitReads(tx, [unit], states))).get(unitKeyOf(unit)) as UnitRead;
    return {
        unit: unitRef(unit),
        label: read.label,
        empty: read.empty,
        fingerprint: read.state.fingerprint,
        lifecycle_id: read.state.lifecycleId,
        totals: read.totals,
        maker: read.maker,
        approver: read.approver,
        reject_note: read.rejectNote,
        blockers: read.blockers,
        ...mapState(read.state, read),
    } as ResponseRecommendationUnitDTO;
};

/** GET unit/draft-pos: one row per allocation of the unit (BR22, AC57). A legacy unit answers 200 with its rows (PF3). */
export const listUnitDraftPos = async (actor: RequestUser, query: QueryRecommendationDraftPosDTO): Promise<ResponseRecommendationDraftPoListDTO> => {
    const unit = await readableUnitOf(actor, query);
    return readOnly((tx) => loadDraftPos(tx, unit, query.page, query.take));
};

/**
 * GET unit/history: the sign-off events, the WO changes, and the unit events of one unit, newest first (BR22, AC48). The WOs
 * that the unit holds now come from the snapshot of be-basis; they place the change rows that carry no unit identity.
 */
export const getUnitHistory = async (actor: RequestUser, query: QueryRecommendationHistoryDTO): Promise<ResponseRecommendationHistoryListDTO> => {
    const unit = await readableUnitOf(actor, query);
    const state = (await computeRecommendationStatesSnapshot(prisma, [unit])).get(unitKeyOf(unit)) as RecommendationUnitState;
    return readOnly((tx) => loadHistoryPage(tx, unit, state.workOrderIds, query.page, query.take));
};

type Cursor = readonly [year: number, month: number, kind: string, key: string];

const compareCursor = (left: Cursor, right: Cursor): number =>
    left[0] - right[0] || left[1] - right[1] || (left[2] < right[2] ? -1 : left[2] > right[2] ? 1 : 0) || (left[3] < right[3] ? -1 : left[3] > right[3] ? 1 : 0);

const cursorOf = (unit: SignOffUnit): Cursor => [unit.year, unit.month, unit.scope, naturalKeyOf(unit)];

const encodeCursor = (cursor: Cursor): string => Buffer.from(JSON.stringify(cursor)).toString("base64url");

const decodeCursor = (value: string): Cursor => {
    try {
        const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
        if (Array.isArray(parsed) && parsed.length === 4 && typeof parsed[0] === "number" && typeof parsed[1] === "number"
            && typeof parsed[2] === "string" && typeof parsed[3] === "string") {
            return [parsed[0], parsed[1], parsed[2], parsed[3]];
        }
    } catch {
        // Falls through to the 400 below.
    }
    throw new ValidationError("Cursor tidak valid", undefined, 400);
};

const rowOf = (read: UnitRead): ResponseRecommendationUnitsRowDTO => ({
    unit: unitRef(read.unit),
    label: read.label,
    empty: read.empty,
    fingerprint: read.state.fingerprint,
    lifecycle_id: read.state.lifecycleId,
    maker_sign_off_id: read.state.maker?.id ?? null,
    approver_sign_off_id: read.state.approver?.id ?? null,
    ...read.totals,
    blockers: read.blockers,
    maker: read.maker,
    draft_po_count: read.draftPoCount,
    ready: read.ready,
    ...mapState(read.state, read),
} as ResponseRecommendationUnitsRowDTO);

type Tab = "READY" | "EMPTY" | "NOT_READY" | "DONE";

/**
 * The tab of a unit; the four tabs split the list (api.md → GET units). DONE (APPROVED or CONFIRMED_EMPTY, new flow) wins over
 * READY and EMPTY, and a legacy unit is never EMPTY or DONE (S3-R3-F4). EMPTY is a new-flow unit with no WO above 0.
 */
const tabOf = (read: UnitRead): Tab => {
    if (read.state.flow === "RECOMMENDATION" && (read.state.approvalStage === "APPROVED" || read.state.approvalStage === "CONFIRMED_EMPTY")) return "DONE";
    if (read.ready) return "READY";
    if (read.state.flow === "RECOMMENDATION" && read.empty) return "EMPTY";
    return "NOT_READY";
};

/**
 * GET units: the Sheet. It reads the state of every unit of the months, applies the tab filter, then cuts the page by the
 * keyset cursor (year, month, kind, key) and the limit, in that order: a unit that the filter hides never takes a place in a
 * page (AC43, S2-R3-F8). `counts` cover every tab over all pages (AC43c).
 */
export const listUnits = async (query: QueryRecommendationUnitsDTO): Promise<ResponseRecommendationUnitsDTO> => {
    const units = (await enumerateUnits(prisma, query.months)).sort((left, right) => compareCursor(cursorOf(left), cursorOf(right)));
    const states = await computeRecommendationStatesSnapshot(prisma, units);
    const reads = await readOnly((tx) => loadUnitReads(tx, units, states));
    const ordered = units.map((unit) => reads.get(unitKeyOf(unit)) as UnitRead);

    const counts = { all: ordered.length, ready: 0, empty: 0, not_ready: 0, done: 0 };
    for (const read of ordered) counts[tabOf(read).toLowerCase() as "ready" | "empty" | "not_ready" | "done"] += 1;

    const filtered = query.filter === "ALL" ? ordered : ordered.filter((read) => tabOf(read) === query.filter);
    const after = query.cursor ? decodeCursor(query.cursor) : null;
    const remaining = after ? filtered.filter((read) => compareCursor(cursorOf(read.unit), after) > 0) : filtered;
    const page = remaining.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
        units: page.map(rowOf),
        next_cursor: last && remaining.length > page.length ? encodeCursor(cursorOf(last.unit)) : null,
        counts,
    };
};

const PRIORITY_TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
const STALE_RM_WORK_ORDER = "STALE_RM_WORK_ORDER";
const workOrderNotFound = () => new NotFoundError("Work Order tidak ditemukan");

type PriorityOrderRow = { id: number; item_id: string; item_type: ItemType; month: number; year: number; version: number; priority: string };

/**
 * PATCH work-orders/priority: sets the Priority of the WOs of one unit, one or many (BR3, AC3). Lock order of flow.md → Lock
 * order: the unit locks SHARED (2), the items `FOR SHARE` (5), then the WO rows `FOR UPDATE` in ascending id (7). The checks
 * that depend on the locked rows come after them: the legacy flow (409 RECOMMENDATION_LEGACY_UNIT), an item in Trash (404, PZ3),
 * the unit of each WO against the unit of the request (409, AB7), the stage (409 RECOMMENDATION_LOCKED), and the row version
 * (409 STALE_RM_WORK_ORDER). One refusal rolls back the whole request, so no WO changes. The unit lock set is the requested
 * unit and the unit of each WO, so a WO of another unit is refused under a lock too.
 */
export const setWorkOrderPriority = async (
    actor: RequestUser,
    body: RequestRecommendationWorkOrderPriorityDTO,
): Promise<ResponseRecommendationWorkOrderPriorityDTO> =>
    prisma.$transaction(async (tx) => {
        const unit = unitOfQuery(body.unit);
        const ids = body.rows.map((row) => row.work_order_id).sort((left, right) => left - right);
        const refs = await tx.rMWorkOrder.findMany({
            where: { id: { in: ids } },
            orderBy: { id: "asc" },
            select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
        });
        // An old `rm_id` WO has no item and never belongs to a unit of this flow.
        if (refs.length !== ids.length || refs.some((ref) => ref.item_id === null)) throw workOrderNotFound();
        const readUnits = await unitsOfWorkOrders(tx, refs);
        await lockUnits(tx, [unit, ...readUnits], "SHARED");
        if ((await findLegacyUnitKeys(tx, [unit])).has(unitKeyOf(unit))) {
            throw new ConflictError("Unit ini masih memakai alur lama", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LEGACY_UNIT);
        }
        // PZ3: the items of the WOs `FOR SHARE` before the WO rows. A WO of an item in Trash is not found, so a restore brings it back.
        const itemIds = [...new Set(refs.flatMap((ref) => (ref.item_id === null ? [] : [ref.item_id])))].sort();
        const liveItems = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT i.id FROM "items" i WHERE i.id IN (${Prisma.join(itemIds)}) AND i.deleted_at IS NULL ORDER BY i.id FOR SHARE OF i`);
        if (liveItems.length !== itemIds.length) throw workOrderNotFound();
        const orders = await tx.$queryRaw<PriorityOrderRow[]>(Prisma.sql`
            SELECT id, item_id, item_type, month, year, version, priority::text AS priority FROM "rm_work_orders"
            WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`);
        if (orders.length !== ids.length) throw workOrderNotFound();
        const current = await assertLockedWorkOrderUnits(tx, refs, readUnits, orders.map((order) => order.id));
        const unitKey = unitKeyOf(unit);
        if (current.some((owner) => owner === null || unitKeyOf(owner) !== unitKey)) {
            throw new ConflictError("Work Order bukan bagian dari unit ini. Muat ulang, lalu coba lagi.", STALE_RM_WORK_ORDER);
        }
        await assertUnitStage(tx, [unit], WRITER_GATE);
        const orderById = new Map(orders.map((order) => [order.id, order]));
        for (const row of body.rows) {
            if (orderById.get(row.work_order_id)?.version !== row.expected_version) {
                throw new ConflictError("Work Order sudah berubah. Muat ulang, lalu coba lagi.", STALE_RM_WORK_ORDER);
            }
        }
        const updated = await tx.rMWorkOrder.updateManyAndReturn({
            where: { id: { in: ids } },
            data: { priority: body.priority, version: { increment: 1 }, updated_by: actor.email },
            select: { id: true, version: true },
        });
        if (updated.length !== ids.length) throw new ConflictError("Work Order sudah berubah. Muat ulang, lalu coba lagi.", STALE_RM_WORK_ORDER);
        await tx.rMWorkOrderChange.createMany({
            data: orders.map((order) => ({
                item_id: order.item_id, item_type: order.item_type, month: order.month, year: order.year, work_order_id: order.id,
                ...changeRowUnitIdentityOf(unit), type: "PRIORITY_UPDATED" as const,
                before: { priority: order.priority }, after: { priority: body.priority }, created_by: actor.email,
            })),
        });
        const versionById = new Map(updated.map((order) => [order.id, order.version]));
        return {
            updated_count: updated.length,
            rows: body.rows.map((row) => ({ work_order_id: row.work_order_id, version: versionById.get(row.work_order_id) as number })),
        };
    }, PRIORITY_TX_OPTIONS);
