import { Prisma, type WarehouseStockRole } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { NotFoundError } from "../../../lib/errors.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import {
    INTEGRATION_WAREHOUSE_OUTLETS_MAX, INTEGRATION_WAREHOUSE_STOCK_ROLE,
    type IntegrationWarehouseStockRoleEnumDTO, type QueryIntegrationWarehousePageDTO, type ResponseIntegrationWarehouseDetailDTO,
    type ResponseIntegrationWarehousePageDTO, type ResponseIntegrationWarehousePageRowDTO,
} from "./warehouse.schema.js";

// Fields both reads share. No id, updated_by, or deleted_at: the wire contract omits them (BR11).
const WAREHOUSE_PAGE_SELECT = {
    slug: true, name: true, type: true, address: true, latitude: true, longitude: true, updated_at: true,
} satisfies Prisma.WarehouseSelect;
const WAREHOUSE_DETAIL_SELECT = {
    ...WAREHOUSE_PAGE_SELECT,
    stock_role: true, created_at: true,
    outlet_supplies: {
        where: { outlet: { deleted_at: null } },
        orderBy: [{ outlet: { name: "asc" } }, { outlet: { slug: "asc" } }],
        take: INTEGRATION_WAREHOUSE_OUTLETS_MAX,
        select: { priority: true, outlet: { select: { slug: true, code: true, name: true, type: true } } },
    },
} satisfies Prisma.WarehouseSelect;
type WarehousePageRow = Prisma.WarehouseGetPayload<{ select: typeof WAREHOUSE_PAGE_SELECT }>;
type WarehouseDetailRow = Prisma.WarehouseGetPayload<{ select: typeof WAREHOUSE_DETAIL_SELECT }>;

// Prisma returns Decimal; the wire carries numbers (same as the ERP warehouse mapper).
const toNumber = (value: Prisma.Decimal | null): number | null => (value === null ? null : Number(value));

const toPageRow = (row: WarehousePageRow): ResponseIntegrationWarehousePageRowDTO => ({
    slug: row.slug, name: row.name, type: row.type, address: row.address,
    latitude: toNumber(row.latitude), longitude: toNumber(row.longitude), updated_at: row.updated_at,
});

// The IN_TRANSIT system Warehouse is not part of the integration contract (ADR 0009): the where clauses
// below never select it, and this guard keeps the type narrow if a row ever slips through.
const toIntegrationRole = (role: WarehouseStockRole): IntegrationWarehouseStockRoleEnumDTO => {
    if (role === "IN_TRANSIT") throw new NotFoundError("Gudang tidak ditemukan");
    return role;
};

const toDetail = (row: WarehouseDetailRow): ResponseIntegrationWarehouseDetailDTO => ({
    ...toPageRow(row),
    stock_role: toIntegrationRole(row.stock_role),
    created_at: row.created_at,
    outlets: row.outlet_supplies.map(({ priority, outlet }) => ({
        slug: outlet.slug, code: outlet.code, name: outlet.name, type: outlet.type, priority,
    })),
});

// Live rows of the two published roles only. Filters combine with AND; type matches membership of the type array.
const pageWhere = (query: QueryIntegrationWarehousePageDTO): Prisma.WarehouseWhereInput => ({
    deleted_at: null,
    stock_role: { in: [...INTEGRATION_WAREHOUSE_STOCK_ROLE] },
    ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
    ...(query.type ? { type: { has: query.type } } : {}),
});

const pageOrder = (query: QueryIntegrationWarehousePageDTO): Prisma.WarehouseOrderByWithRelationInput[] => {
    const sortKeys = { name: "name", created_at: "created_at", updated_at: "updated_at" } as const;
    return [{ [sortKeys[query.sortBy]]: query.sortOrder }, { slug: "asc" }];
};

export const page = async (query: QueryIntegrationWarehousePageDTO): Promise<ResponseIntegrationWarehousePageDTO> => {
    const where = pageWhere(query);
    const orderBy = pageOrder(query);
    const { skip, take } = GetPagination(query.page, query.take);
    // One snapshot, one where value. Count first: an offset past the total skips the row read.
    const { total, rows } = await prisma.$transaction(async (tx) => {
        const total = await tx.warehouse.count({ where });
        const rows = skip < total
            ? await tx.warehouse.findMany({ where, orderBy, skip, take, select: WAREHOUSE_PAGE_SELECT })
            : [];
        return { total, rows };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items: rows.map(toPageRow), total, page: query.page, take: query.take };
};

// The warehouse and its outlets load in one query: the supplied outlets are a nested select.
export const detail = async (slug: string): Promise<ResponseIntegrationWarehouseDetailDTO> => {
    const row = await prisma.warehouse.findFirst({
        where: { slug, deleted_at: null, stock_role: { in: [...INTEGRATION_WAREHOUSE_STOCK_ROLE] } },
        select: WAREHOUSE_DETAIL_SELECT,
    });
    if (!row) throw new NotFoundError("Gudang tidak ditemukan");
    return toDetail(row);
};
