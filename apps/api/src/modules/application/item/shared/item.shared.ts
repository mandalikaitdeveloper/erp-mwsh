import type { Prisma } from "@prisma/client";
import type { GENDER, ITEM_TYPE } from "@erp/shared/enums";
import type {
    QueryFgItemDTO,
    RequestCreateFgItemDTO,
    RequestCreateRmItemDTO,
    RequestUpdateFgItemDTO,
    RequestUpdateRmItemDTO,
    ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import type { PaginatedResponse } from "@erp/shared/types";
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { getOrCreateSize, getOrCreateUnit } from "../../../../lib/get-or-create.js";
import { isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { findOrCreateItemCategory } from "../category/category.service.js";

// One service for FG and RM items. The caller passes the type from the route path (BR1);
// no body field ever sets or changes it. Controllers (T8) own the activity log (A04).

export type ItemTypeValue = (typeof ITEM_TYPE)[number];

export type CreateItemInput =
    | { type: "FG"; data: RequestCreateFgItemDTO }
    | { type: "RM"; data: RequestCreateRmItemDTO };

export type UpdateItemInput =
    | { type: "FG"; id: string; data: RequestUpdateFgItemDTO }
    | { type: "RM"; id: string; data: RequestUpdateRmItemDTO };

type TypeColumns = {
    size_id?: number;
    gender?: (typeof GENDER)[number];
    min_stock?: number | null;
    is_others?: boolean;
};

// The FG query holds every list field; the RM query is a subset of it.
export type ItemListQuery = QueryFgItemDTO;

const DEFAULT_TAKE = 25;

export const ITEM_INCLUDE = {
    category: { select: { id: true, slug: true, name: true } },
    unit: { select: { name: true } },
    size: { select: { size: true } },
} satisfies Prisma.ItemInclude;

type ItemRow = Prisma.ItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

export const mapItem = (row: ItemRow): ResponseItemDTO => ({
    id: row.id,
    sku: row.sku,
    type: row.type,
    name: row.name,
    category: row.category,
    unit: row.unit.name,
    status: row.status,
    description: row.description,
    size: row.size?.size ?? null,
    gender: row.gender,
    min_stock: row.min_stock === null ? null : Number(row.min_stock),
    is_others: row.is_others,
    version: row.version,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
});

export const itemNotFound = () => new NotFoundError("Item tidak ditemukan", "NOT_FOUND");

const staleVersion = () =>
    new ConflictError("Item sudah berubah. Muat ulang lalu coba lagi.", "STALE_VERSION");

// BR2: the unique key on `sku` decides, there is no check-then-act (D13). The details
// have the shape of a validation issue, so the form maps the error onto the `sku` field.
const skuTaken = () =>
    new ConflictError("SKU sudah dipakai item lain", "SKU_TAKEN", [
        { code: "custom", path: ["sku"], message: "SKU sudah dipakai item lain" },
    ]);

const rethrowSkuTaken = (error: unknown): never => {
    if (isPrismaUniqueErrorOn(error, "sku")) throw skuTaken();
    throw error;
};

export const buildWhere = (type: ItemTypeValue, query: ItemListQuery): Prisma.ItemWhereInput => {
    const view = query.view ?? "main";
    const and: Prisma.ItemWhereInput[] = [{ type }];
    if (view === "trash") and.push({ deleted_at: { not: null } });
    else {
        and.push({ deleted_at: null });
        if (view === "discontinue") and.push({ status: "DISCONTINUE" });
        else and.push({ status: { not: "DISCONTINUE" } });
    }
    if (query.status) and.push({ status: query.status });
    if (query.category_id !== undefined) and.push({ category_id: Number(query.category_id) });
    if (query.unit_id !== undefined) and.push({ unit_id: Number(query.unit_id) });
    if (query.is_others !== undefined) and.push({ is_others: query.is_others === true || query.is_others === "true" });
    // The route schema of the type decides who may send these two (the RM query refuses them).
    if (query.size !== undefined) and.push({ size: { size: Number(query.size) } });
    if (query.gender) and.push({ gender: query.gender });
    // BR27: one statement; the unit and category names join into the same query (D09).
    if (query.search) {
        const contains = { contains: query.search, mode: "insensitive" } as const;
        and.push({
            OR: [{ sku: contains }, { name: contains }, { unit: { name: contains } }, { category: { name: contains } }],
        });
    }
    return { AND: and };
};

// D05: the sort key is a closed enum. `category` sorts by the category name; the id breaks ties.
export const buildOrderBy = (
    sortBy: ItemListQuery["sortBy"] = "updated_at",
    sortOrder: "asc" | "desc" = "desc",
): Prisma.ItemOrderByWithRelationInput[] => [
    sortBy === "category" ? { category: { name: sortOrder } } : { [sortBy]: sortOrder },
    { id: "asc" },
];

export const listItems = async (
    type: ItemTypeValue,
    query: ItemListQuery,
): Promise<PaginatedResponse<ResponseItemDTO, ItemListQuery>> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? DEFAULT_TAKE));
    const where = buildWhere(type, query);

    const [rows, total] = await Promise.all([
        prisma.item.findMany({
            where,
            include: ITEM_INCLUDE,
            orderBy: buildOrderBy(query.sortBy, query.sortOrder),
            skip,
            take,
        }),
        prisma.item.count({ where }),
    ]);
    return { items: rows.map(mapItem), total, page, take, query };
};

export const getItem = async (type: ItemTypeValue, id: string): Promise<ResponseItemDTO> => {
    const row = await prisma.item.findFirst({
        where: { id, type, deleted_at: null },
        include: ITEM_INCLUDE,
    });
    if (!row) throw itemNotFound();
    return mapItem(row);
};

// Unit and size follow the FG and RM services: a name or number that is not in the master
// list is added (`fg.service.ts:264,272`, `rm.service.ts:152`; `lib/get-or-create.ts`).
const typeColumns = async (
    tx: Prisma.TransactionClient,
    input: CreateItemInput | UpdateItemInput,
): Promise<TypeColumns> => {
    if (input.type === "FG") {
        const size = await getOrCreateSize(tx, input.data.size);
        return { size_id: size.id, gender: input.data.gender, is_others: input.data.is_others ?? false };
    }
    return { min_stock: input.data.min_stock ?? null, is_others: input.data.is_others ?? false };
};

// BR21: two writers that create the same new unit or category at once: the loser hits the unique
// `slug` key and Postgres aborts its transaction. One retry then finds the row the winner made (D13).
const retryOnMasterSlugRace = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
        return await run();
    } catch (error) {
        if (!isPrismaUniqueErrorOn(error, "slug")) throw error;
        return run();
    }
};

export const createItem = async (input: CreateItemInput, actorEmail: string): Promise<ResponseItemDTO> => {
    const { data } = input;
    try {
        return await retryOnMasterSlugRace(() => prisma.$transaction(async (tx) => {
            const category = await findOrCreateItemCategory(tx, data.category);
            const unit = await getOrCreateUnit(tx, data.unit.trim());
            const columns = await typeColumns(tx, input);
            const row = await tx.item.create({
                data: {
                    sku: data.sku,
                    type: input.type,
                    name: data.name,
                    category_id: category.id,
                    unit_id: unit.id,
                    status: data.status ?? "ACTIVE",
                    description: data.description ?? null,
                    ...columns,
                    updated_by: actorEmail,
                },
                include: ITEM_INCLUDE,
            });
            return mapItem(row);
        }));
    } catch (error) {
        return rethrowSkuTaken(error);
    }
};

// D12: one conditional write on (id, type, live, version). `type` is never written (BR1).
export const updateItem = async (input: UpdateItemInput, actorEmail: string): Promise<ResponseItemDTO> => {
    const { id, data } = input;
    try {
        return await prisma.$transaction(async (tx) => {
            const category = await findOrCreateItemCategory(tx, data.category);
            const unit = await getOrCreateUnit(tx, data.unit.trim());
            const columns = await typeColumns(tx, input);
            const { count } = await tx.item.updateMany({
                where: { id, type: input.type, deleted_at: null, version: data.version },
                data: {
                    name: data.name,
                    category_id: category.id,
                    unit_id: unit.id,
                    status: data.status,
                    description: data.description ?? null,
                    ...columns,
                    version: { increment: 1 },
                    updated_by: actorEmail,
                },
            });
            if (count === 0) {
                const current = await tx.item.findUnique({
                    where: { id },
                    select: { type: true, deleted_at: true },
                });
                if (!current || current.type !== input.type || current.deleted_at !== null) throw itemNotFound();
                throw staleVersion();
            }
            const row = await tx.item.findUniqueOrThrow({ where: { id }, include: ITEM_INCLUDE });
            return mapItem(row);
        });
    } catch (error) {
        return rethrowSkuTaken(error);
    }
};
