import { Prisma, type GENDER as Gender } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { catalogFilterWhere, catalogListArgs, nextPage } from "../../../../lib/integration-catalog.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import {
    INTEGRATION_FG_FILTER_OPTIONS_MAX,
    type IntegrationCatalogPage, type QueryIntegrationFGCatalogDTO, type QueryIntegrationFGPageDTO,
    type ResponseIntegrationFGDTO, type ResponseIntegrationFGFilterOptionsDTO, type ResponseIntegrationFGPageDTO,
    type ResponseIntegrationFGPageRowDTO,
} from "./fg.schema.js";

// The FG catalog reads items of type FG (S11 BR1). The SKU is the public `code` and the keyset key.
// Fields both reads share. The page read stops here: no description, no timestamps.
const FG_PAGE_SELECT = {
    sku: true, name: true, gender: true, status: true, is_others: true,
    size: { select: { size: true } },
    category: { select: { name: true } },
    unit: { select: { name: true } },
} satisfies Prisma.ItemSelect;
const FG_SELECT = {
    ...FG_PAGE_SELECT,
    description: true, created_at: true, updated_at: true, deleted_at: true,
} satisfies Prisma.ItemSelect;
type FGRow = Prisma.ItemGetPayload<{ select: typeof FG_SELECT }>;
type FGPageRow = Prisma.ItemGetPayload<{ select: typeof FG_PAGE_SELECT }>;

const FG_ONLY = { type: "FG" } satisfies Prisma.ItemWhereInput;

// items_type_fields_check fills gender (and size) on every FG item; the column type stays nullable for RM.
const fgGender = (row: { sku: string; gender: Gender | null }): Gender => {
    if (row.gender === null) throw new Error(`FG item ${row.sku} has no gender`);
    return row.gender;
};

// category/unit = name, size = angka. An item always has a category and a unit; an RM item never reaches here.
const toDTO = (row: FGRow): ResponseIntegrationFGDTO => ({
    code: row.sku, name: row.name, gender: fgGender(row), status: row.status,
    size: row.size?.size ?? null, category: row.category.name, unit: row.unit.name,
    description: row.description, is_others: row.is_others,
    created_at: row.created_at, updated_at: row.updated_at, deleted_at: row.deleted_at,
});

// The page read returns live rows only, so deleted_at is always null.
const toPageRow = (row: FGPageRow): ResponseIntegrationFGPageRowDTO => ({
    code: row.sku, name: row.name, size: row.size?.size ?? null, unit: row.unit.name,
    gender: fgGender(row), is_others: row.is_others, status: row.status, category: row.category.name,
    deleted_at: null,
});

export const list = async (query: QueryIntegrationFGCatalogDTO): Promise<IntegrationCatalogPage<ResponseIntegrationFGDTO>> => {
    // Diambil sebelum query: watermark consumer tidak boleh melewati data yang belum terbaca (spec §7.6).
    const serverTime = new Date();
    const { mode, where, orderBy, take } = catalogListArgs("sku", query);
    const rows = await prisma.item.findMany({ where: { AND: [FG_ONLY, where] }, orderBy, take, select: FG_SELECT });
    return nextPage("sku", rows, query.take, toDTO, mode, serverTime);
};

// Live FG items only. All filters combine with AND; search reuses the cursor feed's SKU/name predicate.
const pageWhere = (query: QueryIntegrationFGPageDTO): Prisma.ItemWhereInput => ({
    ...FG_ONLY,
    deleted_at: null,
    ...(query.category_slug !== undefined ? { category: { slug: query.category_slug } } : {}),
    ...(query.size !== undefined ? { size: { size: query.size } } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.gender ? { gender: query.gender } : {}),
    ...catalogFilterWhere("sku", { search: query.search }),
});

const PAGE_ORDER: Prisma.ItemOrderByWithRelationInput[] = [{ updated_at: "desc" }, { sku: "asc" }];

export const page = async (query: QueryIntegrationFGPageDTO): Promise<ResponseIntegrationFGPageDTO> => {
    const where = pageWhere(query);
    const { skip, take } = GetPagination(query.page, query.take);
    // One snapshot, one where value. Count first: an offset past the total skips the row read.
    const { total, rows } = await prisma.$transaction(async (tx) => {
        const total = await tx.item.count({ where });
        const rows = skip < total
            ? await tx.item.findMany({ where, orderBy: PAGE_ORDER, skip, take, select: FG_PAGE_SELECT })
            : [];
        return { total, rows };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items: rows.map(toPageRow), total, page: query.page, take: query.take };
};

// Master data, not usage: an option exists even when no item uses it (BR6).
export const filterOptions = async (): Promise<ResponseIntegrationFGFilterOptionsDTO> => {
    const [categories, sizes] = await Promise.all([
        prisma.itemCategory.findMany({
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
