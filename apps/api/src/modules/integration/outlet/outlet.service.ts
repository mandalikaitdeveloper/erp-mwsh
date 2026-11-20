import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { NotFoundError } from "../../../lib/errors.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import {
    INTEGRATION_OUTLET_SUPPLIERS_MAX,
    type QueryIntegrationOutletPageDTO, type ResponseIntegrationOutletDetailDTO,
    type ResponseIntegrationOutletPageDTO, type ResponseIntegrationOutletPageRowDTO,
} from "./outlet.schema.js";

// Live suppliers only, loaded with the outlet rows as a nested select (no per-outlet query, D09).
const SUPPLIERS_SELECT = {
    where: { warehouse: { deleted_at: null } },
    orderBy: [{ priority: "asc" }, { warehouse: { name: "asc" } }, { warehouse: { slug: "asc" } }],
    take: INTEGRATION_OUTLET_SUPPLIERS_MAX,
    select: { priority: true, warehouse: { select: { slug: true, name: true } } },
} satisfies Prisma.Outlet$suppliesArgs;

// Fields both reads share. No id, updated_by, or deleted_at: the wire contract omits them.
const OUTLET_PAGE_SELECT = {
    slug: true, code: true, name: true, type: true, phone: true, updated_at: true,
    supplies: SUPPLIERS_SELECT,
} satisfies Prisma.OutletSelect;
const OUTLET_DETAIL_SELECT = {
    ...OUTLET_PAGE_SELECT,
    address: true, latitude: true, longitude: true, created_at: true,
} satisfies Prisma.OutletSelect;
type OutletPageRow = Prisma.OutletGetPayload<{ select: typeof OUTLET_PAGE_SELECT }>;
type OutletDetailRow = Prisma.OutletGetPayload<{ select: typeof OUTLET_DETAIL_SELECT }>;

// Prisma returns Decimal; the wire carries numbers (same as the ERP outlet mapper).
const toNumber = (value: Prisma.Decimal | null): number | null => (value === null ? null : Number(value));

const toSuppliers = (row: OutletPageRow) =>
    row.supplies.map(({ priority, warehouse }) => ({ slug: warehouse.slug, name: warehouse.name, priority }));

const toPageRow = (row: OutletPageRow): ResponseIntegrationOutletPageRowDTO => ({
    slug: row.slug, code: row.code, name: row.name, type: row.type, phone: row.phone,
    updated_at: row.updated_at, suppliers: toSuppliers(row),
});

const toDetail = (row: OutletDetailRow): ResponseIntegrationOutletDetailDTO => ({
    slug: row.slug, code: row.code, name: row.name, type: row.type, phone: row.phone,
    address: row.address, latitude: toNumber(row.latitude), longitude: toNumber(row.longitude),
    created_at: row.created_at, updated_at: row.updated_at, suppliers: toSuppliers(row),
});

// Live rows only. Filters combine with AND; search matches the name or the code.
const pageWhere = (query: QueryIntegrationOutletPageDTO): Prisma.OutletWhereInput => ({
    deleted_at: null,
    ...(query.search ? {
        OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { code: { contains: query.search, mode: "insensitive" } },
        ],
    } : {}),
    ...(query.type ? { type: query.type } : {}),
});

const pageOrder = (query: QueryIntegrationOutletPageDTO): Prisma.OutletOrderByWithRelationInput[] => {
    const sortKeys = { code: "code", name: "name", type: "type", updated_at: "updated_at" } as const;
    return [{ [sortKeys[query.sortBy]]: query.sortOrder }, { slug: "asc" }];
};

export const page = async (query: QueryIntegrationOutletPageDTO): Promise<ResponseIntegrationOutletPageDTO> => {
    const where = pageWhere(query);
    const orderBy = pageOrder(query);
    const { skip, take } = GetPagination(query.page, query.take);
    // One snapshot, one where value. Count first: an offset past the total skips the row read.
    const { total, rows } = await prisma.$transaction(async (tx) => {
        const total = await tx.outlet.count({ where });
        const rows = skip < total
            ? await tx.outlet.findMany({ where, orderBy, skip, take, select: OUTLET_PAGE_SELECT })
            : [];
        return { total, rows };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items: rows.map(toPageRow), total, page: query.page, take: query.take };
};

// The outlet and its suppliers load in one query. The code match is exact and case-sensitive.
export const detail = async (code: string): Promise<ResponseIntegrationOutletDetailDTO> => {
    const row = await prisma.outlet.findFirst({ where: { code, deleted_at: null }, select: OUTLET_DETAIL_SELECT });
    if (!row) throw new NotFoundError("Outlet tidak ditemukan");
    return toDetail(row);
};
