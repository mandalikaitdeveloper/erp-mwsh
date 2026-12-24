import { Prisma } from "@prisma/client";
import type {
    RecommendationApprovalStageDTO, RecommendationItemRowDTO, RecommendationUnitCauseDTO, RecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { RmPlanningGroupSchema } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { RecommendationApproveEntryDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { chunk } from "../../../../../lib/utils/chunk.js";
import { ValidationError } from "../../../../../lib/errors.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { unitKeyOf, type RecommendationUnitState } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { findApprovalRateSnapshot, workOrderPeriodKey } from "../../../forecast/rm/internal/rm-work-order.shared.js";
import { fetchReservedByWorkOrder } from "../po.service.js";
import type { PlanLine } from "./recommendation-approval.plan.shared.js";

/**
 * The classification of the entries of an approve and of its preview (docs/modules/forecast/recommendation-approval/flow.md
 * → Approve algorithm, steps 2 to 4). The approve (T36, T37) runs the same code under its locks; the preview runs it
 * without locks, so a preview never promises a result. Every read is set-based over the whole request and every `IN` list
 * runs in chunks of 1000 ids (R18, D09). The order of the checks is the stage, then the id, then the content (R34).
 */
export const RECOMMENDATION_MAX_BATCH_WORK_ORDERS = 2000;
const CHUNK = 1000;

export const BATCH_TOO_LARGE_CODE = "RECOMMENDATION_BATCH_TOO_LARGE";

/** The exchange-rate snapshot that an approval locks (`findApprovalRateSnapshot`). */
export type RateSnapshot = { id: string; fetched_at: Date };

/** The entry of a request after the schema parse. */
export type ApproveEntry = RecommendationApproveEntryDTO;

export type SkippedOutcome = {
    type: "SKIPPED";
    cause: RecommendationUnitCauseDTO;
    currentStage: RecommendationApprovalStageDTO | null;
    rows: RecommendationItemRowDTO[];
};

export type ClassifiedEntry = {
    entry: ApproveEntry;
    unit: SignOffUnit;
    outcome:
        | { type: "SIGNED"; /** The WOs above 0 that the approve signs. */ workOrderCount: number; workOrderIds: number[]; lines: PlanLine[] }
        | { type: "EMPTY" }
        | SkippedOutcome;
};

/** The `SignOffUnit` of a body unit. The schema already checked that the key fits the kind. */
export const toSignOffUnit = (unit: RecommendationUnitDTO): SignOffUnit => {
    if (unit.kind === "RM_GROUP") return { scope: "RM_GROUP", group: RmPlanningGroupSchema.parse(unit.key), month: unit.month, year: unit.year };
    if (unit.kind === "PRODEV") return { scope: "PRODEV", projectionId: unit.key, month: unit.month, year: unit.year };
    return { scope: "DISCONTINUE", month: unit.month, year: unit.year };
};

const unitStateOf = (states: ReadonlyMap<string, RecommendationUnitState>, unit: SignOffUnit): RecommendationUnitState => {
    const state = states.get(unitKeyOf(unit));
    if (!state) throw new Error(`No state for the unit ${unitKeyOf(unit)}`);
    return state;
};

/**
 * 422 RECOMMENDATION_BATCH_TOO_LARGE: a request of several units holds at most 2000 WOs over its `SIGNED` and `EMPTY` entries
 * (S15, AC54b). The count is all WO rows of each unit, also WOs of quantity 0. A request of one unit has no bound (A15, AC54).
 */
export const assertBatchWorkOrderBound = (
    entries: readonly ApproveEntry[],
    states: ReadonlyMap<string, RecommendationUnitState>,
): void => {
    if (entries.length <= 1) return;
    const total = entries.reduce((sum, entry) => sum + unitStateOf(states, toSignOffUnit(entry.unit)).workOrderIds.length, 0);
    if (total > RECOMMENDATION_MAX_BATCH_WORK_ORDERS) {
        throw new ValidationError(
            `Terlalu banyak Work Order dalam satu proses (${total}). Maksimal ${RECOMMENDATION_MAX_BATCH_WORK_ORDERS} untuk beberapa unit; proses unit besar satu per satu.`,
            undefined, 422, BATCH_TOO_LARGE_CODE,
        );
    }
};

const skipped = (cause: RecommendationUnitCauseDTO, state: RecommendationUnitState | null = null, rows: RecommendationItemRowDTO[] = []): SkippedOutcome => ({
    type: "SKIPPED", cause, currentStage: state?.flow === "RECOMMENDATION" ? state.approvalStage : null, rows,
});

/** The stage, id, and fingerprint checks of one entry (steps 3.1 to 3.3, then the branch of the kind). Null means "go on to the content checks". */
const classifyByState = (entry: ApproveEntry, state: RecommendationUnitState): SkippedOutcome | { type: "EMPTY" } | null => {
    if (state.flow === "LEGACY") return skipped("LEGACY");
    if (entry.mode === "EMPTY") {
        // The stale empty confirmation reads DRAFT in the stage table, so it passes this check (S1-F5).
        if (state.approvalStage !== "DRAFT" && state.approvalStage !== "REVISION_REQUIRED") return skipped("WRONG_STAGE", state);
        if (entry.lifecycle_id !== state.lifecycleId) return skipped("SIGN_OFF_STALE", state);
        if (state.hasPositiveWorkOrder) return skipped("NOT_EMPTY", state);
        if (entry.fingerprint !== state.fingerprint) return skipped("SIGN_OFF_STALE", state);
        return { type: "EMPTY" };
    }
    const approver = state.approver;
    if (approver && !approver.is_empty_confirmation && approver.maker_sign_off_id === entry.maker_sign_off_id) return skipped("ALREADY_APPROVED", state);
    if (state.approvalStage !== "WAITING_APPROVAL") return skipped("WRONG_STAGE", state);
    if (state.maker?.id !== entry.maker_sign_off_id) return skipped("SIGN_OFF_STALE", state);
    if (entry.fingerprint !== state.fingerprint || state.fingerprint !== state.maker.fingerprint) return skipped("SIGN_OFF_STALE", state);
    return null;
};

type WorkOrderRow = { id: number; item_id: string; month: number; year: number; quantity: Prisma.Decimal; priority: PlanLine["priority"] };
type Link = { supplierId: number; currency: string; minBuy: Prisma.Decimal | null };

/** The period rows that are FINALIZED, keyed by `workOrderPeriodKey`. A plain read: the approve locks the rows in its own step. */
const findFinalizedPeriods = async (
    db: Prisma.TransactionClient,
    periods: ReadonlyArray<{ itemId: string; month: number; year: number }>,
): Promise<Set<string>> => {
    const found = new Set<string>();
    for (const part of chunk(periods, CHUNK)) {
        const rows = await db.$queryRaw<Array<{ item_id: string; month: number; year: number }>>(Prisma.sql`
            SELECT f.item_id, f.month, f.year FROM rm_forecasts f
            JOIN unnest(${part.map((period) => period.itemId)}::text[], ${part.map((period) => period.month)}::int[], ${part.map((period) => period.year)}::int[])
              AS p(item_id, month, year) ON f.item_id = p.item_id AND f.month = p.month AND f.year = p.year
            WHERE f.status = 'FINALIZED'
        `);
        for (const row of rows) found.add(workOrderPeriodKey(row.item_id, row.month, row.year));
    }
    return found;
};

const readInChunks = async <T>(ids: readonly (string | number)[], read: (part: Array<string | number>) => Promise<T[]>): Promise<T[]> =>
    (await Promise.all(chunk(ids, CHUNK).map(read))).flat();

/**
 * Classifies every entry of a request. `states` come from the caller: the snapshot wrapper for the unlocked preview, or the
 * transaction of the approve that holds the unit locks. The content reads (WOs, items, preferred links, finalized periods,
 * the rate snapshot, the reserved quantities) run once for all units that pass the state checks.
 */
export const classifyEntries = async (
    db: Prisma.TransactionClient,
    entries: readonly ApproveEntry[],
    states: ReadonlyMap<string, RecommendationUnitState>,
    /** The approve reads the rate snapshot once and passes it, so the check and the stored rate use one row (T36). Undefined: read it here. */
    options: { snapshot?: RateSnapshot | null } = {},
): Promise<ClassifiedEntry[]> => {
    const classified = entries.map((entry): ClassifiedEntry => {
        const unit = toSignOffUnit(entry.unit);
        const outcome = classifyByState(entry, unitStateOf(states, unit));
        return { entry, unit, outcome: outcome ?? { type: "SIGNED", workOrderCount: 0, workOrderIds: [], lines: [] } };
    });
    // The SIGNED entries that no state check refused: the content checks run on them (steps 3.4 to 3.6).
    const open = classified.filter((item) => item.entry.mode === "SIGNED" && item.outcome.type === "SIGNED");
    if (open.length === 0) return classified;

    const workOrderIds = open.flatMap((item) => unitStateOf(states, item.unit).workOrderIds);
    const workOrders = new Map((await readInChunks(workOrderIds, (part) => db.$queryRaw<WorkOrderRow[]>(Prisma.sql`
        SELECT id, item_id, month, year, quantity, priority::text AS priority FROM rm_work_orders
        WHERE id IN (${Prisma.join(part)}) AND item_id IS NOT NULL AND quantity > 0
    `))).map((row) => [row.id, row]));
    const itemIds = [...new Set([...workOrders.values()].map((row) => row.item_id))];
    const items = new Map((await readInChunks(itemIds, (part) =>
        db.item.findMany({ where: { id: { in: part.map(String) } }, select: { id: true, sku: true, name: true } }))).map((row) => [row.id, row]));
    // An active preferred supplier link of each item (BR5). A deleted supplier never counts. The partial unique index allows
    // one preferred row per item; the count stays a count, so two rows would still be refused.
    const links = new Map<string, Link[]>();
    for (const row of await readInChunks(itemIds, (part) => db.itemSupplier.findMany({
        where: { item_id: { in: part.map(String) }, is_preferred: true, supplier: { deleted_at: null } },
        select: { item_id: true, supplier_id: true, currency: true, min_buy: true },
    }))) {
        links.set(row.item_id, [...(links.get(row.item_id) ?? []), { supplierId: row.supplier_id, currency: row.currency, minBuy: row.min_buy }]);
    }
    const finalized = await findFinalizedPeriods(db, [...workOrders.values()].map((row) => ({ itemId: row.item_id, month: row.month, year: row.year })));
    const needsRate = [...links.values()].some((list) => list.some((link) => link.currency !== "IDR"));
    // One snapshot per request, as the approve locks once (flow.md step 6.1). Null when no valid snapshot exists.
    const snapshot = options.snapshot !== undefined ? options.snapshot : needsRate ? await findApprovalRateSnapshot(db) : null;

    const rowsOf = (itemIdList: Iterable<string>, cause: RecommendationItemRowDTO["cause"]): RecommendationItemRowDTO[] =>
        [...new Set(itemIdList)].flatMap((id) => {
            const item = items.get(id);
            return item ? [{ item_id: item.id, sku: item.sku, name: item.name, cause }] : [];
        }).sort((left, right) => left.sku.localeCompare(right.sku) || left.item_id.localeCompare(right.item_id));

    // Step 3.4 to 3.6 for each open unit, in this order; the first failing check sets the cause.
    const passing: ClassifiedEntry[] = [];
    for (const item of open) {
        const state = unitStateOf(states, item.unit);
        const own = state.workOrderIds.flatMap((id) => { const row = workOrders.get(id); return row ? [row] : []; });
        if (own.some((row) => finalized.has(workOrderPeriodKey(row.item_id, row.month, row.year)))) {
            item.outcome = skipped("RM_PERIOD_FINALIZED", state);
            continue;
        }
        const ownItems = [...new Set(own.map((row) => row.item_id))];
        const noSupplier = ownItems.filter((id) => (links.get(id)?.length ?? 0) === 0);
        const manySuppliers = ownItems.filter((id) => (links.get(id)?.length ?? 0) > 1);
        if (noSupplier.length > 0 || manySuppliers.length > 0) {
            item.outcome = skipped("SUPPLIER_MISSING", state, [...rowsOf(noSupplier, "NO_PREFERRED_SUPPLIER"), ...rowsOf(manySuppliers, "MULTIPLE_PREFERRED_SUPPLIERS")]);
            continue;
        }
        const foreign = ownItems.filter((id) => links.get(id)?.[0]?.currency !== "IDR");
        if (foreign.length > 0 && !snapshot) {
            item.outcome = skipped("RATE_MISSING", state, rowsOf(foreign, "RATE_MISSING"));
            continue;
        }
        passing.push(item);
    }

    // Step 4: the line of a WO is its quantity minus what the non-CANCELLED POs already reserve; a line of 0 or below is not made.
    const passingWorkOrders = passing.flatMap((item) => unitStateOf(states, item.unit).workOrderIds.flatMap((id) => { const row = workOrders.get(id); return row ? [row] : []; }));
    const reserved = new Map<number, Prisma.Decimal>();
    for (const part of chunk(passingWorkOrders.map((row) => row.id), CHUNK)) {
        for (const [id, total] of await fetchReservedByWorkOrder(db, part)) reserved.set(id, total);
    }
    for (const item of passing) {
        const own = unitStateOf(states, item.unit).workOrderIds.flatMap((id) => { const row = workOrders.get(id); return row ? [row] : []; });
        const lines = own.flatMap((row): PlanLine[] => {
            const remaining = row.quantity.minus(reserved.get(row.id) ?? 0);
            const link = links.get(row.item_id)?.[0];
            const info = items.get(row.item_id);
            if (!remaining.gt(0) || !link || !info) return [];
            return [{
                workOrderId: row.id, itemId: row.item_id, sku: info.sku, name: info.name, supplierId: link.supplierId, currency: link.currency,
                priority: row.priority, quantity: remaining, minBuy: link.minBuy, month: row.month, year: row.year,
            }];
        });
        item.outcome = { type: "SIGNED", workOrderCount: own.length, workOrderIds: own.map((row) => row.id), lines };
    }
    return classified;
};
