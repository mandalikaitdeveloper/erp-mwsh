import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { lockItems } from "../../../../lib/item-lock.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { loadOperationalRmStock } from "../internal/forecast.stock.shared.js";
import { fetchOpenPoQuantityMap } from "../rm/internal/rm-open-po.shared.js";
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
    toStoredAnchor,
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

const FG_SELECT = { id: true, slug: true, sku: true, name: true } satisfies Prisma.ItemSelect;
const fgNotFound = () => new NotFoundError("FG Discontinue tidak ditemukan");

/** The wire name of the SKU stays `fg_code` (IM1). */
const fgOf = (item: { id: string; slug: string; sku: string; name: string }) => ({ id: item.id, slug: item.slug, code: item.sku, name: item.name });

const fgOrderBy = (query: QueryDiscontinueFgDTO): Prisma.ItemOrderByWithRelationInput[] =>
    query.sortBy === "name" ? [{ name: query.order }, { sku: "asc" }] : [{ sku: query.order }];

/** BR1: the Discontinue FG of one page with their recipe RMs and the anchor of the month (N5: batched per page). */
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
        items: fgs.map((fg) => toFgRow(fgOf(fg), recipes.get(fg.id) ?? [], anchors.get(fg.id) ?? null)),
        total,
        page: query.page,
        take,
        query,
    };
};

/**
 * BR6, BR7: the loss check of one Discontinue FG for one month. Stock and Open PO are the shared pool (D3).
 * @throws NotFoundError when the FG is not a Discontinue FG (BR1).
 */
export const getLoss = async (
    fgSlug: string,
    period: QueryDiscontinuePeriodDTO,
    db: DiscontinueDb = prisma,
): Promise<ResponseDiscontinueLossDTO> => {
    const fg = await db.item.findFirst({ where: { slug: fgSlug, ...DISCONTINUE_FG_WHERE }, select: FG_SELECT });
    if (!fg) throw fgNotFound();
    const [recipes, anchors] = await Promise.all([loadDiscontinueRecipes(db, [fg.id]), loadAnchors(db, [fg.id], period)]);
    const recipe = recipes.get(fg.id) ?? [];
    const anchor = anchors.get(fg.id) ?? null;
    const rmIds = recipe.map((rm) => rm.rm_id);
    const [stock, openPo, prices] = await Promise.all([
        loadOperationalRmStock(db, rmIds, period.month, period.year),
        fetchOpenPoQuantityMap(db, rmIds),
        loadUnitPricesIdr(db, rmIds),
    ]);
    const needs = computeAnchorNeeds(anchor ? { rm_id: anchor.anchor_rm_id, quantity: anchor.quantity } : null, effectiveMapOf(recipe));
    const rows = recipe.map((rm) => ({
        rm_slug: rm.rm_slug,
        rm_code: rm.rm_code,
        rm_name: rm.rm_name,
        uom: rm.uom,
        ...computeLossRow({
            stock: stock.get(rm.rm_id) ?? 0,
            openPo: openPo.get(rm.rm_id) ?? 0,
            need: needs.needs.get(rm.rm_id) ?? new Prisma.Decimal(0),
            unitPrice: prices.get(rm.rm_id) ?? null,
        }),
    }));
    return { rows, ...sumLoss(rows), anchor_valid: needs.valid };
};

/**
 * BR4: upserts the anchor of one Discontinue FG and month under the month lock (N3).
 * @throws NotFoundError when the FG is not a Discontinue FG.
 * @throws BadRequestError when the anchor RM is not a counted recipe RM with effective quantity > 0.
 */
export const saveAnchor = async (body: RequestDiscontinueAnchorSaveDTO, actorEmail: string): Promise<ResponseDiscontinueFgDTO> =>
    prisma.$transaction(async (tx) => {
        await lockDiscontinuePeriod(tx, body.month, body.year);
        // N3, IM4: the FG and the anchor RM are locked in one statement before their roles and status are judged.
        const [fgRef, rmRef] = await Promise.all([
            tx.item.findUnique({ where: { slug: body.fg_slug }, select: { id: true } }),
            tx.item.findUnique({ where: { slug: body.anchor_rm_slug }, select: { id: true } }),
        ]);
        if (!fgRef) throw fgNotFound();
        await lockItems(tx, rmRef ? [fgRef.id, rmRef.id] : [fgRef.id]);
        const fg = await tx.item.findFirst({ where: { id: fgRef.id, ...DISCONTINUE_FG_WHERE }, select: FG_SELECT });
        if (!fg) throw fgNotFound();
        const recipe = (await loadDiscontinueRecipes(tx, [fg.id])).get(fg.id) ?? [];
        const anchorRm = recipe.find((rm) => rm.rm_slug === body.anchor_rm_slug);
        if (!anchorRm || anchorRm.effective.lte(0)) {
            throw new BadRequestError("RM anchor harus RM resep FG ini dengan kuantitas resep lebih dari 0", "INVALID_ANCHOR_RM");
        }
        const anchor = await tx.discontinueAnchor.upsert({
            where: { fg_id_month_year: { fg_id: fg.id, month: body.month, year: body.year } },
            create: { fg_id: fg.id, month: body.month, year: body.year, anchor_rm_id: anchorRm.rm_id, quantity: body.quantity, created_by: actorEmail, updated_by: actorEmail },
            update: { anchor_rm_id: anchorRm.rm_id, quantity: body.quantity, updated_by: actorEmail },
            select: ANCHOR_SELECT,
        });
        return toFgRow(fgOf(fg), recipe, toStoredAnchor(anchor));
    });

/**
 * Hard-deletes the anchor of one FG and month under the month lock (N3, D2).
 * @throws NotFoundError when the FG or its anchor of the month does not exist.
 */
export const resetAnchor = async (fgSlug: string, period: QueryDiscontinuePeriodDTO): Promise<ResponseDiscontinueAnchorResetDTO> =>
    prisma.$transaction(async (tx) => {
        await lockDiscontinuePeriod(tx, period.month, period.year);
        const deleted = await tx.discontinueAnchor.deleteMany({ where: { fg: { item: { slug: fgSlug } }, month: period.month, year: period.year } });
        if (deleted.count === 0) throw new NotFoundError("Anchor tidak ditemukan");
        return { reset: true as const };
    });
