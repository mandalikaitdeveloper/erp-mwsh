import { Prisma } from "@prisma/client";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { generateUniqueFGSlug } from "../../../../lib/fg-slug.js";
import { getOrCreateRMCategory, getOrCreateUnit } from "../../../../lib/get-or-create.js";
import { lockItems } from "../../../../lib/item-lock.js";
import {
    assertItemSupplierWrite,
    readItemSupplierRows,
    resolveItemSupplierRows,
    supplierAccessOf,
    syncItemSupplierRows,
    type SupplierRowsActor,
} from "../../../../lib/item-supplier-rows.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../lib/locks.js";
import { isPrismaForeignKeyError, isPrismaLockConflictError, isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    QueryGeneralItemDTO,
    RequestGeneralItemDTO,
    RequestGeneralItemStatusDTO,
    RequestGeneralItemSuppliersDTO,
    ResponseGeneralItemDTO,
    ResponseGeneralItemSuppliersDTO,
} from "./general-item.schema.js";

/*
 * Barang Umum (docs/modules/inventory/item-master, plan T26, IM24, IM26, IM27): items with no role row at all.
 * Only this menu creates, edits, and trashes them, with `inventory:item:*` (the route checks the key; IM5 for a
 * general item is that one key). Every writer locks the item (IM4, lib/item-lock.ts) and then re-checks the
 * kind from the database, never from the request (AB16, AB17): a role item answers 404 here, as a general item
 * answers 404 in the FG and RM menus. No writer touches the frozen old tables (IM16).
 */

const NOT_FOUND = "Barang umum tidak ditemukan";
const TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 } as const;

const notFound = (message = NOT_FOUND) => new NotFoundError(message, ITEM_ERROR_CODE.ITEM_NOT_FOUND);
const skuTaken = () => new ConflictError(
    "SKU sudah dipakai barang lain (termasuk barang di Trash atau yang sudah dibersihkan).",
    ITEM_ERROR_CODE.ITEM_SKU_TAKEN,
);

/** A general item has neither role row, active or removed (IM2). */
const GENERAL: Prisma.ItemWhereInput = { fg_detail: null, rm_detail: null };

const ITEM_INCLUDE = { unit: true, category: true } satisfies Prisma.ItemInclude;
type GeneralRow = Prisma.ItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

const mapResponse = (row: GeneralRow): ResponseGeneralItemDTO => ({
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    // IM27: never NEW_LAUNCHING (the writers refuse it; Prodev only creates FG items).
    status: row.status === "DISCONTINUE" ? "DISCONTINUE" : "ACTIVE",
    unit: row.unit?.name ?? null,
    category: row.category ? { slug: row.category.slug, name: row.category.name } : null,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
});

/** A deadlock or a lock timeout aborts the transaction; nothing was written. */
const mapLockConflict = (err: unknown): unknown =>
    isPrismaLockConflictError(err) ? new ConflictError("Data sedang diproses. Coba lagi.") : err;

/** IM1: a SKU conflict on items.sku or on the registry PK answers 409 ITEM_SKU_TAKEN. */
const mapWriteError = (err: unknown): unknown => {
    if (isPrismaUniqueErrorOn(err, "sku")) return skuTaken();
    if (isPrismaUniqueError(err)) return new BadRequestError("Data barang umum sudah digunakan");
    return mapLockConflict(err);
};

const buildWhere = (query: QueryGeneralItemDTO): Prisma.ItemWhereInput => ({
    ...GENERAL,
    deleted_at: query.trash ? { not: null } : null,
    ...(query.status && { status: query.status }),
    ...(query.category_slug && { category: { is: { slug: query.category_slug } } }),
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { sku: { contains: query.search, mode: "insensitive" } },
            { unit: { is: { name: { contains: query.search, mode: "insensitive" } } } },
            { category: { is: { name: { contains: query.search, mode: "insensitive" } } } },
        ],
    }),
});

const buildOrderBy = (query: QueryGeneralItemDTO): Prisma.ItemOrderByWithRelationInput[] => {
    const dir = query.sortOrder;
    switch (query.sortBy) {
        case "sku": return [{ sku: dir }, { slug: "asc" }];
        case "name": return [{ name: dir }, { slug: "asc" }];
        case "created_at": return [{ created_at: dir }, { slug: "asc" }];
        default: return [{ updated_at: dir }, { slug: "asc" }];
    }
};

/** One page and one count: two statements for any page size (D09); the unit and category come in a joined read. */
export const list = async (query: QueryGeneralItemDTO): Promise<PaginatedResponse<ResponseGeneralItemDTO, QueryGeneralItemDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const where = buildWhere(query);
    const [rows, total] = await Promise.all([
        prisma.item.findMany({ where, skip, take, orderBy: buildOrderBy(query), include: ITEM_INCLUDE }),
        prisma.item.count({ where }),
    ]);
    return { items: rows.map(mapResponse), total, page: query.page, take, query };
};

export const detail = async (slug: string): Promise<ResponseGeneralItemDTO> => {
    const row = await prisma.item.findFirst({ where: { ...GENERAL, slug, deleted_at: null }, include: ITEM_INCLUDE });
    if (!row) throw notFound();
    return mapResponse(row);
};

/**
 * Resolves the slug, locks the item (IM4), and checks the state after the lock: a general item (no role row
 * ever) that is live or in Trash as asked. Anything else answers 404 (AB17), also an item that a role add
 * turned into a role item while this request waited (it cannot happen: IM2).
 */
const lockGeneralBySlug = async (
    tx: Prisma.TransactionClient,
    slug: string,
    want: "live" | "trashed",
    message = NOT_FOUND,
): Promise<{ id: string; sku: string; slug: string }> => {
    const found = await tx.item.findUnique({ where: { slug }, select: { id: true } });
    const locked = found ? (await lockItems(tx, [found.id])).get(found.id) : undefined;
    const stateOk = locked !== undefined && (want === "live" ? locked.deleted_at === null : locked.deleted_at !== null);
    const row = stateOk && !locked.fg_role && !locked.rm_role
        ? await tx.item.findFirst({ where: { id: locked.id, ...GENERAL }, select: { id: true, sku: true, slug: true } })
        : null;
    if (!row) throw notFound(message);
    return row;
};

const readFull = (tx: Prisma.TransactionClient, id: string) =>
    tx.item.findUniqueOrThrow({ where: { id }, include: ITEM_INCLUDE });

/** Creates a general item. The SKU is reserved in the registry in the same transaction (IM1, AB2). */
export const create = async (data: RequestGeneralItemDTO, actorEmail: string): Promise<ResponseGeneralItemDTO> => {
    const id = crypto.randomUUID();
    try {
        const row = await prisma.$transaction(async (tx) => {
            // IM1, AB2: the registry PK serializes two creates of one SKU; the second waits and gets P2002.
            await tx.itemSkuRegistry.create({ data: { sku: data.sku, item_id: id } });
            // IM21: the slug skips every item slug and every legacy slug.
            const slug = await generateUniqueFGSlug(tx, data.name);
            const unitId = (await getOrCreateUnit(tx, data.unit)).id;
            const categoryId = data.category ? (await getOrCreateRMCategory(tx, data.category)).id : null;
            await tx.item.create({
                data: {
                    id, sku: data.sku, slug, name: data.name, status: data.status ?? "ACTIVE",
                    category_id: categoryId, unit_id: unitId, is_others: false, updated_by: actorEmail,
                },
            });
            return readFull(tx, id);
        }, TX_OPTIONS);
        return mapResponse(row);
    } catch (err) {
        throw mapWriteError(err);
    }
};

export type GeneralItemUpdate = Partial<Pick<RequestGeneralItemDTO, "sku" | "name" | "unit" | "category">>;

export const update = async (slug: string, data: GeneralItemUpdate, actorEmail: string): Promise<ResponseGeneralItemDTO> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            const locked = await lockGeneralBySlug(tx, slug, "live");
            const unitId = data.unit !== undefined ? (await getOrCreateUnit(tx, data.unit)).id : undefined;
            const categoryId = data.category !== undefined
                ? data.category ? (await getOrCreateRMCategory(tx, data.category)).id : null
                : undefined;
            const skuChange = data.sku !== undefined && data.sku !== locked.sku;
            // IM1: the new SKU is reserved for ever; the old one stays in the registry.
            if (skuChange && data.sku !== undefined) await tx.itemSkuRegistry.create({ data: { sku: data.sku, item_id: locked.id } });
            await tx.item.update({
                where: { id: locked.id },
                data: {
                    ...(skuChange && { sku: data.sku }),
                    ...(data.name !== undefined && { name: data.name }),
                    ...(unitId !== undefined && { unit_id: unitId }),
                    ...(categoryId !== undefined && { category_id: categoryId }),
                    updated_by: actorEmail,
                },
            });
            return readFull(tx, locked.id);
        }, TX_OPTIONS);
        return mapResponse(row);
    } catch (err) {
        throw mapWriteError(err);
    }
};

/** PATCH /status/:slug (IM5: the item write key, checked by the route). ACTIVE or DISCONTINUE only (IM27). */
export const changeStatus = async (slug: string, data: RequestGeneralItemStatusDTO, actorEmail: string): Promise<ResponseGeneralItemDTO> => {
    const row = await prisma.$transaction(async (tx) => {
        const locked = await lockGeneralBySlug(tx, slug, "live");
        await tx.item.update({ where: { id: locked.id }, data: { status: data.status, updated_by: actorEmail } });
        return readFull(tx, locked.id);
    }, TX_OPTIONS).catch((err: unknown) => { throw mapLockConflict(err); });
    return mapResponse(row);
};

export const softDelete = async (slug: string, actorEmail: string): Promise<{ deleted: boolean; sku: string }> => {
    const item = await prisma.$transaction(async (tx) => {
        const locked = await lockGeneralBySlug(tx, slug, "live", "Barang umum tidak ditemukan atau sudah dihapus");
        await tx.item.update({ where: { id: locked.id }, data: { deleted_at: new Date(), updated_by: actorEmail } });
        return locked;
    }, TX_OPTIONS).catch((err: unknown) => { throw mapLockConflict(err); });
    return { deleted: true, sku: item.sku };
};

export const restore = async (slug: string, actorEmail: string): Promise<{ restored: boolean; sku: string }> => {
    const item = await prisma.$transaction(async (tx) => {
        const locked = await lockGeneralBySlug(tx, slug, "trashed", "Barang umum tidak ditemukan atau tidak ada di trash");
        await tx.item.update({ where: { id: locked.id }, data: { deleted_at: null, updated_by: actorEmail } });
        return locked;
    }, TX_OPTIONS).catch((err: unknown) => { throw mapLockConflict(err); });
    return { restored: true, sku: item.sku };
};

/**
 * Clean Trash: deletes each trashed general item without a Restrict reference (a PO line, a supplier price,
 * a movement). A referenced item stays in Trash and counts in `skipped_count` (AC22). The SKU stays in
 * `item_sku_registry` (IM1). A general item never had the FG role, so it needs no catalog tombstone.
 */
export const clean = async (): Promise<{ deleted: number; skipped_count: number }> => {
    const trashed = await prisma.item.findMany({ where: { ...GENERAL, deleted_at: { not: null } }, select: { id: true }, orderBy: { id: "asc" } });
    if (trashed.length === 0) throw new BadRequestError("Tidak ada barang umum yang akan dihapus");
    let deleted = 0;
    let skipped = 0;
    // One bounded transaction per item (data.md "Delete strategy"): a failure rolls back that item only.
    for (const { id } of trashed) {
        try {
            const purged = await prisma.$transaction(async (tx) => {
                const item = (await lockItems(tx, [id])).get(id);
                // Restored while clean waited for the lock: not in this Trash any more.
                if (!item || item.deleted_at === null) return false;
                await tx.item.delete({ where: { id } });
                return true;
            }, { maxWait: 10_000, timeout: 15_000 });
            if (purged) deleted += 1;
        } catch (err) {
            // A Restrict reference keeps the item in Trash; any other failure is logged and skipped, never rethrown.
            if (!isPrismaForeignKeyError(err)) logger.error("general item clean: item skipped after a failure", { item_id: id, error: err instanceof Error ? err.message : String(err) });
            skipped += 1;
        }
    }
    return { deleted, skipped_count: skipped };
};

/** IM26, IM19: the supplier rows of a general item, filtered by the actor's supplier access. */
export const getSuppliers = async (slug: string, actor: SupplierRowsActor): Promise<ResponseGeneralItemSuppliersDTO> => {
    const row = await prisma.item.findFirst({ where: { ...GENERAL, slug, deleted_at: null }, select: { id: true, slug: true } });
    if (!row) throw notFound();
    return { slug: row.slug, suppliers: await readItemSupplierRows(prisma, row.id, supplierAccessOf(actor)) };
};

/** IM26: replaces the supplier rows. Lock order D14: supplier domain lock, suppliers, item, links. */
export const saveSuppliers = async (
    slug: string,
    data: RequestGeneralItemSuppliersDTO,
    actor: SupplierRowsActor,
): Promise<ResponseGeneralItemSuppliersDTO & { sku: string }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // BR18: the preferred link serializes with bulk WO approval, first in the transaction.
            await takeDomainLock(tx, SUPPLIER_CATEGORY);
            const resolved = await resolveItemSupplierRows(tx, data.suppliers, actor);
            const locked = await lockGeneralBySlug(tx, slug, "live");
            await assertItemSupplierWrite(tx, locked.id, resolved, actor);
            await syncItemSupplierRows(tx, locked.id, resolved);
            return { slug: locked.slug, sku: locked.sku, suppliers: await readItemSupplierRows(tx, locked.id, supplierAccessOf(actor)) };
        }, TX_OPTIONS);
    } catch (err) {
        throw mapLockConflict(err);
    }
};
