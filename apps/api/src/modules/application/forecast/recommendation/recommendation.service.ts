import { Prisma, type ItemType } from "@prisma/client";
import {
    RECOMMENDATION_APPROVAL_ERROR_CODE,
    type QueryRecommendationPurchaseEstimateDTO,
    type ResponseRecommendationPurchaseEstimateDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { SIGN_OFF_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { userHasPerm } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { actionRequestKey, runRecommendationAction, type RecommendationActionOutcome } from "../internal/sign-off/recommendation-action-request.shared.js";
import { WRITER_GATE, assertApprovalReleased, assertLockedWorkOrderUnits } from "../internal/sign-off/recommendation-gate.shared.js";
import {
    assertUnitStage, computeRecommendationStates, lockUnits, unitKeyOf, unitsOfWorkOrders, type RecommendationUnitState,
} from "../internal/sign-off/recommendation-stage.shared.js";
import { changeRowUnitIdentityOf } from "../internal/sign-off/recommendation-unit-identity.shared.js";
import { findActiveSignature, resolveAccountName } from "../internal/sign-off/sign-off.shared.js";
import { findLegacyUnitKeys, type SignOffUnit } from "../internal/sign-off/sign-off-content.shared.js";
import {
    actionResultOf, flowAndStageRefusal, loadContentUnderBound, loadUnitLabels, lockProjectionRows, lockWorkOrderRows, notEmptyRefusal, staleRefusal, throwIfSingleRefused,
    type Refusal,
} from "./recommendation.bulk.shared.js";
import { chunked, enumerateUnits, labelOf, loadProjectionNames, loadUnitReads, naturalKeyOf, unitRefOf as unitRef, type UnitRead } from "./recommendation.read.shared.js";
import { loadDraftPos, loadHistoryPage } from "./recommendation.history.shared.js";
import { buildPurchaseEstimate, loadUnitPurchaseEstimate } from "./recommendation.purchase-estimate.shared.js";
import { loadUnitPurchaseTotals } from "./recommendation.purchase-totals.shared.js";
import { countReviseImpact, findLinkedLines, lockLinkedPurchaseOrders, resetApprovedWorkOrders } from "./recommendation.revise.shared.js";
import { lockAndCheckSuppliers } from "./recommendation.submit.shared.js";
import { assertNotLinkedToPo } from "../rm/internal/rm-work-order.shared.js";
import {
    RecommendationUnitSchema,
    ResponseRecommendationConfirmEmptySchema,
    ResponseRecommendationRejectSchema,
    ResponseRecommendationReviseSchema,
    ResponseRecommendationSubmitSchema,
    type RequestRecommendationConfirmEmptyDTO,
    type RequestRecommendationRejectDTO,
    type RequestRecommendationReviseDTO,
    type ResponseRecommendationConfirmEmptyDTO,
    type ResponseRecommendationRejectDTO,
    type ResponseRecommendationReviseDTO,
    type QueryRecommendationDraftPosDTO,
    type QueryRecommendationHistoryDTO,
    type QueryRecommendationPurchaseTotalsDTO,
    type QueryRecommendationUnitDTO,
    type QueryRecommendationUnitsDTO,
    type RequestRecommendationSubmitDTO,
    type RequestRecommendationWorkOrderPriorityDTO,
    type ResponseRecommendationSubmitDTO,
    type ResponseRecommendationDraftPoListDTO,
    type ResponseRecommendationHistoryListDTO,
    type ResponseRecommendationPurchaseTotalsDTO,
    type ResponseRecommendationUnitDTO,
    type ResponseRecommendationUnitsDTO,
    type ResponseRecommendationUnitsRowDTO,
    type ResponseRecommendationWorkOrderPriorityDTO,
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
 * Runs ALL the reads of one response in one read-only `RepeatableRead` transaction (BR4, BR22, A29; C2-R1-F1): the existence of
 * the Projection, the stage and the fingerprint, the membership of the WOs, the Priority counts, and the history come from one
 * snapshot. A PATCH that commits between two statements never gives a fingerprint of one moment and a count of another.
 */
/**
 * The Prisma default timeout of a transaction is 5 s, and a large Sheet read (1,400 Projections over 12 months) can pass it. The
 * read has an explicit timeout under the 60 s request timeout of the app (`app.ts`). PostgreSQL restarts `statement_timeout`
 * for each statement, so the statement timeout is 10 s and the transaction timeout leaves room for it and for the connection
 * wait: 5 s + 45 s + 10 s = 60 s. Each statement reads one bounded batch (at most 1000 units), so 10 s is enough (R3-F2, R4-F1).
 * `transaction_timeout` is not used: CI runs PostgreSQL 16, which does not have it.
 */
// The time budget of the read, in the order a request spends it: the wait for a pooled connection (`maxWait`, 5 s; Prisma starts
// the transaction timer after it), the transaction (`timeout`, 45 s), and the last statement (10 s). The sum is the 60 s request
// timeout of the app, so a statement that starts at the end of the transaction still ends before the 504 (R3-F2, R4-F1).
const APP_REQUEST_TIMEOUT_MS = 60_000;
export const RECOMMENDATION_READ_STATEMENT_TIMEOUT_MS = 10_000;
export const RECOMMENDATION_READ_TX_OPTIONS = {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 5_000,
    timeout: APP_REQUEST_TIMEOUT_MS - 5_000 - RECOMMENDATION_READ_STATEMENT_TIMEOUT_MS,
} as const;
const READ_STATEMENT_TIMEOUT_MS = RECOMMENDATION_READ_STATEMENT_TIMEOUT_MS;

export const readOnly = <T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> =>
    prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('statement_timeout', ${`${READ_STATEMENT_TIMEOUT_MS}ms`}, true)`;
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return run(tx);
    }, RECOMMENDATION_READ_TX_OPTIONS);

/**
 * The states of many units inside the snapshot of `readOnly`, in batches of at most 1000 units (C2-R1-F9): the stage reader of
 * be-basis binds four parameters for each Prodev unit, so one call for all units of 12 months can pass the 65,535-parameter
 * limit of PostgreSQL (flow.md → bounds). The batches share the snapshot, so they never mix two moments.
 */
const statesInSnapshot = async (tx: Prisma.TransactionClient, units: readonly SignOffUnit[]): Promise<Map<string, RecommendationUnitState>> => {
    const states = new Map<string, RecommendationUnitState>();
    for (const part of chunked(units)) {
        for (const [key, state] of await computeRecommendationStates(tx, part)) states.set(key, state);
    }
    return states;
};

const unitOfQuery = (query: Pick<QueryRecommendationUnitDTO, "kind" | "key" | "month" | "year">): SignOffUnit => {
    const { kind, key, month, year } = query;
    if (kind === "RM_GROUP") return { scope: "RM_GROUP", group: key as Extract<SignOffUnit, { scope: "RM_GROUP" }>["group"], month, year };
    if (kind === "PRODEV") return { scope: "PRODEV", projectionId: key, month, year };
    return { scope: "DISCONTINUE", month, year };
};

const mapState = (state: RecommendationUnitState, read: UnitRead) =>
    state.flow === "LEGACY"
        ? { flow: "LEGACY" as const, stage: state.stage, legacy_finished: read.legacyFinished ?? false }
        : { flow: "RECOMMENDATION" as const, stage: state.approvalStage, legacy_finished: null };

/**
 * The unit of a read request. The key of the scope comes first, so a Projection that does not exist and one that the user may
 * not read both answer 403 (AC50); only then does a missing Projection answer 404.
 */
const readableUnitOf = (actor: RequestUser, query: QueryRecommendationUnitDTO): SignOffUnit => {
    assertCanReadScope(actor, query.kind);
    return unitOfQuery(query);
};

/** The 404 of a Projection that does not exist, read inside the snapshot of the response and after the scope check (C2-R1-F1). */
const assertProjectionExists = async (tx: Prisma.TransactionClient, unit: SignOffUnit): Promise<void> => {
    if (unit.scope !== "PRODEV") return;
    const projection = await tx.prodevProjection.findUnique({ where: { id: unit.projectionId }, select: { id: true } });
    if (!projection) throw new NotFoundError("Projection tidak ditemukan");
};

/** GET unit: the panel read of one unit in both flows (api.md → Request and response shape). */
export const getUnit = async (actor: RequestUser, query: QueryRecommendationUnitDTO): Promise<ResponseRecommendationUnitDTO> => {
    const unit = readableUnitOf(actor, query);
    const { read, impact } = await readOnly(async (tx) => {
        await assertProjectionExists(tx, unit);
        const states = await statesInSnapshot(tx, [unit]);
        const unitRead = (await loadUnitReads(tx, [unit], states)).get(unitKeyOf(unit)) as UnitRead;
        // BR13, BR16: the WOs that a revise touches. Set for a unit of the new flow that is APPROVED or in revision (REVISION_REQUIRED),
        // null otherwise. One helper call in the same snapshot (D09); the revise write uses the same helper.
        const { state } = unitRead;
        const revising = state.flow === "RECOMMENDATION" && (state.approvalStage === "APPROVED" || state.approvalStage === "REVISION_REQUIRED");
        const counts = revising ? await countReviseImpact(tx, state.workOrderIds) : null;
        return { read: unitRead, impact: counts ? { linked_work_order_count: counts.linked, draft_adjust_work_order_count: counts.draftAdjust } : null };
    });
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
        revise_impact: impact,
        ...mapState(read.state, read),
    } as ResponseRecommendationUnitDTO;
};

/** GET unit/draft-pos: one row per allocation of the unit (BR22, AC57). A legacy unit answers 200 with its rows (PF3). */
export const listUnitDraftPos = async (actor: RequestUser, query: QueryRecommendationDraftPosDTO): Promise<ResponseRecommendationDraftPoListDTO> => {
    const unit = readableUnitOf(actor, query);
    return readOnly(async (tx) => {
        await assertProjectionExists(tx, unit);
        return loadDraftPos(tx, unit, query.page, query.take);
    });
};

/**
 * GET unit/purchase-totals: one row per WO of the unit that is APPROVED or holds an allocation, also a DRAFT WO of a revision (BR18,
 * AC33). The WOs that the unit holds now come from the same snapshot as the totals. A legacy unit answers the same rows.
 */
export const listUnitPurchaseTotals = async (actor: RequestUser, query: QueryRecommendationPurchaseTotalsDTO): Promise<ResponseRecommendationPurchaseTotalsDTO> => {
    const unit = readableUnitOf(actor, query);
    return readOnly(async (tx) => {
        await assertProjectionExists(tx, unit);
        const state = (await statesInSnapshot(tx, [unit])).get(unitKeyOf(unit)) as RecommendationUnitState;
        return loadUnitPurchaseTotals(tx, state.workOrderIds, query.page, query.take);
    });
};

/** The scope order of the unit options: the planning groups, Discontinue, then the Prodev units (D3). */
const OPTION_SCOPE_RANK = { RM_GROUP: 0, DISCONTINUE: 1, PRODEV: 2 } as const;

/**
 * GET unit/purchase-estimate: the priced WO rows of one unit and month, the totals, the signers, and the unit options of the month
 * (purchase-estimate api.md, D3–D7). The key `forecast:rm:purchase-estimate:read` reads every scope (AB4), so the scope check of
 * `readableUnitOf` does not apply: the route holds the permission (S05). Everything comes from ONE read-only snapshot (S22). A unit that
 * is not APPROVED, or an unfinished legacy unit, gives no rows (BR9). A legacy unit gives no signers (BR7).
 */
export const getUnitPurchaseEstimate = async (query: QueryRecommendationPurchaseEstimateDTO): Promise<ResponseRecommendationPurchaseEstimateDTO> => {
    const unit = unitOfQuery(query);
    return readOnly(async (tx) => {
        await assertProjectionExists(tx, unit);
        const states = await statesInSnapshot(tx, [unit]);
        const read = (await loadUnitReads(tx, [unit], states)).get(unitKeyOf(unit)) as UnitRead;
        const { state } = read;
        const legacy = state.flow === "LEGACY";
        const rowsState = legacy
            ? (read.legacyFinished ? "AVAILABLE" as const : "LEGACY_OPEN" as const)
            : (state.approvalStage === "APPROVED" ? "AVAILABLE" as const : "NOT_APPROVED" as const);
        const options = await enumerateUnits(tx, [{ month: unit.month, year: unit.year }]);
        const projectionNames = await loadProjectionNames(tx, options.flatMap((option) => (option.scope === "PRODEV" ? [option.projectionId] : [])));
        const { rows, totals } = rowsState === "AVAILABLE" ? await loadUnitPurchaseEstimate(tx, state.workOrderIds) : buildPurchaseEstimate([], new Map(), null);
        return {
            unit: unitRef(unit),
            label: read.label,
            unit_options: options
                .map((option) => ({ unit: unitRef(option), label: labelOf(option, projectionNames), kind_group: option.scope }))
                .sort((left, right) => OPTION_SCOPE_RANK[left.kind_group] - OPTION_SCOPE_RANK[right.kind_group]
                    || (left.kind_group === "PRODEV" ? left.label.localeCompare(right.label) : 0)),
            flow: state.flow,
            stage: state.approvalStage,
            legacy_finished: legacy ? read.legacyFinished : null,
            rows_state: rowsState,
            maker: legacy ? null : read.maker,
            approver: legacy ? null : read.approver,
            maker_stale: !legacy && state.maker !== null && state.maker.fingerprint !== state.fingerprint,
            rows,
            totals,
        };
    });
};

/**
 * GET unit/history: the sign-off events, the WO changes, and the unit events of one unit, newest first (BR22, AC48). The WOs
 * that the unit holds now come from the snapshot of be-basis; they place the change rows that carry no unit identity.
 */
export const getUnitHistory = async (actor: RequestUser, query: QueryRecommendationHistoryDTO): Promise<ResponseRecommendationHistoryListDTO> => {
    const unit = readableUnitOf(actor, query);
    return readOnly(async (tx) => {
        await assertProjectionExists(tx, unit);
        const state = (await statesInSnapshot(tx, [unit])).get(unitKeyOf(unit)) as RecommendationUnitState;
        return loadHistoryPage(tx, unit, state.workOrderIds, query.page, query.take);
    });
};

type Cursor = readonly [year: number, month: number, kind: string, key: string];

const compareCursor = (left: Cursor, right: Cursor): number =>
    left[0] - right[0] || left[1] - right[1] || (left[2] < right[2] ? -1 : left[2] > right[2] ? 1 : 0) || (left[3] < right[3] ? -1 : left[3] > right[3] ? 1 : 0);

const cursorOf = (unit: SignOffUnit): Cursor => [unit.year, unit.month, unit.scope, naturalKeyOf(unit)];

const encodeCursor = (cursor: Cursor): string => Buffer.from(JSON.stringify(cursor)).toString("base64url");

/**
 * The keyset position of a cursor. The four elements must name a real unit: a year of 2000 to 2100, a month of 1 to 12, and a
 * `kind` with a `key` that fits it (the planning group code, a Projection id, or DISCONTINUE). The same unit schema as the
 * request bodies checks it, so a cursor that decodes to `[2027,13,"UNKNOWN","bad"]` answers 400 and never reaches the database
 * as a position (H03, C2-R1-F8).
 */
const decodeCursor = (value: string): Cursor => {
    try {
        const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
        if (Array.isArray(parsed) && parsed.length === 4 && typeof parsed[0] === "number" && typeof parsed[1] === "number"
            && typeof parsed[2] === "string" && typeof parsed[3] === "string") {
            // The bound is the PARSED unit (the schema trims `key`), never the raw text: a key with a leading space cannot move the
            // bound before the unit it names (C2-R2-F2).
            const unit = RecommendationUnitSchema.safeParse({ kind: parsed[2], key: parsed[3], month: parsed[1], year: parsed[0] });
            if (unit.success) return [unit.data.year, unit.data.month, unit.data.kind, unit.data.key];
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
    // C2-R1-F8: a cursor that names no unit answers 400 before any database read.
    const after = query.cursor ? decodeCursor(query.cursor) : null;
    // C2-R1-F1, F9: the units, their states (in batches of 1000), and their reads come from one snapshot.
    const ordered = await readOnly(async (tx) => {
        const units = (await enumerateUnits(tx, query.months)).sort((left, right) => compareCursor(cursorOf(left), cursorOf(right)));
        const states = await statesInSnapshot(tx, units);
        const reads = await loadUnitReads(tx, units, states);
        return units.map((unit) => reads.get(unitKeyOf(unit)) as UnitRead);
    });

    const counts = { all: ordered.length, ready: 0, empty: 0, not_ready: 0, done: 0 };
    for (const read of ordered) counts[tabOf(read).toLowerCase() as "ready" | "empty" | "not_ready" | "done"] += 1;

    const filtered = query.filter === "ALL" ? ordered : ordered.filter((read) => tabOf(read) === query.filter);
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
        // BR13: a WO that a PO links keeps its Priority. The read comes after the WO row locks, so a submit that committed counts.
        await assertNotLinkedToPo(tx, orders.filter((order) => order.priority !== body.priority).map((order) => order.id));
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

const StoredSubmitSchema = ResponseRecommendationSubmitSchema.omit({ replayed: true });
type StoredSubmit = Omit<ResponseRecommendationSubmitDTO, "replayed">;

/**
 * POST submit: PPIC signs level 1 of one unit (BR5, BR6, BR12, A23). `runRecommendationAction` runs the check order of
 * flow.md → Replay and idempotency: the key lookup (checks 1 and 2), the locks SUPPLIER_CATEGORY shared and the unit EXCLUSIVE
 * (check 3), the key lookup again (check 4), and the recovery of a stale empty confirmation. Then, under the locks and in one
 * order: the flow (409 RECOMMENDATION_LEGACY_UNIT), the stage (check 5), the id (check 6), the content (check 7: the empty
 * unit, the fingerprint, and the supplier rule with the supplier, item, and WO row locks), and the MAKER row. The first
 * result is stored with the key in the same transaction.
 */
export const submitUnit = async (actor: RequestUser, body: RequestRecommendationSubmitDTO): Promise<RecommendationActionOutcome<StoredSubmit>> => {
    const unit = unitOfQuery(body.unit);
    const seenLifecycleId = body.lifecycle_id?.toLowerCase() ?? null;
    const request = actionRequestKey({
        action: "submit",
        actorId: actor.id,
        idempotencyKey: body.idempotency_key,
        canonicalRequest: { unit: unitRef(unit), fingerprint: body.fingerprint, lifecycle_id: seenLifecycleId },
    });
    return runRecommendationAction<StoredSubmit>(prisma, {
        request,
        lock: { units: [unit], supplierCategory: true, actorEmail: actor.email },
        parse: (stored) => StoredSubmitSchema.parse(stored),
        run: async (tx) => {
            // C3-R1-F2: the Projection row `FOR SHARE` comes after the unit lock and before the item rows of `lockAndCheckSuppliers`.
            await lockProjectionRows(tx, [unit]);
            const state = (await computeRecommendationStates(tx, [unit])).get(unitKeyOf(unit)) as RecommendationUnitState;
            if (state.flow === "LEGACY") {
                throw new ConflictError("Unit ini masih memakai alur lama", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LEGACY_UNIT);
            }
            if (state.approvalStage !== "DRAFT" && state.approvalStage !== "REVISION_REQUIRED") {
                throw new ConflictError(
                    "Unit ini tidak bisa diajukan pada tahap sekarang", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_WRONG_STAGE, { current_stage: state.approvalStage },
                );
            }
            if (seenLifecycleId !== state.lifecycleId) {
                throw new ConflictError("Rekomendasi berubah. Muat ulang, lalu coba lagi.", SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE);
            }
            if (!state.hasPositiveWorkOrder) {
                throw new ValidationError("Unit kosong tidak perlu diajukan", undefined, 422, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_EMPTY);
            }
            if (body.fingerprint !== state.fingerprint) {
                throw new ConflictError("Isi rekomendasi berubah. Muat ulang, lalu coba lagi.", SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE);
            }
            await lockAndCheckSuppliers(tx, state.workOrderIds);
            const signature = await findActiveSignature(tx, actor.id);
            const signerName = await resolveAccountName(tx, actor.id, actor.email);
            const maker = await tx.recommendationSignOff.create({
                data: {
                    scope: unit.scope,
                    month: unit.month,
                    year: unit.year,
                    planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
                    prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
                    role: "MAKER",
                    fingerprint: state.fingerprint,
                    signer_account_id: actor.id,
                    signer_email: actor.email,
                    signer_name: signerName,
                    user_signature_id: signature?.id ?? null,
                },
                select: { id: true },
            });
            return { unit: unitRef(unit), stage: "WAITING_APPROVAL", maker_sign_off_id: maker.id };
        },
    });
};

/** The entries of a request in the order of the unit key: the canonical body of the request hash (flow.md → Replay, S11). */
const byUnitKey = <T extends { unit: SignOffUnit }>(entries: readonly T[]): T[] =>
    [...entries].sort((left, right) => (unitKeyOf(left.unit) < unitKeyOf(right.unit) ? -1 : 1));

const stateOf = (states: ReadonlyMap<string, RecommendationUnitState>, unit: SignOffUnit): RecommendationUnitState =>
    states.get(unitKeyOf(unit)) as RecommendationUnitState;

const StoredRejectSchema = ResponseRecommendationRejectSchema.omit({ replayed: true });
type StoredReject = Omit<ResponseRecommendationRejectDTO, "replayed">;

/** The refusal of one reject entry in the order of flow.md → Replay and idempotency: the flow, the stage (5), the id (6), the content (7). */
const rejectRefusal = (entry: { fingerprint: string; makerId: string }, state: RecommendationUnitState): Refusal | null =>
    flowAndStageRefusal(state, ["WAITING_APPROVAL"])
    ?? (state.maker?.id !== entry.makerId || entry.fingerprint !== state.fingerprint ? staleRefusal() : null);

/**
 * POST reject: Manager SC returns WAITING_APPROVAL units to PPIC (BR13). Lock order of flow.md → Lock order: the unit locks
 * EXCLUSIVE in one set-based query (2); no other lock is needed, because the reject ends the MAKER rows and reads no WO row for
 * a write. `runRecommendationAction` runs the key lookups, the 2000-WO bound of a request of several units under the locks (check
 * 4), and the EMPTY_ENDED recovery. Then, per unit, the flow, the stage, the id of the MAKER row, and the fingerprint now
 * (the fingerprint of the MAKER row does not count, so a unit that changed after level 1 rejects after a reload, AC8b). A request
 * of one unit answers the error of its refusal; a request of several units answers 200 with one result per unit. One
 * set-based update ends all the MAKER rows, with a guard on `ended_at IS NULL`.
 */
export const rejectUnits = async (actor: RequestUser, body: RequestRecommendationRejectDTO): Promise<RecommendationActionOutcome<StoredReject>> => {
    const entries = body.units.map((entry) => ({
        unit: unitOfQuery(entry.unit), fingerprint: entry.fingerprint, makerId: entry.maker_sign_off_id.toLowerCase(),
    }));
    const units = entries.map((entry) => entry.unit);
    const request = actionRequestKey({
        action: "reject",
        actorId: actor.id,
        idempotencyKey: body.idempotency_key,
        canonicalRequest: {
            units: byUnitKey(entries).map((entry) => ({ unit: unitRef(entry.unit), fingerprint: entry.fingerprint, maker_sign_off_id: entry.makerId })),
            reason: body.reason,
        },
    });
    return runRecommendationAction<StoredReject>(prisma, {
        request,
        lock: { units, supplierCategory: false, actorEmail: actor.email },
        parse: (stored) => StoredRejectSchema.parse(stored),
        assertBound: async (tx) => { await loadContentUnderBound(tx, units); },
        run: async (tx) => {
            const labels = await loadUnitLabels(tx, units);
            const states = await computeRecommendationStates(tx, units);
            const refusals = entries.map((entry) => rejectRefusal(entry, stateOf(states, entry.unit)));
            throwIfSingleRefused(refusals);
            const makerIds = entries.filter((_, index) => refusals[index] === null).map((entry) => entry.makerId);
            if (makerIds.length > 0) {
                const ended = await tx.recommendationSignOff.updateManyAndReturn({
                    where: { id: { in: makerIds }, role: "MAKER", ended_at: null },
                    data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REJECTED", end_note: body.reason },
                    select: { id: true },
                });
                if (ended.length !== makerIds.length) throw staleRefusal().error;
            }
            return {
                results: entries.map((entry, index) => actionResultOf(entry.unit, labels.get(unitKeyOf(entry.unit)) as string, "REJECTED", refusals[index] ?? null)),
                rejected_count: makerIds.length,
                skipped_count: entries.length - makerIds.length,
            };
        },
    });
};

const StoredConfirmEmptySchema = ResponseRecommendationConfirmEmptySchema.omit({ replayed: true });
type StoredConfirmEmpty = Omit<ResponseRecommendationConfirmEmptyDTO, "replayed">;

/** The refusal of one confirm empty entry: the flow, the stage (5), the lifecycle id (6), then NOT_EMPTY before the fingerprint (7, AC20f). */
const confirmEmptyRefusal = (entry: { fingerprint: string; lifecycleId: string | null }, state: RecommendationUnitState): Refusal | null =>
    flowAndStageRefusal(state, ["DRAFT", "REVISION_REQUIRED"])
    ?? (entry.lifecycleId !== state.lifecycleId ? staleRefusal()
        : state.hasPositiveWorkOrder ? notEmptyRefusal()
            : entry.fingerprint !== state.fingerprint ? staleRefusal() : null);

/**
 * POST confirm-empty: Manager SC confirms units that hold no WO above 0 (BR14), all in one month. Lock order: the unit locks
 * EXCLUSIVE (2), then the WO rows of the units `FOR UPDATE` in ascending id (7, flow.md → Lock order). The key lookups, the 2000-WO
 * bound, and the EMPTY_ENDED recovery of a stale confirmation come from `runRecommendationAction`. Each accepted unit gets one
 * APPROVER row with `is_empty_confirmation` and the empty fingerprint, written in one statement. It creates no Draft PO. A
 * refused unit in a request of one unit answers its error (422 RECOMMENDATION_NOT_EMPTY, 409 for the stage and the id).
 */
export const confirmEmptyUnits = async (actor: RequestUser, body: RequestRecommendationConfirmEmptyDTO): Promise<RecommendationActionOutcome<StoredConfirmEmpty>> => {
    const entries = body.units.map((entry) => ({
        unit: unitOfQuery(entry.unit), fingerprint: entry.fingerprint, lifecycleId: entry.lifecycle_id?.toLowerCase() ?? null,
    }));
    const units = entries.map((entry) => entry.unit);
    const request = actionRequestKey({
        action: "confirm-empty",
        actorId: actor.id,
        idempotencyKey: body.idempotency_key,
        canonicalRequest: {
            units: byUnitKey(entries).map((entry) => ({ unit: unitRef(entry.unit), fingerprint: entry.fingerprint, lifecycle_id: entry.lifecycleId })),
        },
    });
    // The WO ids come from the content that the bound read under the unit locks: no writer changes them while the locks stand.
    let contents: Awaited<ReturnType<typeof loadContentUnderBound>> | null = null;
    return runRecommendationAction<StoredConfirmEmpty>(prisma, {
        request,
        lock: { units, supplierCategory: false, actorEmail: actor.email },
        parse: (stored) => StoredConfirmEmptySchema.parse(stored),
        assertBound: async (tx) => { contents = await loadContentUnderBound(tx, units); },
        run: async (tx) => {
            // C3-R1-F3: every Projection of the request is locked and checked before the APPROVER rows are written.
            await lockProjectionRows(tx, units);
            const labels = await loadUnitLabels(tx, units);
            await lockWorkOrderRows(tx, [...(contents?.values() ?? [])].flatMap((content) => content.workOrderIds));
            const states = await computeRecommendationStates(tx, units);
            const refusals = entries.map((entry) => confirmEmptyRefusal(entry, stateOf(states, entry.unit)));
            throwIfSingleRefused(refusals);
            const accepted = entries.filter((_, index) => refusals[index] === null);
            if (accepted.length > 0) {
                const signature = await findActiveSignature(tx, actor.id);
                const signerName = await resolveAccountName(tx, actor.id, actor.email);
                await tx.recommendationSignOff.createMany({
                    data: accepted.map(({ unit, fingerprint }) => ({
                        scope: unit.scope,
                        month: unit.month,
                        year: unit.year,
                        planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
                        prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
                        role: "APPROVER" as const,
                        is_empty_confirmation: true,
                        fingerprint,
                        signer_account_id: actor.id,
                        signer_email: actor.email,
                        signer_name: signerName,
                        user_signature_id: signature?.id ?? null,
                    })),
                });
            }
            return {
                results: entries.map((entry, index) => actionResultOf(entry.unit, labels.get(unitKeyOf(entry.unit)) as string, "CONFIRMED_EMPTY", refusals[index] ?? null)),
                confirmed_empty_count: accepted.length,
                skipped_count: entries.length - accepted.length,
            };
        },
    });
};

const StoredReviseSchema = ResponseRecommendationReviseSchema.omit({ replayed: true });
type StoredRevise = Omit<ResponseRecommendationReviseDTO, "replayed">;

/**
 * POST revise: PPIC starts a revision of an APPROVED unit (BR15, BR16). Lock order of flow.md → Lock order, row Revise: the unit
 * lock EXCLUSIVE (2, from `runRecommendationAction`), the supplier rows of the linked POs `FOR SHARE` (3), the PO rows `FOR SHARE`
 * (4), then the WO rows `FOR UPDATE` (7). The checks come after the key lookups, in the order of flow.md → Replay and
 * idempotency: the flow, the stage (5), the APPROVER id (6), then the content (7): every linked PO line must have open quantity 0,
 * read after the PO locks so a receipt or a cancel that committed during the wait counts (a read before the locks would refuse a
 * revise that is allowed now). Then the two sign-off rows end with `REVISED`, the APPROVED WOs go to DRAFT with one `RESET` change
 * row each, and the allocations stay. It creates no sign-off row. It is allowed under act-as (BR19).
 */
export const reviseUnit = async (actor: RequestUser, body: RequestRecommendationReviseDTO): Promise<RecommendationActionOutcome<StoredRevise>> => {
    const unit = unitOfQuery(body.unit);
    const approverId = body.approver_sign_off_id.toLowerCase();
    const request = actionRequestKey({
        action: "revise",
        actorId: actor.id,
        idempotencyKey: body.idempotency_key,
        canonicalRequest: { unit: unitRef(unit), approver_sign_off_id: approverId },
    });
    return runRecommendationAction<StoredRevise>(prisma, {
        request,
        lock: { units: [unit], supplierCategory: false, actorEmail: actor.email },
        parse: (stored) => StoredReviseSchema.parse(stored),
        run: async (tx) => {
            if (unit.scope === "PRODEV") {
                const projection = await tx.prodevProjection.findUnique({ where: { id: unit.projectionId }, select: { id: true } });
                if (!projection) throw new NotFoundError("Projection tidak ditemukan");
            }
            const state = (await computeRecommendationStates(tx, [unit])).get(unitKeyOf(unit)) as RecommendationUnitState;
            const refusal = flowAndStageRefusal(state, ["APPROVED"]);
            if (refusal) throw refusal.error;
            if (state.approver?.id !== approverId || state.maker === null) throw staleRefusal().error;
            const lines = await findLinkedLines(tx, state.workOrderIds);
            await lockLinkedPurchaseOrders(tx, lines);
            await lockWorkOrderRows(tx, state.workOrderIds);
            // BR12: the open-PO refusal ended. The counts read after the PO and WO locks, so a submit that committed first counts (AB6).
            const impact = await countReviseImpact(tx, state.workOrderIds);
            const endedIds = [state.maker.id, state.approver.id];
            const ended = await tx.recommendationSignOff.updateManyAndReturn({
                where: { id: { in: endedIds }, ended_at: null },
                data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REVISED" },
                select: { id: true },
            });
            if (ended.length !== endedIds.length) throw staleRefusal().error;
            const resetCount = await resetApprovedWorkOrders(tx, unit, state.workOrderIds, actor.email);
            return {
                unit: unitRef(unit), stage: "REVISION_REQUIRED", ended_sign_off_ids: endedIds, reset_work_order_count: resetCount,
                linked_work_order_count: impact.linked, draft_adjust_work_order_count: impact.draftAdjust,
            };
        },
    });
};
