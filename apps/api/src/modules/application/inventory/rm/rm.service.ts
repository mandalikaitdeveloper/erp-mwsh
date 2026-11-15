import type { RequestRMReportDTO, ResponseRMReportDTO } from "./rm.schema.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { getOrCreateUnit, getOrCreateRMCategory } from "../../../../lib/get-or-create.js";
import { BadRequestError, ForbiddenError, ConflictError } from "../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn, isPrismaForeignKeyError, isPrismaLockConflictError } from "../../../../lib/prisma-errors.js";
import { assertSupplierLinkLimit, resolveSuppliers, syncSuppliers, type ResolvedSuppliers } from "../shared/rm-write.shared.js";
import { removeAnchorGroupItem, type RemovedAnchorGroupItem } from "../shared/rm-trash.shared.js";
import {
    assertFragranceSharedWrite,
    assertRoleKeys,
    hasRoleKeys,
    itemNotFound,
    itemRoles,
    itemSkuLocked,
    itemSkuTaken,
    type ItemActor,
    type ItemRoleFlags,
} from "../shared/item-access.shared.js";
import { resolveItemId, resolveItemIds } from "../shared/item-resolve.shared.js";
import { enqueueItemSheetSync, NO_ROLE } from "../shared/item-sheet.shared.js";
import { writeCatalogTombstones } from "../shared/item-tombstone.shared.js";
import { assertNotOpenProdevMember, findOpenProdevMemberFgIds, prodevOpenFgError } from "../shared/prodev-member.shared.js";
import { lockItems, type LockedItem } from "../../../../lib/item-lock.js";
import { generateUniqueFGSlug } from "../../../../lib/fg-slug.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../lib/locks.js";
import { workbookToCsvBuffer } from "../../../../lib/csv.js";
import { Prisma } from "@prisma/client";
import type { ItemStatus } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    RequestRMDTO,
    ResponseRMDTO,
    QueryRMDTO,
    ResponseRMExportRowsDTO,
} from "./rm.schema.js";
import { DEFAULT_RM_Z_VALUE } from "./rm.schema.js";
import ExcelJS from "exceljs";
import {
    RM_EXPORT_ALL_HEADERS,
    RM_EXPORT_COLUMN_KEYS,
} from "./import/import.schema.js";

/*
 * RM menu on the item master (docs/modules/inventory/item-master, plan T4): the RM menu reads and writes
 * items with an active RM role (`raw_material_details.removed_at IS NULL`). Writers resolve the slug
 * (canonical first, then the RM legacy slug, IM18, IM21), lock the item (IM4, lib/item-lock.ts), then read
 * the roles and check the keys of every active role (IM5), the fragrance guard (IM19), and Prodev (IM12).
 * No writer touches the frozen old tables (IM16).
 */

const NOT_FOUND = "Raw material tidak ditemukan";

/**
 * The old raw_materials include. Only `rm/sheet/sheet.service.ts` (plan T6) still reads raw_materials with
 * it; T6 moves the sheet to items and removes this export (N1: keep an export until its last importer moves).
 */
export const RM_INCLUDE = {
    unit: true,
    raw_mat_category: true,
    supplier_materials: { include: { supplier: true } },
    forecast_param: true,
    paired_fg: { select: { code: true, name: true, deleted_at: true } },
} as const;

export const RM_ITEM_INCLUDE = {
    unit: true,
    category: true,
    supplier_materials: { include: { supplier: true } },
    rm_detail: { include: { forecast_param: true } },
    fg_detail: { select: { removed_at: true } },
} satisfies Prisma.ItemInclude;

export type RMWithRelations = Prisma.ItemGetPayload<{ include: typeof RM_ITEM_INCLUDE }>;

export type SupplierReadAccess = { general: boolean; fragrance: boolean };
const unrestrictedSupplierAccess: SupplierReadAccess = { general: true, fragrance: true };
const canReadSupplier = (isFragrance: boolean, access: SupplierReadAccess): boolean => isFragrance ? access.fragrance : access.general;
const supplierAccessOf = (actor: ItemActor): SupplierReadAccess => ({
    general: actor.can(PERMISSIONS.supplier.read),
    fragrance: actor.can(PERMISSIONS.supplier.fragranceRead),
});

/** IM19: an item with a stored fragrance link, or a body that links a fragrance supplier, needs fragrance access. */
const assertFragranceMaterialWrite = async (tx: Prisma.TransactionClient, itemId: string | undefined, suppliers: RequestRMDTO["suppliers"], actor: ItemActor): Promise<void> => {
    if (actor.can(PERMISSIONS.supplier.fragranceRead)) return;
    const slugs = suppliers?.flatMap(item => item.supplier_slug ? [item.supplier_slug] : []) ?? [];
    const linked = itemId ? await tx.supplierMaterial.count({ where: { raw_material_id: itemId, supplier: { is_fragrance: true } } }) : 0;
    const incoming = slugs.length ? await tx.supplier.count({ where: { slug: { in: slugs }, is_fragrance: true } }) : 0;
    if (linked || incoming) throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
};
type ReportAccess = { includeForecast: boolean; supplierAccess?: SupplierReadAccess };

const roleFlagsOf = (item: Pick<RMWithRelations, "fg_detail" | "rm_detail">): ItemRoleFlags => ({
    fg_role: item.fg_detail !== null && item.fg_detail.removed_at === null,
    rm_role: item.rm_detail !== null && item.rm_detail.removed_at === null,
});

export const mapResponse = (row: RMWithRelations, access: SupplierReadAccess = unrestrictedSupplierAccess): ResponseRMDTO => ({
    slug:             row.slug,
    sku:              row.sku,
    name:             row.name,
    status:           row.status,
    roles:            itemRoles(roleFlagsOf(row)),
    min_stock:        row.rm_detail?.min_stock != null ? Number(row.rm_detail.min_stock) : null,
    unit:             row.unit?.name ?? null,
    raw_mat_category: row.category
        ? { slug: row.category.slug, name: row.category.name }
        : null,
    can_edit: access.fragrance || !row.supplier_materials.some(sm => sm.supplier.is_fragrance),
    suppliers: row.supplier_materials.filter(sm => canReadSupplier(sm.supplier.is_fragrance, access)).map((sm) => ({
        supplier_slug:     sm.supplier.slug,
        supplier_name:     sm.supplier.name,
        supplier_country:  sm.supplier.country,
        supplier_source:   sm.supplier.source,
        supplier_currency: sm.supplier.currency,
        currency:          sm.currency,
        unit_price:        Number(sm.unit_price),
        min_buy:           sm.min_buy != null ? Number(sm.min_buy) : null,
        lead_time:         sm.lead_time,
        is_preferred:      sm.is_preferred,
    })),
    is_others: row.is_others,
    z_value: row.rm_detail?.forecast_param?.z_value != null ? Number(row.rm_detail.forecast_param.z_value) : DEFAULT_RM_Z_VALUE,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
});

const supplierScope = (access: SupplierReadAccess): Prisma.SupplierWhereInput[] => [
    ...(access.general ? [{ is_fragrance: false }] : []),
    ...(access.fragrance ? [{ is_fragrance: true }] : []),
];

export const buildRMWhere = (query: QueryRMDTO, access: SupplierReadAccess = unrestrictedSupplierAccess): Prisma.ItemWhereInput => ({
    rm_detail: { is: { removed_at: null } },
    // An exact SKU also finds an RM in Trash.
    ...(query.sku === undefined ? { deleted_at: query.trash ? { not: null } : null } : { sku: query.sku }),
    ...(query.status && { status: query.status }),
    ...(typeof query.is_others === "boolean" ? { is_others: query.is_others } : {}),
    ...(query.category_slug && { category: { is: { slug: query.category_slug } } }),
    ...(query.unit_slug     && { unit: { is: { slug: query.unit_slug } } }),
    ...(query.supplier_slug && { supplier_materials: { some: { supplier: { slug: query.supplier_slug, OR: supplierScope(access) } } } }),
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { sku:  { contains: query.search, mode: "insensitive" } },
            { unit: { is: { name: { contains: query.search, mode: "insensitive" } } } },
            { category: { is: { name: { contains: query.search, mode: "insensitive" } } } },
            { supplier_materials: { some: { supplier: { name: { contains: query.search, mode: "insensitive" }, OR: supplierScope(access) } } } },
        ],
    }),
});

export const buildRMOrderBy = (query: QueryRMDTO): Prisma.ItemOrderByWithRelationInput[] => {
    const dir = query.sortOrder ?? "desc";
    switch (query.sortBy) {
        case "category":   return [{ category: { name: dir } }, { slug: "asc" }];
        case "sku":        return [{ sku: dir }, { slug: "asc" }];
        case "name":       return [{ name: dir }, { slug: "asc" }];
        case "created_at": return [{ created_at: dir }, { slug: "asc" }];
        default:           return [{ updated_at: dir }, { slug: "asc" }];
    }
};

export const list = async (
    query: QueryRMDTO,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<PaginatedResponse<ResponseRMDTO, QueryRMDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const where   = buildRMWhere(query, access);
    const orderBy = buildRMOrderBy(query);

    const [items, total] = await Promise.all([
        prisma.item.findMany({ where, skip, take, orderBy, include: RM_ITEM_INCLUDE }),
        prisma.item.count({ where }),
    ]);

    return {
        items: items.map(row => mapResponse(row, access)),
        total,
        page:  Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string, access: SupplierReadAccess = unrestrictedSupplierAccess): Promise<ResponseRMDTO> => {
    const id = await resolveItemId(prisma, slug, "RM");
    const item = id
        ? await prisma.item.findFirst({
              where: { id, deleted_at: null, rm_detail: { is: { removed_at: null } } },
              include: RM_ITEM_INCLUDE,
          })
        : null;
    if (!item) throw itemNotFound(NOT_FOUND);
    return mapResponse(item, access);
};

/** A deadlock or a lock timeout aborts the transaction; nothing was written. */
const mapLockConflict = (err: unknown): unknown =>
    isPrismaLockConflictError(err) ? new ConflictError("Data sedang diproses. Coba lagi.") : err;

/** IM1: a SKU conflict on items.sku or on the registry PK answers 409 ITEM_SKU_TAKEN. */
const mapWriteError = (err: unknown): unknown => {
    if (isPrismaUniqueErrorOn(err, "sku")) return itemSkuTaken();
    if (isPrismaUniqueError(err)) return new BadRequestError("Data raw material sudah digunakan");
    return mapLockConflict(err);
};

const isLiveRM = (item: LockedItem | undefined): item is LockedItem =>
    item !== undefined && item.deleted_at === null && item.rm_role;

/** Resolves the slug in the RM menu and locks the item (IM4). Returns the locked item or throws 404. */
const lockRMBySlug = async (
    tx: Prisma.TransactionClient,
    slug: string,
    want: "live" | "trashed",
    message = NOT_FOUND,
): Promise<LockedItem> => {
    const id = await resolveItemId(tx, slug, "RM");
    const item = id ? (await lockItems(tx, [id])).get(id) : undefined;
    const ok = item !== undefined && item.rm_role && (want === "live" ? item.deleted_at === null : item.deleted_at !== null);
    if (!ok) throw itemNotFound(message);
    return item;
};

const readFull = (tx: Prisma.TransactionClient, id: string) =>
    tx.item.findUniqueOrThrow({ where: { id }, include: RM_ITEM_INCLUDE });

/** Creates an item with the RM role (create form). The SKU is reserved in the registry in the same transaction (IM1). */
export const create = async (data: RequestRMDTO, actor: ItemActor): Promise<ResponseRMDTO> => {
    const id = crypto.randomUUID();
    try {
        const rm = await prisma.$transaction(async (tx) => {
            // BR18: the supplier list sets the preferred link, so it serializes with bulk WO approval first.
            if (data.suppliers?.length) await takeDomainLock(tx, SUPPLIER_CATEGORY);
            await assertFragranceMaterialWrite(tx, undefined, data.suppliers, actor);
            // IM1, AB2: the registry PK serializes two creates of one SKU; the second waits and gets P2002.
            await tx.itemSkuRegistry.create({ data: { sku: data.sku, item_id: id } });
            // IM21: the slug skips every item slug and every legacy slug.
            const slug   = await generateUniqueFGSlug(tx, data.name);
            const unitId = (await getOrCreateUnit(tx, data.unit)).id;
            const catId  = data.raw_mat_category
                ? (await getOrCreateRMCategory(tx, data.raw_mat_category)).id
                : null;
            // D14: the supplier rows before the item and its links.
            const suppliers = data.suppliers?.length ? await resolveSuppliers(tx, data.suppliers) : undefined;

            await tx.item.create({
                data: {
                    id,
                    sku:         data.sku,
                    slug,
                    name:        data.name,
                    status:      "ACTIVE",
                    category_id: catId,
                    unit_id:     unitId,
                    is_others:   data.is_others ?? false,
                    updated_by:  actor.email,
                },
            });
            await tx.rawMaterialDetail.create({
                data: { item_id: id, min_stock: data.min_stock != null ? Number(data.min_stock) : null },
            });
            if (suppliers) await syncSuppliers(tx, id, suppliers);
            await tx.rawMaterialForecastParam.create({
                data: { rm_id: id, z_value: data.z_value ?? DEFAULT_RM_Z_VALUE },
            });

            return readFull(tx, id);
        }, { maxWait: 5_000, timeout: 15_000 });

        enqueueItemSheetSync(rm, NO_ROLE, roleFlagsOf(rm));
        return mapResponse(rm, supplierAccessOf(actor));
    } catch (err) {
        throw mapWriteError(err);
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestRMDTO>,
    actor: ItemActor,
): Promise<ResponseRMDTO> => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            // BR18: before the item row lock, so the global order stays advisory lock → rows.
            if (data.suppliers !== undefined) await takeDomainLock(tx, SUPPLIER_CATEGORY);
            const resolvedId = await resolveItemId(tx, slug, "RM");
            if (!resolvedId) throw itemNotFound(NOT_FOUND);
            // S05: reject before any supplier lookup, inline create, or lock.
            await assertFragranceMaterialWrite(tx, resolvedId, data.suppliers, actor);
            // D14: the supplier rows before the item row, as PO submit locks them.
            const suppliers: ResolvedSuppliers | undefined = data.suppliers !== undefined ? await resolveSuppliers(tx, data.suppliers) : undefined;
            const locked = (await lockItems(tx, [resolvedId])).get(resolvedId);
            if (!isLiveRM(locked)) throw itemNotFound(NOT_FOUND);
            // Again under the item lock: a fragrance link can commit between the first check and the lock.
            await assertFragranceMaterialWrite(tx, locked.id, data.suppliers, actor);
            // rm-supplier-limit BR5: under the item lock, so the stored link count cannot change.
            if (suppliers !== undefined) await assertSupplierLinkLimit(tx, locked.id, suppliers);

            const current = await tx.item.findUniqueOrThrow({
                where: { id: locked.id },
                select: { sku: true, name: true, category_id: true, unit_id: true, fg_detail: { select: { item_id: true } } },
            });
            const skuChange = data.sku !== undefined && data.sku !== current.sku;
            // IM1a: an item with an FG role row, active or removed, keeps its SKU.
            if (skuChange && current.fg_detail !== null) throw itemSkuLocked();

            const unitId = data.unit !== undefined ? (await getOrCreateUnit(tx, data.unit)).id : undefined;
            const catId = data.raw_mat_category !== undefined
                ? data.raw_mat_category
                    ? (await getOrCreateRMCategory(tx, data.raw_mat_category)).id
                    : null
                : undefined;

            // api.md "Permission matrix": a shared field needs the write key of every active role (IM5).
            const sharedChange =
                (data.name !== undefined && data.name !== current.name)
                || (catId !== undefined && catId !== current.category_id)
                || (unitId !== undefined && unitId !== current.unit_id)
                || (data.is_others !== undefined && data.is_others !== locked.is_others);
            if (sharedChange) {
                assertRoleKeys(locked, actor, "write");
                await assertFragranceSharedWrite(tx, [locked.id], actor);
            }
            if (data.is_others !== undefined && data.is_others !== locked.is_others) await assertNotOpenProdevMember(tx, locked.id);

            // IM1: the new SKU is reserved for ever; the old one stays in the registry.
            if (skuChange && data.sku !== undefined) await tx.itemSkuRegistry.create({ data: { sku: data.sku, item_id: locked.id } });
            await tx.item.update({
                where: { id: locked.id },
                data: {
                    ...(skuChange && { sku: data.sku }),
                    ...(data.name      !== undefined && { name: data.name }),
                    ...(unitId         !== undefined && { unit_id: unitId }),
                    ...(catId          !== undefined && { category_id: catId }),
                    ...(data.is_others !== undefined && { is_others: data.is_others }),
                    updated_by: actor.email,
                },
            });
            if (data.min_stock !== undefined) {
                await tx.rawMaterialDetail.update({
                    where: { item_id: locked.id },
                    data: { min_stock: data.min_stock != null ? Number(data.min_stock) : null },
                });
            }
            if (suppliers !== undefined) await syncSuppliers(tx, locked.id, suppliers);
            if (data.z_value !== undefined) {
                const zValue = data.z_value ?? DEFAULT_RM_Z_VALUE;
                await tx.rawMaterialForecastParam.upsert({
                    where: { rm_id: locked.id },
                    update: { z_value: zValue },
                    create: { rm_id: locked.id, z_value: zValue },
                });
            }

            return { full: await readFull(tx, locked.id), before: locked };
        }, { maxWait: 5_000, timeout: 15_000 });

        enqueueItemSheetSync(result.full, result.before, roleFlagsOf(result.full));
        return mapResponse(result.full, supplierAccessOf(actor));
    } catch (err) {
        throw mapWriteError(err);
    }
};

/** PATCH /status/:slug: the status needs the write key of every active role (IM5), fragrance (IM19), Prodev (IM12). */
export const changeStatus = async (slug: string, status: ItemStatus, actor: ItemActor): Promise<ResponseRMDTO> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockRMBySlug(tx, slug, "live");
        if (locked.status !== status) {
            assertRoleKeys(locked, actor, "write");
            await assertFragranceSharedWrite(tx, [locked.id], actor);
            await assertNotOpenProdevMember(tx, locked.id);
            await tx.item.update({ where: { id: locked.id }, data: { status, updated_by: actor.email } });
        }
        return { full: await readFull(tx, locked.id), before: locked };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(result.full, result.before, roleFlagsOf(result.full));
    return mapResponse(result.full, supplierAccessOf(actor));
};

export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actor: ItemActor,
): Promise<{ affected: number }> => {
    if (slugs.length === 0) return { affected: 0 };
    const { live, count, labels } = await prisma.$transaction(async (tx) => {
        const ids = await resolveItemIds(tx, slugs, "RM");
        const locked = await lockItems(tx, [...ids.values()]);
        const live = [...locked.values()].filter(isLiveRM);
        const changing = live.filter((item) => item.is_others !== isOthers);
        // is_others is a shared field: keys of every active role (IM5), fragrance (IM19), Prodev (IM12).
        for (const item of changing) assertRoleKeys(item, actor, "write");
        await assertFragranceSharedWrite(tx, changing.map((item) => item.id), actor);
        if ((await findOpenProdevMemberFgIds(tx, changing.map((item) => item.id))).size > 0) throw prodevOpenFgError();
        const result = await tx.item.updateMany({
            where: { id: { in: live.map((item) => item.id) } },
            data: { is_others: isOthers, updated_by: actor.email },
        });
        const labels = new Map((await tx.item.findMany({ where: { id: { in: live.map((item) => item.id) } }, select: { id: true, slug: true } }))
            .map((row) => [row.id, row.slug]));
        return { live, count: result.count, labels };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    for (const item of live) enqueueItemSheetSync({ id: item.id, slug: labels.get(item.id) ?? "" }, item, item);
    return { affected: count };
};

export type RMSoftDeleteResult = { deleted: boolean; sku: string; removed_anchor_group_item: RemovedAnchorGroupItem | null };

/** Trash moves the item out of every menu (IM5): it needs the delete key of every active role. */
export const softDelete = async (slug: string, actor: ItemActor): Promise<RMSoftDeleteResult> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockRMBySlug(tx, slug, "live", "Raw material tidak ditemukan atau sudah dihapus");
        assertRoleKeys(locked, actor, "delete");
        await assertNotOpenProdevMember(tx, locked.id);
        const item = await tx.item.update({
            where: { id: locked.id },
            data: { deleted_at: new Date(), updated_by: actor.email },
            select: { id: true, sku: true, slug: true },
        });
        // Anchor group BR18: a trashed item with the RM role leaves its group.
        const removed = await removeAnchorGroupItem(tx, locked.id);
        return { item, before: locked, removed };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(result.item, result.before, NO_ROLE);
    return { deleted: true, sku: result.item.sku, removed_anchor_group_item: result.removed };
};

/** Restore needs the delete key of every active role, as Trash (IM5; the route key is inventory:rm:delete). */
export const restore = async (slug: string, actor: ItemActor): Promise<{ restored: boolean }> => {
    const full = await prisma.$transaction(async (tx) => {
        const locked = await lockRMBySlug(tx, slug, "trashed", "Raw material tidak ditemukan atau tidak ada di trash");
        assertRoleKeys(locked, actor, "delete");
        await tx.item.update({ where: { id: locked.id }, data: { deleted_at: null, updated_by: actor.email } });
        return readFull(tx, locked.id);
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(full, NO_ROLE, roleFlagsOf(full));
    return { restored: true };
};

/**
 * Deletes one trashed item under a savepoint (data.md "Delete strategy"): the catalog tombstone of an item
 * that ever had the FG role (IM22), the role rows (their configuration children cascade), then the item
 * (legacy refs cascade). The SKU stays in item_sku_registry (IM1). Returns false on a Restrict reference.
 */
const purgeTrashedItem = async (tx: Prisma.TransactionClient, id: string): Promise<boolean> => {
    await tx.$executeRaw`SAVEPOINT rm_clean_item`;
    try {
        await writeCatalogTombstones(tx, [id]);
        await tx.finishGoodDetail.deleteMany({ where: { item_id: id } });
        await tx.rawMaterialDetail.deleteMany({ where: { item_id: id } });
        await tx.item.delete({ where: { id } });
        await tx.$executeRaw`RELEASE SAVEPOINT rm_clean_item`;
        return true;
    } catch (err) {
        if (!isPrismaForeignKeyError(err)) throw err;
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT rm_clean_item`;
        return false;
    }
};

export const forceDelete = async (slug: string, actor: ItemActor): Promise<{ deleted: boolean; sku: string }> => {
    const result = await prisma.$transaction(async (tx) => {
        const id = await resolveItemId(tx, slug, "RM");
        const locked = id ? (await lockItems(tx, [id])).get(id) : undefined;
        if (!locked || !locked.rm_role) throw itemNotFound(NOT_FOUND);
        if (locked.deleted_at === null) throw new BadRequestError("Pindahkan ke trash dulu sebelum hapus permanen");
        assertRoleKeys(locked, actor, "delete");
        const item = await tx.item.findUniqueOrThrow({ where: { id: locked.id }, select: { id: true, sku: true, slug: true } });
        if (!(await purgeTrashedItem(tx, locked.id))) {
            throw new ConflictError("Raw material masih memiliki data yang direferensikan dan tidak dapat dihapus permanen.", "RM_DELETE_RESTRICTED");
        }
        return { item, before: locked };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(result.item, result.before, NO_ROLE);
    return { deleted: true, sku: result.item.sku };
};

/**
 * Clean Trash: deletes each trashed RM item without a Restrict reference. A referenced item, or an item whose
 * other role key the actor lacks (IM5), stays in Trash and counts in `skipped_count`.
 */
export const clean = async (actor: ItemActor): Promise<{ deleted: number; skipped_count: number }> => {
    const { purged, skipped } = await prisma.$transaction(async (tx) => {
        const trashed = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "i"."id" FROM "items" AS "i"
            JOIN "raw_material_details" AS "d" ON "d"."item_id" = "i"."id" AND "d"."removed_at" IS NULL
            WHERE "i"."deleted_at" IS NOT NULL
            ORDER BY "i"."id"
        `;
        if (trashed.length === 0) throw new BadRequestError("Tidak ada raw material yang akan dihapus");
        const trashedIds = trashed.map((row) => row.id);
        const locked = await lockItems(tx, trashedIds);
        const labels = new Map((await tx.item.findMany({ where: { id: { in: trashedIds } }, select: { id: true, slug: true } }))
            .map((row) => [row.id, row.slug]));
        const purged: Array<{ id: string; slug: string; before: LockedItem }> = [];
        let skipped = 0;
        for (const id of trashedIds) {
            const item = locked.get(id);
            // Restored or role removed while clean waited for the lock: not in this Trash any more.
            if (!item || item.deleted_at === null || !item.rm_role) continue;
            if (!hasRoleKeys(item, actor, "delete") || !(await purgeTrashedItem(tx, id))) {
                skipped += 1;
                continue;
            }
            purged.push({ id, slug: labels.get(id) ?? "", before: item });
        }
        return { purged, skipped };
    }, { maxWait: 10_000, timeout: 60_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    for (const item of purged) enqueueItemSheetSync(item, item.before, NO_ROLE);
    return { deleted: purged.length, skipped_count: skipped };
};

type RatesMap = { USD: number; CNY: number; EUR: number; JPY: number };

const toIdr = (price: number, currency: string, rates: RatesMap): number => {
    if (currency === "IDR") return price;
    const rate = currency in rates ? rates[currency as keyof RatesMap] : null;
    return rate != null ? price * rate : 0;
};

type RMExportRow = Record<string, string | number>;

// The report adds the item status (RM_REPORT_COLUMN_KEYS); the import headers stay the CSV export columns.
const RM_REPORT_HEADERS = { ...RM_EXPORT_ALL_HEADERS, status: "STATUS" } as const;
type RMReportKey = keyof typeof RM_REPORT_HEADERS;

const RM_FORECAST_EXPORT_KEYS = new Set(["zValue"]);

// Shared by exportCsv (CSV download), exportRows (JSON print column picker), and the typed report.
const reportOrderSql = (query: QueryRMDTO): Prisma.Sql => {
    const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    let column = Prisma.sql`"row"."updated_at"`;
    switch (query.sortBy) {
        case "updated_at": column = Prisma.sql`"row"."updated_at"`; break;
        case "created_at": column = Prisma.sql`"row"."created_at"`; break;
        case "name": column = Prisma.sql`"row"."name"`; break;
        case "sku": column = Prisma.sql`"row"."sku"`; break;
        case "category": column = Prisma.sql`"category"."name"`; break;
    }
    return Prisma.sql`${column} ${direction}, "row"."slug" ASC`;
};

const resolveRMExportRows = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: ReportAccess,
    selectedIds?: readonly string[],
    db: Prisma.TransactionClient = prisma,
    defaultKeys: readonly RMReportKey[] = RM_EXPORT_COLUMN_KEYS,
): Promise<{ allowedKeys: RMReportKey[]; rows: RMExportRow[] }> => {
    const where = buildRMWhere(query, options.supplierAccess);
    const batches = selectedIds
        ? Array.from({ length: Math.ceil(selectedIds.length / 1000) }, (_, i) => selectedIds.slice(i * 1000, (i + 1) * 1000))
        : [undefined];
    const scopedWhere = (ids: readonly string[] | undefined): Prisma.ItemWhereInput =>
        ids ? { AND: [where, { slug: { in: [...ids] } }] } : where;
    const totals = await Promise.all(batches.map((ids) => db.item.count({ where: scopedWhere(ids) })));
    const total = totals.reduce((sum, count) => sum + count, 0);
    assertReportSize(total);
    if (selectedIds && total !== selectedIds.length) assertSelectedMembership(selectedIds, []);

    const requestedKeys: RMReportKey[] = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k): k is RMReportKey => Object.hasOwn(RM_REPORT_HEADERS, k))
        : [...defaultKeys];
    const allowedKeys = options.includeForecast
        ? requestedKeys
        : requestedKeys.filter((k) => !RM_FORECAST_EXPORT_KEYS.has(k));

    const orderBy = buildRMOrderBy(query);

    const readItems = (ids: readonly string[] | undefined) => db.item.findMany({
        where: scopedWhere(ids),
        orderBy,
        include: {
            unit:     true,
            category: true,
            supplier_materials: {
                where:   { is_preferred: true },
                include: { supplier: true },
                take:    1,
            },
            rm_detail: { include: { forecast_param: true } },
        },
    });
    let items = (await Promise.all(batches.map(readItems))).flat();
    if (selectedIds) {
        assertSelectedMembership(selectedIds, items.map((row) => row.slug));
        const slugs = items.map((row) => row.slug);
        const ordered = await db.$queryRaw<Array<{ slug: string }>>(Prisma.sql`
            SELECT "row"."slug" FROM "items" AS "row"
            LEFT JOIN "item_categories" AS "category" ON "category"."id" = "row"."category_id"
            WHERE "row"."slug" = ANY(${slugs}::text[])
            ORDER BY ${reportOrderSql(query)}
        `);
        const bySlug = new Map(items.map((row) => [row.slug, row]));
        items = ordered.map(({ slug }) => {
            const row = bySlug.get(slug);
            if (!row) throw new BadRequestError("Data laporan berubah. Refresh dan coba lagi.");
            return row;
        });
    }

    const rows = items.map((rm): RMExportRow => {
        const preferred = rm.supplier_materials.find(item => canReadSupplier(item.supplier.is_fragrance, options.supplierAccess ?? unrestrictedSupplierAccess)) ?? null;
        const zValue = rm.rm_detail?.forecast_param?.z_value;
        return {
            slug:      rm.slug,
            sku:       rm.sku,
            name:      rm.name,
            status:    rm.status,
            category:  rm.category?.name ?? "",
            unit:      rm.unit?.name     ?? "",
            moq:       preferred?.min_buy?.toNumber()   ?? 0,
            minStock:  rm.rm_detail?.min_stock?.toNumber() ?? 0,
            leadTime:  preferred?.lead_time             ?? 0,
            supplier:  preferred?.supplier.code         ?? "",
            price:     preferred?.unit_price.toNumber() ?? 0,
            others: rm.is_others ? "TRUE" : "FALSE",
            zValue:    zValue != null ? zValue.toNumber() : DEFAULT_RM_Z_VALUE,
            currency:  preferred?.currency              ?? "",
            priceIdr:  preferred
                ? toIdr(preferred.unit_price.toNumber(), preferred.currency, rates)
                : 0,
            updatedBy: rm.updated_by ?? "",
        };
    });

    return { allowedKeys, rows };
};

export const exportCsv = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: ReportAccess,
): Promise<Buffer> => {
    const { allowedKeys, rows } = await resolveRMExportRows(query, rates, options);

    const wb    = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Raw Materials");
    sheet.columns = allowedKeys.map((key) => ({
        header: RM_REPORT_HEADERS[key],
        key,
        width: 20,
    }));

    rows.forEach((row) => sheet.addRow(row));

    const csvBuf = await workbookToCsvBuffer(wb);
    const bom    = Buffer.from('﻿', 'utf8');
    return Buffer.concat([bom, csvBuf]);
};

// JSON counterpart of exportCsv for the FE's print-preview column picker — same
// filter/column resolution, no ExcelJS/CSV wrapping.
export const exportRows = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: ReportAccess,
): Promise<ResponseRMExportRowsDTO> => {
    const { allowedKeys, rows } = await resolveRMExportRows(query, rates, options);
    return {
        columns: allowedKeys.map((key) => ({ key, label: RM_REPORT_HEADERS[key] })),
        // Trim rows to allowedKeys: the response never carries a field outside the requested columns.
        rows: rows.map((row) =>
            Object.fromEntries(
                allowedKeys.map((key) => [key, row[key]] as [string, string | number]),
            ),
        ),
    };
};

export const reportRows = async (request: RequestRMReportDTO, rates: RatesMap, options: ReportAccess): Promise<ResponseRMReportDTO> => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const query = { ...request.query, ...(request.columns ? { visibleColumns: request.columns.join(",") } : {}) };
    const { allowedKeys, rows } = await resolveRMExportRows(query, rates, options, request.scope === "SELECTED" ? request.selected_ids : undefined, tx);
    if (allowedKeys.length === 0) throw new BadRequestError("Tidak ada kolom laporan yang diizinkan.");
    return { title: "Raw Materials", columns: allowedKeys.map((key) => ({ key, label: RM_REPORT_HEADERS[key] })), rows: rows.map((row) => Object.fromEntries(allowedKeys.map((key) => [key, row[key] ?? null]))), total: rows.length };
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 });

export const reportCsv = async (request: RequestRMReportDTO, rates: RatesMap, options: ReportAccess): Promise<Buffer> => {
    const report = await reportRows(request, rates, options);
    const escape = (value: string | number | boolean | null): string => {
        const text = value === null ? "" : String(value);
        const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
        return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    };
    const lines = [report.columns.map((column) => escape(column.label)).join(","), ...report.rows.map((row) => report.columns.map((column) => escape(row[column.key] ?? null)).join(","))];
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};
