import { assignForecastGroup } from "../../shared/fg-group.shared.js";
import type { Prisma } from "@prisma/client";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/inventory/rm/rm.schema";
import prisma from "../../../../../config/prisma.js";
import { AppError, BadRequestError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
    getOrCreateRMCategory,
} from "../../../../../lib/get-or-create.js";
import { generateUniqueFGSlug } from "../../../../../lib/fg-slug.js";
import { lockItems } from "../../../../../lib/item-lock.js";
import { FG_INCLUDE, mapFGResponse } from "../fg.service.js";
import { resolveSuppliers, syncSuppliers } from "../../shared/rm-write.shared.js";
import { assertSupplierLinkAccess, type SupplierLinkAccess } from "../../shared/supplier-resolve.shared.js";
import { resolveItemIds } from "../../shared/item-resolve.shared.js";
import { enqueueItemSheetSync, NO_ROLE } from "../../shared/item-sheet.shared.js";
import { itemSkuTaken } from "../../shared/item-access.shared.js";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
export type { SupplierLinkAccess };
import { enqueueSupplierSheetSync } from "../../../suppliers/sheet/sheet.queue.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../../lib/locks.js";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "./builder.schema.js";

/*
 * FG builder on the item master (plan T6, ui.md "Create dialog"): one transaction creates the FG item,
 * the NEW material items (RM role), and the recipe. Every SKU is reserved in item_sku_registry in the
 * same transaction (IM1). EXISTING materials are locked with the item lock (N3, flow.md#locks step 3:
 * recipe save locks every component) and must have an active RM role. No old table is written (IM16).
 */

const fieldError = (message: string, path: Array<string | number>): ValidationError =>
    new ValidationError(message, [{ path, message }], 400);

const withFieldError = async <T>(path: Array<string | number>, operation: () => Promise<T>): Promise<T> => {
    try {
        return await operation();
    } catch (error) {
        if (error instanceof AppError) throw fieldError(error.message, path);
        if (isPrismaUniqueError(error)) {
            const message = isPrismaUniqueErrorOn(error, "sku")
                ? itemSkuTaken().message
                : "Nama/kode sudah digunakan";
            throw fieldError(message, path);
        }
        throw error;
    }
};

type CreatedRM = { id: string; slug: string };

// The composite wizard can write up to 50 NEW materials + suppliers in one
// atomic transaction. Prisma's default interactive timeout is 5s, which a large
// payload can exceed (P2028 → full rollback of an otherwise valid request).
export const BUILDER_TRANSACTION_OPTIONS = { timeout: 15_000, maxWait: 10_000 } as const;

const unrestrictedSupplierAccess: SupplierLinkAccess = { general: true, fragrance: true };

// An inline entry resolves to an existing supplier by its normalized name
// (getOrCreateSupplier), so its slug goes through the same access check.
const linkedSupplierSlugs = (data: RequestFGBuilderDTO): string[] =>
    (data.recipe?.items ?? []).flatMap((item) => (item.mode === "NEW" ? item.rm.suppliers ?? [] : [])).flatMap((entry) => {
        if (entry.supplier_slug) return [entry.supplier_slug];
        if (entry.supplier) return [normalizeSlug(entry.supplier.name)];
        return [];
    });

type NewMaterial = Extract<NonNullable<RequestFGBuilderDTO["recipe"]>["items"][number], { mode: "NEW" }>["rm"];

/** A NEW material: an item with the RM role, its SKU reserved (IM1), and its forecast parameter row. */
const createMaterialItem = async (tx: Prisma.TransactionClient, rm: NewMaterial, actorEmail: string): Promise<CreatedRM> => {
    const id = crypto.randomUUID();
    await tx.itemSkuRegistry.create({ data: { sku: rm.sku, item_id: id } });
    const slug = await generateUniqueFGSlug(tx, rm.name);
    const unitId = (await getOrCreateUnit(tx, rm.unit)).id;
    const categoryId = rm.raw_mat_category ? (await getOrCreateRMCategory(tx, rm.raw_mat_category)).id : null;
    await tx.item.create({
        data: { id, sku: rm.sku, slug, name: rm.name, status: "ACTIVE", category_id: categoryId, unit_id: unitId, is_others: false, updated_by: actorEmail },
    });
    await tx.rawMaterialDetail.create({ data: { item_id: id, min_stock: rm.min_stock != null ? Number(rm.min_stock) : null } });
    await tx.rawMaterialForecastParam.create({ data: { rm_id: id, z_value: rm.z_value ?? DEFAULT_RM_Z_VALUE } });
    return { id, slug };
};

export const create = async (
    data: RequestFGBuilderDTO,
    actorEmail: string,
    supplierAccess: SupplierLinkAccess = unrestrictedSupplierAccess,
): Promise<ResponseFGBuilderDTO> => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            // BR18: supplier links set the preferred flag and can create suppliers.
            const writesSuppliers = (data.recipe?.items ?? []).some((item) => item.mode === "NEW" && Boolean(item.rm.suppliers?.length));
            if (writesSuppliers) await takeDomainLock(tx, SUPPLIER_CATEGORY);
            await assertSupplierLinkAccess(tx, linkedSupplierSlugs(data), supplierAccess);

            // --- 1. FG item --------------------------------------------------
            const fgId = crypto.randomUUID();
            await withFieldError(["fg", "sku"], () => tx.itemSkuRegistry.create({ data: { sku: data.fg.sku, item_id: fgId } }));
            const sizeRec = await getOrCreateSize(tx, Number(data.fg.size));
            const categoryRec = data.fg.category?.trim()
                ? await getOrCreateCategory(tx, data.fg.category)
                : null;
            // `?? "PCS"` misses the empty-string case, which would create an
            // empty unit row; trim+fallback keeps the master data clean.
            const unitRec = await getOrCreateUnit(tx, data.fg.unit?.trim() || "PCS");
            const fgSlug = await generateUniqueFGSlug(tx, data.fg.name);

            await tx.item.create({
                data: {
                    id: fgId,
                    sku: data.fg.sku,
                    slug: fgSlug,
                    name: data.fg.name,
                    status: data.fg.status ?? "ACTIVE",
                    category_id: categoryRec?.id ?? null,
                    unit_id: unitRec.id,
                    is_others: data.fg.is_others ?? false,
                    updated_by: actorEmail,
                },
            });
            await tx.finishGoodDetail.create({
                data: {
                    item_id: fgId,
                    gender: data.fg.gender ?? "UNISEX",
                    size_id: sizeRec.id,
                    description: data.fg.description ?? null,
                },
            });
            await tx.finishGoodForecastParam.create({
                data: {
                    fg_id: fgId,
                    z_value: data.fg.z_value != null ? Number(data.fg.z_value) : null,
                    lead_time: data.fg.lead_time != null ? Number(data.fg.lead_time) : null,
                    distribution_percentage: data.fg.distribution_percentage != null
                        ? Number(data.fg.distribution_percentage)
                        : 0,
                    safety_percentage: data.fg.safety_percentage != null
                        ? Number(data.fg.safety_percentage)
                        : 0,
                },
            });

            if (data.fg.forecast_group) await assignForecastGroup(tx, fgId, data.fg.forecast_group, actorEmail, ["fg", "forecast_group"]);

            // --- 2. NEW materials --------------------------------------------
            const createdSupplierSlugs: string[] = [];
            const createdRMs: CreatedRM[] = [];
            const newItemRmIds = new Map<number, string>();
            const items = data.recipe?.items ?? [];

            for (const [index, item] of items.entries()) {
                if (item.mode !== "NEW") continue;
                const created = await withFieldError(["recipe", "items", index, "rm", "sku"], () => createMaterialItem(tx, item.rm, actorEmail));

                if (item.rm.suppliers?.length) {
                    const suppliers = item.rm.suppliers;
                    createdSupplierSlugs.push(...await withFieldError(["recipe", "items", index, "rm", "suppliers"], async () => syncSuppliers(tx, created.id, await resolveSuppliers(tx, suppliers))));
                }
                createdRMs.push(created);
                newItemRmIds.set(index, created.id);
            }

            // --- 3. EXISTING materials ---------------------------------------
            // N3: the recipe save locks every component item (sorted, one statement) before it reads
            // the roles, so a concurrent Trash or RM role removal cannot slip in.
            const existingSlugs = items.flatMap((i) => (i.mode === "EXISTING" ? [i.rm_slug] : []));
            const existingRmIdBySlug = new Map<string, string>();

            if (existingSlugs.length > 0) {
                const idBySlug = await resolveItemIds(tx, existingSlugs, "RM");
                const locked = await lockItems(tx, [...idBySlug.values()]);
                for (const [index, item] of items.entries()) {
                    if (item.mode !== "EXISTING") continue;
                    const id = idBySlug.get(item.rm_slug);
                    const material = id ? locked.get(id) : undefined;
                    if (!material || !material.rm_role || material.deleted_at !== null || material.is_others) {
                        throw fieldError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid", ["recipe", "items", index, "rm_slug"]);
                    }
                    existingRmIdBySlug.set(item.rm_slug, material.id);
                }
            }

            // --- 4. Recipe ---------------------------------------------------
            const recipeRows: Array<{ fg_id: string; rm_id: string; quantity: number; use_size_calc: boolean }> = [];
            for (const [index, item] of items.entries()) {
                const rmId = item.mode === "NEW"
                    ? newItemRmIds.get(index)
                    : existingRmIdBySlug.get(item.rm_slug);
                if (!rmId) throw new BadRequestError("Bahan baku tidak valid");
                recipeRows.push({
                    fg_id: fgId,
                    rm_id: rmId,
                    quantity: item.quantity,
                    use_size_calc: item.use_size_calc ?? false,
                });
            }

            if (recipeRows.length > 0) {
                await tx.fGRecipe.create({
                    data: {
                        fg_id: fgId,
                        description: data.recipe?.description ?? null,
                        updated_by: actorEmail,
                    },
                });
                await tx.fGRecipeItem.createMany({ data: recipeRows });
            }

            const full = await tx.item.findUniqueOrThrow({
                where: { id: fgId },
                include: FG_INCLUDE,
            });

            const createdSuppliers = createdSupplierSlugs.length > 0
                ? await tx.supplier.findMany({ where: { slug: { in: [...new Set(createdSupplierSlugs)] } }, select: { id: true, slug: true } })
                : [];

            return {
                createdSuppliers,
                fg: { id: fgId, slug: fgSlug },
                createdRMs,
                response: {
                    fg: mapFGResponse(full),
                    recipe_item_count: recipeRows.length,
                    created_rm_slugs: createdRMs.map((rm) => rm.slug),
                    created_supplier_slugs: [...new Set(createdSupplierSlugs)],
                },
            };
        }, BUILDER_TRANSACTION_OPTIONS);

        // Side effects run after commit so a queue failure can never roll back
        // committed master data (J02, IM20).
        enqueueItemSheetSync(result.fg, NO_ROLE, { fg_role: true, rm_role: false });
        for (const rm of result.createdRMs) enqueueItemSheetSync(rm, NO_ROLE, { fg_role: false, rm_role: true });

        for (const supplier of result.createdSuppliers) {
            void enqueueSupplierSheetSync({ action: "upsert", supplierId: supplier.id, slug: supplier.slug });
        }

        return result.response;
    } catch (err) {
        if (err instanceof BadRequestError) throw err;
        if (isPrismaUniqueErrorOn(err, "sku")) throw fieldError(itemSkuTaken().message, ["fg", "sku"]);
        if (isPrismaUniqueError(err)) throw fieldError("SKU FG sudah digunakan", ["fg", "sku"]);
        throw err;
    }
};
