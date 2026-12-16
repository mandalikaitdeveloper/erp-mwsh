import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { loadLiveStockOfItems } from "../internal/forecast.stock.shared.js";
import { fetchItemOpenPoQuantityMap } from "../rm/internal/rm-open-po.shared.js";
import { computeAnchorNeeds, computeLossRow, sumLoss } from "./discontinue.calc.utils.js";
import {
    ANCHOR_SELECT,
    DISCONTINUE_FG_WHERE,
    effectiveMapOf,
    loadAnchors,
    loadDiscontinueRecipes,
    loadUnitPricesIdr,
    lockDiscontinuePeriod,
    toFgRow,
    type DiscontinueDb,
} from "./discontinue.read.shared.js";
import type {
    QueryDiscontinueFgDTO,
    QueryDiscontinuePeriodDTO,
    RequestDiscontinueAnchorSaveDTO,
    ResponseDiscontinueAnchorResetDTO,
    ResponseDiscontinueFgDTO,
    ResponseDiscontinueLossDTO,
} from "./discontinue.schema.js";

const FG_SELECT = { id: true, sku: true, name: true } satisfies Prisma.ItemSelect;
const fgNotFound = () => new NotFoundError("FG Discontinue tidak ditemukan");

const fgOrderBy = (query: QueryDiscontinueFgDTO): Prisma.ItemOrderByWithRelationInput[] =>
    query.sortBy === "name" ? [{ name: query.order }, { sku: "asc" }] : [{ sku: query.order }];

/** BR1: the Discontinue FG items of one page with their recipe components and the anchor of the month (D09: batched per page). */
export const listFg = async (
    query: QueryDiscontinueFgDTO,
    db: DiscontinueDb = prisma,
): Promise<PaginatedResponse<ResponseDiscontinueFgDTO, QueryDiscontinueFgDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const where: Prisma.ItemWhereInput = {
        ...DISCONTINUE_FG_WHERE,
        ...(query.search
            ? { OR: [{ sku: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }] }
            : {}),
    };
    const [total, fgs] = await Promise.all([
        db.item.count({ where }),
        db.item.findMany({ where, orderBy: fgOrderBy(query), skip, take, select: FG_SELECT }),
    ]);
    const fgIds = fgs.map((fg) => fg.id);
    const [recipes, anchors] = await Promise.all([loadDiscontinueRecipes(db, fgIds), loadAnchors(db, fgIds, query)]);
    return {
        items: fgs.map((fg) => toFgRow(fg, recipes.get(fg.id) ?? [], anchors.get(fg.id) ?? null)),
        total,
        page: query.page,
        take,
        query,
    };
};

/**
 * BR6, BR7: the loss check of one Discontinue FG item for one month. Stock is the live GOOD total of every live Warehouse,
 * QC included (ID2); Open PO is the item Open PO (ID3); the price is the preferred item supplier price (ID4).
 * @throws NotFoundError when the item is unknown, not an FG item, or not a Discontinue FG item (BR1).
 */
export const getLoss = async (
    fgItemId: string,
    period: QueryDiscontinuePeriodDTO,
    db: DiscontinueDb = prisma,
): Promise<ResponseDiscontinueLossDTO> => {
    const fg = await db.item.findFirst({ where: { id: fgItemId, ...DISCONTINUE_FG_WHERE }, select: FG_SELECT });
    if (!fg) throw fgNotFound();
    const [recipes, anchors] = await Promise.all([loadDiscontinueRecipes(db, [fg.id]), loadAnchors(db, [fg.id], period)]);
    const recipe = recipes.get(fg.id) ?? [];
    const anchor = anchors.get(fg.id) ?? null;
    const itemIds = recipe.map((component) => component.item_id);
    const [stock, openPo, prices] = await Promise.all([
        loadLiveStockOfItems(db, itemIds),
        fetchItemOpenPoQuantityMap(db, itemIds),
        loadUnitPricesIdr(db, itemIds),
    ]);
    const needs = computeAnchorNeeds(
        anchor?.anchor_item_id ? { item_id: anchor.anchor_item_id, quantity: anchor.quantity } : null,
        effectiveMapOf(recipe),
    );
    const rows = recipe.map((component) => ({
        item_id: component.item_id,
        sku: component.sku,
        name: component.name,
        item_type: component.item_type,
        uom: component.uom,
        ...computeLossRow({
            stock: stock.get(component.item_id) ?? 0,
            openPo: openPo.get(component.item_id) ?? 0,
            need: needs.needs.get(component.item_id) ?? new Prisma.Decimal(0),
            unitPrice: prices.get(component.item_id) ?? null,
        }),
    }));
    return { rows, ...sumLoss(rows), anchor_valid: needs.valid };
};

/**
 * BR4: upserts the anchor of one Discontinue FG item and month under the month lock (N3). The quantity is in the stock
 * unit of the anchor item. The server computes the equivalent FG (S10).
 * @throws NotFoundError when the item is unknown, not an FG item, or not a Discontinue FG item.
 * @throws BadRequestError when the anchor item is not a counted recipe component with effective quantity > 0.
 */
export const saveAnchor = async (body: RequestDiscontinueAnchorSaveDTO, actorEmail: string): Promise<ResponseDiscontinueFgDTO> =>
    prisma.$transaction(async (tx) => {
        await lockDiscontinuePeriod(tx, body.month, body.year);
        const fg = await tx.item.findFirst({ where: { id: body.fg_item_id, ...DISCONTINUE_FG_WHERE }, select: FG_SELECT });
        if (!fg) throw fgNotFound();
        const recipe = (await loadDiscontinueRecipes(tx, [fg.id])).get(fg.id) ?? [];
        const anchorItem = recipe.find((component) => component.item_id === body.anchor_item_id);
        if (!anchorItem || anchorItem.effective.lte(0)) {
            throw new BadRequestError("Material anchor harus komponen resep FG ini dengan kuantitas resep lebih dari 0", "INVALID_ANCHOR_ITEM");
        }
        const anchor = await tx.discontinueAnchor.upsert({
            where: { item_id_month_year: { item_id: fg.id, month: body.month, year: body.year } },
            create: {
                item_id: fg.id, item_type: "FG", anchor_item_id: anchorItem.item_id, anchor_item_type: anchorItem.item_type,
                month: body.month, year: body.year, quantity: body.quantity, created_by: actorEmail, updated_by: actorEmail,
            },
            update: { anchor_item_id: anchorItem.item_id, anchor_item_type: anchorItem.item_type, quantity: body.quantity, updated_by: actorEmail },
            select: ANCHOR_SELECT,
        });
        return toFgRow(fg, recipe, anchor);
    });

/**
 * Hard-deletes the anchor of one Discontinue FG item and month under the month lock (N3, D2). The item is checked first
 * like in `saveAnchor`, so an RM item, an ACTIVE FG item, or a Trash item id never reaches the delete (S05).
 * @throws NotFoundError when the item is not a Discontinue FG item, or its anchor of the month does not exist.
 */
export const resetAnchor = async (fgItemId: string, period: QueryDiscontinuePeriodDTO): Promise<ResponseDiscontinueAnchorResetDTO> =>
    prisma.$transaction(async (tx) => {
        await lockDiscontinuePeriod(tx, period.month, period.year);
        const fg = await tx.item.findFirst({ where: { id: fgItemId, ...DISCONTINUE_FG_WHERE }, select: { id: true } });
        if (!fg) throw fgNotFound();
        const deleted = await tx.discontinueAnchor.deleteMany({ where: { item_id: fg.id, month: period.month, year: period.year } });
        if (deleted.count === 0) throw new NotFoundError("Anchor tidak ditemukan");
        return { reset: true as const };
    });
