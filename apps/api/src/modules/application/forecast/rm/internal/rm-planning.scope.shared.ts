import { BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import type {
    RmPlanningGroupDTO,
    RmPlanningVisibilityDTO,
    RmWorkOrderReviewDTO,
} from "@erp/shared/forecast/rm/rm-planning.schema";
import { fetchPlannedItems, resolveItemPlanningGroups, type ItemPlanningGroupInfo, type PlannedItem } from "./rm-planning.item-scope.shared.js";
import { needOfMonth, type ItemPlanningNeed } from "./rm-planning.source.shared.js";
import { GENERAL_WORK_ORDER_WHERE } from "./rm-work-order-source.shared.js";
import { loadBufferedItemNeedProduce, type RmForecastBufferContext } from "../buffer/buffer.read.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

type ForecastStatusFilter = "DRAFT" | "FINALIZED" | "ADJUSTED";

/** rm-category-filter BR4: the slugs of `category_slugs`; undefined keeps the filter off (BR1). */
export const splitRmCategorySlugs = (value: string | undefined): string[] | undefined =>
    value ? value.split(",") : undefined;


export type ItemPlanningScopeInput = {
    search?: string;
    /** rm-category-filter BR1: item category slugs; undefined keeps every category. */
    categorySlugs?: readonly string[];
    group?: RmPlanningGroupDTO;
    visibility: RmPlanningVisibilityDTO;
    status?: ForecastStatusFilter;
    workOrderReview?: RmWorkOrderReviewDTO;
    /** recommendation-approval BR2, AC3: keeps the rows whose General WO of the anchor month has this Priority (no WO matches neither). */
    priority?: "PRIORITY" | "NON_PRIORITY";
    sortBy: "sku" | "need_produce" | undefined;
    sortOrder: "asc" | "desc";
    anchor: { month: number; year: number };
    /** The `is_others=true` list and report: only Others items. */
    others?: boolean;
    /** FG-mode need source of the request (`loadItemPlanningSource`): an item without an entry has no need source. */
    needs: ReadonlyMap<string, ItemPlanningNeed>;
    /** RM_ENGINE (FG Forecast inactive) buffer of the request: `sortBy=need_produce` ranks by the buffered need (BA10). */
    buffer?: RmForecastBufferContext;
    skip: number;
    take: number;
    report?: { selected?: readonly string[]; maxRows: number };
};

export type ItemPlanningScope = { items: PlannedItem[]; total: number; groups: Map<string, ItemPlanningGroupInfo> };

const normalized = (value: string): string => value.toLowerCase();

const matchesSearch = (item: PlannedItem, term: string): boolean =>
    normalized(item.name).includes(term) || normalized(item.sku).startsWith(term);

/** Order of the TESTER list (ui.md): RM items (`KA-`) first, then FG items (`KT`), then by SKU. */
const testerRank = (item: PlannedItem): number => (item.type === "RM" ? 0 : 1);

const compareText = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

/**
 * Resolve the item page scope (BR1, BR3, BR10, BR11, BR17). The planned items come from the need source of the request;
 * the filters, the order, and the page apply in memory over that set. Every other read is one batched statement per
 * table (D09), and only a filter that needs a table reads it.
 */
export const fetchItemPlanningScope = async (
    db: ForecastRmReadDb,
    input: ItemPlanningScopeInput,
): Promise<ItemPlanningScope> => {
    const { anchor } = input;
    const needItemIds = new Set(input.needs.keys());
    let items = await fetchPlannedItems(db, { needItemIds });
    if (input.others) items = items.filter((item) => item.is_others);
    if (input.report?.selected) {
        const selected = new Set(input.report.selected);
        items = items.filter((item) => selected.has(item.id));
    }
    if (input.search) {
        const term = normalized(input.search);
        items = items.filter((item) => matchesSearch(item, term));
    }
    if (input.categorySlugs && items.length > 0) {
        const allowed = await db.item.findMany({
            where: { id: { in: items.map((item) => item.id) }, category: { slug: { in: [...input.categorySlugs] } } },
            select: { id: true },
        });
        const allowedIds = new Set(allowed.map((row) => row.id));
        items = items.filter((item) => allowedIds.has(item.id));
    }

    const groups = await resolveItemPlanningGroups(db, items);
    if (input.group) items = items.filter((item) => groups.get(item.id)?.group === input.group);

    const ids = items.map((item) => item.id);
    const period = { month: anchor.month, year: anchor.year };
    if (input.visibility !== "ALL" && ids.length > 0) {
        const hidden = new Set((await db.rMPlanningVisibility.findMany({
            where: { item_id: { in: ids }, ...period },
            select: { item_id: true },
        })).map((row) => row.item_id));
        items = items.filter((item) => hidden.has(item.id) === (input.visibility === "HIDDEN"));
    }
    if (input.status && items.length > 0) {
        const withStatus = new Set((await db.rMForecast.findMany({
            where: { item_id: { in: items.map((item) => item.id) }, ...period, status: input.status },
            select: { item_id: true },
        })).flatMap((row) => (row.item_id === null ? [] : [row.item_id])));
        items = items.filter((item) => withStatus.has(item.id));
    }
    if (input.workOrderReview && items.length > 0) {
        const reviewIds = items.map((item) => item.id);
        const [workOrders, corrections] = await Promise.all([
            db.rMWorkOrder.findMany({ where: { item_id: { in: reviewIds }, ...period, ...GENERAL_WORK_ORDER_WHERE }, select: { item_id: true, status: true } }),
            db.rMRecommendationCorrection.findMany({ where: { item_id: { in: reviewIds }, ...period, quantity: { not: null } }, select: { item_id: true } }),
        ]);
        const woStatus = new Map(workOrders.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row.status] as const])));
        const corrected = new Set(corrections.flatMap((row) => (row.item_id === null ? [] : [row.item_id])));
        items = items.filter((item) => {
            const status = woStatus.get(item.id);
            const hasCorrection = corrected.has(item.id);
            switch (input.workOrderReview) {
                case "EMPTY": return status === undefined && !hasCorrection;
                case "PENDING": return status === "DRAFT" && !hasCorrection;
                case "CORRECTION": return status !== "APPROVED" && hasCorrection;
                case "APPROVED": return status === "APPROVED";
                default: return true;
            }
        });
    }

    if (input.priority && items.length > 0) {
        const withPriority = new Set((await db.rMWorkOrder.findMany({
            where: { item_id: { in: items.map((item) => item.id) }, ...period, ...GENERAL_WORK_ORDER_WHERE, priority: input.priority },
            select: { item_id: true },
        })).flatMap((row) => (row.item_id === null ? [] : [row.item_id])));
        items = items.filter((item) => withPriority.has(item.id));
    }

    const total = items.length;
    if (input.report?.selected && total !== input.report.selected.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
    if (input.report && total > input.report.maxRows) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    if (total === 0) return { items: [], total: 0, groups };

    const direction = input.sortOrder === "asc" ? 1 : -1;
    const sorted = await orderItems(db, items, input, direction);
    const page = input.report ? sorted : sorted.slice(input.skip, input.skip + input.take);
    return { items: page, total, groups };
};

/** The sort key of the Recommendation list; `need_produce` ranks by the effective need of the anchor month. */
const orderItems = async (
    db: ForecastRmReadDb,
    items: PlannedItem[],
    input: ItemPlanningScopeInput,
    direction: 1 | -1,
): Promise<PlannedItem[]> => {
    const bySku = (left: PlannedItem, right: PlannedItem) => compareText(left.sku, right.sku);
    if (input.sortBy === "sku") {
        return [...items].sort((left, right) => (input.group === "TESTER" ? testerRank(left) - testerRank(right) : 0) || direction * bySku(left, right) || compareText(left.id, right.id));
    }
    const needKey = new Map<string, number>();
    if (input.sortBy === "need_produce" || input.group === undefined) {
        const overrides = items.length > 0
            ? await db.rMNeedOverride.findMany({
                where: { item_id: { in: items.map((item) => item.id) }, month: input.anchor.month, year: input.anchor.year },
                select: { item_id: true, quantity: true },
            })
            : [];
        const overrideById = new Map(overrides.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row.quantity.toNumber()] as const])));
        // BA10: the buffered `need_produce` of the anchor month, in SQL (one statement); a row without a buffer keeps the stored need.
        const buffered = input.sortBy === "need_produce" && input.buffer
            ? await loadBufferedItemNeedProduce(db, items.map((item) => item.id), input.anchor, input.buffer)
            : new Map<string, number>();
        for (const item of items) needKey.set(item.id, overrideById.get(item.id) ?? buffered.get(item.id) ?? needOfMonth(input.needs.get(item.id), 0));
    }
    if (input.sortBy === "need_produce") {
        return [...items].sort((left, right) =>
            (input.group === "TESTER" ? testerRank(left) - testerRank(right) : 0)
            || direction * ((needKey.get(left.id) ?? 0) - (needKey.get(right.id) ?? 0))
            || bySku(left, right));
    }
    if (input.group === "TESTER") return [...items].sort((left, right) => testerRank(left) - testerRank(right) || bySku(left, right));
    if (input.group === "FP_IMPORT" || input.group === "FP_LOCAL") {
        return [...items].sort((left, right) => compareText(normalized(left.name), normalized(right.name)) || bySku(left, right));
    }
    // Default (Master RM, FFO): the larger effective need of the anchor month first, then the SKU.
    return [...items].sort((left, right) => ((needKey.get(right.id) ?? 0) - (needKey.get(left.id) ?? 0)) || bySku(left, right));
};
