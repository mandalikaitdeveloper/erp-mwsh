import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import { loadOperationalRmStock } from "../../internal/forecast.stock.shared.js";
import { fetchOpenPoQuantityMap } from "../../rm/internal/rm-open-po.shared.js";
import { computeAnchorNeeds, recommendationOf } from "../discontinue.calc.utils.js";
import {
    ANCHOR_SELECT,
    DISCONTINUE_FG_WHERE,
    effectiveMapOf,
    loadDiscontinueRecipes,
    type DiscontinueDb,
} from "../discontinue.read.shared.js";
import type { QueryDiscontinueMaterialDTO, ResponseDiscontinueMaterialDTO } from "./material.schema.js";

type Period = { month: number; year: number };

/** One material row with the ids and exact values the Work Order save needs. */
export type MaterialRow = ResponseDiscontinueMaterialDTO & { rm_id: string; recommendationExact: Prisma.Decimal };

type RmInfo = { rm_slug: string; rm_code: string | null; rm_name: string; uom: string | null };
type NeedEntry = RmInfo & { total: Prisma.Decimal; breakdown: ResponseDiscontinueMaterialDTO["breakdown"] };

const ZERO = new Prisma.Decimal(0);

/**
 * BR8: every material row of one month, unsorted. The needs of every valid anchor of a Discontinue FG are
 * summed per RM; an RM with a Discontinue Work Order of the month is a row even without a need, so the save
 * can remove that DRAFT. Five batched reads whatever the FG and RM counts (N5): anchors, recipes, Work
 * Orders, stock, Open PO. The anchor count is bounded by the Discontinue FG count.
 */
export const loadMaterialRows = async (db: DiscontinueDb, period: Period): Promise<MaterialRow[]> => {
    const anchors = await db.discontinueAnchor.findMany({
        where: { month: period.month, year: period.year, fg: DISCONTINUE_FG_WHERE },
        select: { ...ANCHOR_SELECT, fg: { select: { slug: true, code: true, name: true } } },
        orderBy: { fg: { code: "asc" } },
    });
    const [recipes, workOrders] = await Promise.all([
        loadDiscontinueRecipes(db, anchors.map((anchor) => anchor.fg_id)),
        db.rMWorkOrder.findMany({
            where: { source: "DISCONTINUE", month: period.month, year: period.year },
            select: { id: true, rm_id: true, status: true, quantity: true, version: true, rm: { select: { slug: true, barcode: true, name: true, unit: { select: { name: true } } } } },
        }),
    ]);

    const needs = new Map<string, NeedEntry>();
    for (const anchor of anchors) {
        const recipe = recipes.get(anchor.fg_id) ?? [];
        const result = computeAnchorNeeds({ rm_id: anchor.anchor_rm_id, quantity: anchor.quantity }, effectiveMapOf(recipe));
        if (!result.valid) continue;
        for (const rm of recipe) {
            const need = result.needs.get(rm.rm_id) ?? ZERO;
            if (need.lte(0)) continue;
            const entry = needs.get(rm.rm_id) ?? { rm_slug: rm.rm_slug, rm_code: rm.rm_code, rm_name: rm.rm_name, uom: rm.uom, total: ZERO, breakdown: [] };
            entry.total = entry.total.add(need);
            entry.breakdown.push({ fg_slug: anchor.fg.slug, fg_code: anchor.fg.code, fg_name: anchor.fg.name, need: need.toNumber() });
            needs.set(rm.rm_id, entry);
        }
    }
    const workOrderByRm = new Map(workOrders.map((order) => [order.rm_id, order]));
    for (const order of workOrders) {
        if (needs.has(order.rm_id)) continue;
        needs.set(order.rm_id, { rm_slug: order.rm.slug, rm_code: order.rm.barcode, rm_name: order.rm.name, uom: order.rm.unit?.name ?? null, total: ZERO, breakdown: [] });
    }

    const rmIds = [...needs.keys()];
    const [stock, openPo] = await Promise.all([
        loadOperationalRmStock(db, rmIds, period.month, period.year),
        fetchOpenPoQuantityMap(db, rmIds),
    ]);
    return [...needs].map(([rmId, entry]) => {
        const rmStock = stock.get(rmId) ?? 0;
        const rmOpenPo = openPo.get(rmId) ?? 0;
        const recommendationExact = recommendationOf(entry.total, rmStock, rmOpenPo);
        const order = workOrderByRm.get(rmId);
        return {
            rm_id: rmId,
            rm_slug: entry.rm_slug,
            rm_code: entry.rm_code,
            rm_name: entry.rm_name,
            uom: entry.uom,
            stock: Math.max(0, rmStock),
            open_po: Math.max(0, rmOpenPo),
            total_need: entry.total.toNumber(),
            recommendation: recommendationExact.toNumber(),
            recommendationExact,
            breakdown: entry.breakdown,
            work_order: order ? { id: order.id, status: order.status, quantity: order.quantity.toNumber(), version: order.version } : null,
        };
    });
};

type MaterialFilter = Pick<QueryDiscontinueMaterialDTO, "search" | "sortBy"> & { order?: "asc" | "desc" };

const compareCode = (a: MaterialRow, b: MaterialRow): number => {
    if (a.rm_code === b.rm_code) return 0;
    if (a.rm_code === null) return 1;
    if (b.rm_code === null) return -1;
    return a.rm_code.localeCompare(b.rm_code);
};

/** Search by RM code or name, then a stable sort from the whitelist (D05) with the RM slug as the tie-break. */
export const filterAndSortMaterials = (rows: MaterialRow[], filter: MaterialFilter): MaterialRow[] => {
    const search = filter.search?.toLowerCase();
    const matched = search
        ? rows.filter((row) => row.rm_name.toLowerCase().includes(search) || (row.rm_code?.toLowerCase().includes(search) ?? false))
        : rows;
    const direction = filter.order === "desc" ? -1 : 1;
    const primary = (a: MaterialRow, b: MaterialRow): number => {
        switch (filter.sortBy) {
            case "name": return a.rm_name.localeCompare(b.rm_name);
            case "total_need": return a.total_need - b.total_need;
            case "recommendation": return a.recommendation - b.recommendation;
            default: return compareCode(a, b);
        }
    };
    return [...matched].sort((a, b) => primary(a, b) * direction || a.rm_slug.localeCompare(b.rm_slug));
};

const toResponse = ({ rm_id: _rmId, recommendationExact: _exact, ...row }: MaterialRow): ResponseDiscontinueMaterialDTO => row;

/** BR8: one page of the material view (D5: paged). The month view is built in memory, then paged (N5). */
export const listMaterials = async (
    query: QueryDiscontinueMaterialDTO,
    db: DiscontinueDb = prisma,
): Promise<PaginatedResponse<ResponseDiscontinueMaterialDTO, QueryDiscontinueMaterialDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const rows = filterAndSortMaterials(await loadMaterialRows(db, query), query);
    return { items: rows.slice(skip, skip + take).map(toResponse), total: rows.length, page: query.page, take, query };
};
