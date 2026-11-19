import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { catalogFilterWhere, catalogListArgs, nextPage } from "../../../../lib/integration-catalog.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import {
    INTEGRATION_FG_FILTER_OPTIONS_MAX,
    type IntegrationCatalogPage, type QueryIntegrationCatalogDTO, type QueryIntegrationFGPageDTO,
    type ResponseIntegrationFGDTO, type ResponseIntegrationFGFilterOptionsDTO, type ResponseIntegrationFGPageDTO,
    type ResponseIntegrationFGPageRowDTO,
} from "./fg.schema.js";

// Fields both reads share. The page read stops here: no description, no timestamps.
const FG_PAGE_SELECT = {
    slug: true, code: true, name: true, gender: true, status: true, is_others: true,
    size: { select: { size: true } },
    category: { select: { name: true } },
    unit: { select: { name: true } },
} satisfies Prisma.FinishGoodSelect;
const FG_SELECT = {
    ...FG_PAGE_SELECT,
    description: true, created_at: true, updated_at: true, deleted_at: true,
} satisfies Prisma.FinishGoodSelect;
type FGRow = Prisma.FinishGoodGetPayload<{ select: typeof FG_SELECT }>;
type FGPageRow = Prisma.FinishGoodGetPayload<{ select: typeof FG_PAGE_SELECT }>;

// Mengikuti mapper FG yang ada (fg.service.ts: category/unit = name, size = angka).
const toDTO = (row: FGRow): ResponseIntegrationFGDTO => ({
    slug: row.slug, code: row.code, name: row.name, gender: row.gender, status: row.status,
    size: row.size?.size ?? null, category: row.category?.name ?? null, unit: row.unit?.name ?? null,
    description: row.description, is_others: row.is_others,
    created_at: row.created_at, updated_at: row.updated_at, deleted_at: row.deleted_at,
});

// The page read returns live rows only, so deleted_at is always null.
const toPageRow = (row: FGPageRow): ResponseIntegrationFGPageRowDTO => ({
    slug: row.slug, code: row.code, name: row.name, size: row.size?.size ?? null, unit: row.unit?.name ?? null,
    gender: row.gender, is_others: row.is_others, status: row.status, category: row.category?.name ?? null,
    deleted_at: null,
});

export const list = async (query: QueryIntegrationCatalogDTO): Promise<IntegrationCatalogPage<ResponseIntegrationFGDTO>> => {
    // Diambil sebelum query: watermark consumer tidak boleh melewati data yang belum terbaca (spec §7.6).
    const serverTime = new Date();
    const { mode, where, orderBy, take } = catalogListArgs(query);
    const rows = await prisma.finishGood.findMany({ where, orderBy, take, select: FG_SELECT });
    return nextPage(rows, query.take, toDTO, mode, serverTime);
};

// Live rows only. All filters combine with AND; search reuses the cursor feed's code/name predicate.
const pageWhere = (query: QueryIntegrationFGPageDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    ...(query.category_slug !== undefined ? { category: { slug: query.category_slug } } : {}),
    ...(query.size !== undefined ? { size: { size: query.size } } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.gender ? { gender: query.gender } : {}),
    ...catalogFilterWhere({ search: query.search }),
});

const PAGE_ORDER: Prisma.FinishGoodOrderByWithRelationInput[] = [{ updated_at: "desc" }, { slug: "asc" }];

export const page = async (query: QueryIntegrationFGPageDTO): Promise<ResponseIntegrationFGPageDTO> => {
    const where = pageWhere(query);
    const { skip, take } = GetPagination(query.page, query.take);
    // One snapshot, one where value. Count first: an offset past the total skips the row read.
    const { total, rows } = await prisma.$transaction(async (tx) => {
        const total = await tx.finishGood.count({ where });
        const rows = skip < total
            ? await tx.finishGood.findMany({ where, orderBy: PAGE_ORDER, skip, take, select: FG_PAGE_SELECT })
            : [];
        return { total, rows };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items: rows.map(toPageRow), total, page: query.page, take: query.take };
};

// Master data, not usage: an option exists even when no FG uses it.
export const filterOptions = async (): Promise<ResponseIntegrationFGFilterOptionsDTO> => {
    const [categories, sizes] = await Promise.all([
        prisma.finishGoodCategory.findMany({
            select: { slug: true, name: true },
            orderBy: [{ name: "asc" }, { slug: "asc" }],
            take: INTEGRATION_FG_FILTER_OPTIONS_MAX,
        }),
        prisma.finishGoodSize.findMany({
            select: { size: true },
            orderBy: { size: "asc" },
            take: INTEGRATION_FG_FILTER_OPTIONS_MAX,
        }),
    ]);
    return { categories, sizes: sizes.map((row) => row.size) };
};
