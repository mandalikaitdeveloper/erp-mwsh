import { assignForecastGroup } from "../../shared/fg-group.shared.js";
import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { AppError, BadRequestError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../../../../../lib/get-or-create.js";
import { generateUniqueFGSlug } from "../../../../../lib/fg-slug.js";
import { FG_INCLUDE, mapFGResponse } from "../fg.service.js";
import { createRMWithParams, resolveSuppliers, syncSuppliers } from "../../shared/rm-write.shared.js";
import { assertSupplierLinkAccess, type SupplierLinkAccess } from "../../shared/supplier-resolve.shared.js";
import { normalizeSlug } from "../../../../../lib/utils/normalize-slug.js";
export type { SupplierLinkAccess };
import { enqueueSupplierSheetSync } from "../../../suppliers/sheet/sheet.queue.js";
import { enqueueFGSheetSync } from "../../../../../queues/fg-sheet.queue.js";
import { enqueueRMSheetSync } from "../../rm/sheet/sheet.queue.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../../lib/locks.js";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "./builder.schema.js";

const fieldError = (message: string, path: Array<string | number>): ValidationError =>
    new ValidationError(message, [{ path, message }], 400);

const withFieldError = async <T>(path: Array<string | number>, operation: () => Promise<T>): Promise<T> => {
    try {
        return await operation();
    } catch (error) {
        if (error instanceof AppError) throw fieldError(error.message, path);
        if (isPrismaUniqueError(error)) {
            const message = isPrismaUniqueErrorOn(error, "barcode")
                ? "Barcode RM sudah digunakan"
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
const linkedSupplierSlugs = (data: RequestFGBuilderDTO): string[] => [
    ...(data.create_paired_rm ? data.paired_rm_suppliers ?? [] : []),
    ...(data.recipe?.items ?? []).flatMap((item) => (item.mode === "NEW" ? item.rm.suppliers ?? [] : [])),
].flatMap((entry) => {
    if (entry.supplier_slug) return [entry.supplier_slug];
    if (entry.supplier) return [normalizeSlug(entry.supplier.name)];
    return [];
});

export const create = async (
    data: RequestFGBuilderDTO,
    actorEmail: string,
    supplierAccess: SupplierLinkAccess = unrestrictedSupplierAccess,
): Promise<ResponseFGBuilderDTO> => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            // BR18: supplier links set the preferred flag and can create suppliers.
            const writesSuppliers = Boolean(data.create_paired_rm && data.paired_rm_suppliers?.length)
                || (data.recipe?.items ?? []).some((item) => item.mode === "NEW" && Boolean(item.rm.suppliers?.length));
            if (writesSuppliers) await takeDomainLock(tx, SUPPLIER_CATEGORY);
            await assertSupplierLinkAccess(tx, linkedSupplierSlugs(data), supplierAccess);

            // --- 1. FG -------------------------------------------------------
            const sizeRec = await getOrCreateSize(tx, Number(data.fg.size));
            const categoryRec = data.fg.category?.trim()
                ? await getOrCreateCategory(tx, data.fg.category)
                : null;
            // `?? "PCS"` misses the empty-string case, which would create an
            // empty unit row; trim+fallback keeps the master data clean.
            const unitRec = await getOrCreateUnit(tx, data.fg.unit?.trim() || "PCS");
            const fgSlug = await generateUniqueFGSlug(tx, data.fg.name);

            const fg = await tx.finishGood.create({
                data: {
                    code: data.fg.code,
                    slug: fgSlug,
                    name: data.fg.name,
                    gender: data.fg.gender ?? "UNISEX",
                    status: data.fg.status ?? "ACTIVE",
                    size_id: sizeRec.id,
                    category_id: categoryRec?.id ?? null,
                    unit_id: unitRec.id,
                    description: data.fg.description ?? null,
                    is_others: data.fg.is_others ?? false,
                    count_fg_stock_in_rm_planning: data.fg.count_fg_stock_in_rm_planning ?? false,
                    updated_by: actorEmail,
                },
            });

            await tx.finishGoodForecastParam.create({
                data: {
                    fg_id: fg.id,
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

            if (data.fg.forecast_group) await assignForecastGroup(tx, fg.id, data.fg.forecast_group, actorEmail, ["fg", "forecast_group"]);

            // --- 2. Paired RM ------------------------------------------------
            // is_others stays false on purpose: an is_others RM is excluded from
            // the RM forecast run and rejected as a recipe item, which would
            // make the pair useless.
            let pairedRM: CreatedRM | null = null;
            const createdSupplierSlugs: string[] = [];
            if (data.create_paired_rm) {
                const existingBarcode = await tx.rawMaterial.findUnique({
                    where: { barcode: data.fg.code },
                    select: { id: true },
                });
                if (existingBarcode) {
                    throw fieldError("Kode produk sudah dipakai sebagai barcode RM lain", ["fg", "code"]);
                }

                pairedRM = await withFieldError(["fg", "code"], () => createRMWithParams(tx, {
                    name: data.fg.name,
                    unit: data.fg.unit!,
                    barcode: data.fg.code,
                    is_others: false,
                    paired_fg_id: fg.id,
                }, actorEmail));

                if (data.paired_rm_suppliers?.length) {
                    const rmId = pairedRM.id;
                    const suppliers = data.paired_rm_suppliers;
                    createdSupplierSlugs.push(...await withFieldError(["paired_rm_suppliers"], async () => syncSuppliers(tx, rmId, await resolveSuppliers(tx, suppliers))));
                }
            }

            // --- 3. NEW materials --------------------------------------------
            const createdRMs: CreatedRM[] = [];
            const newItemRmIds = new Map<number, string>();
            const items = data.recipe?.items ?? [];

            for (const [index, item] of items.entries()) {
                if (item.mode !== "NEW") continue;
                const created = await withFieldError(["recipe", "items", index, "rm", "barcode"], () => createRMWithParams(tx, {
                    name: item.rm.name,
                    unit: item.rm.unit,
                    barcode: item.rm.barcode ?? null,
                    min_stock: item.rm.min_stock != null ? Number(item.rm.min_stock) : null,
                    raw_mat_category: item.rm.raw_mat_category ?? null,
                    is_others: false,
                    z_value: item.rm.z_value != null ? Number(item.rm.z_value) : null,
                }, actorEmail));

                if (item.rm.suppliers?.length) {
                    const suppliers = item.rm.suppliers;
                    createdSupplierSlugs.push(...await withFieldError(["recipe", "items", index, "rm", "suppliers"], async () => syncSuppliers(tx, created.id, await resolveSuppliers(tx, suppliers))));
                }
                createdRMs.push(created);
                newItemRmIds.set(index, created.id);
            }

            // --- 4. EXISTING materials ---------------------------------------
            // FOR SHARE mirrors recipe.service.ts: it blocks concurrent soft
            // deletion of a material while this recipe references it.
            const existingSlugs = items.flatMap((i) => (i.mode === "EXISTING" ? [i.rm_slug] : []));
            const existingRmIdBySlug = new Map<string, string>();

            if (existingSlugs.length > 0) {
                const rows = await tx.$queryRaw<Array<{ id: string; slug: string }>>(Prisma.sql`
                    SELECT id, slug FROM "raw_materials"
                    WHERE slug IN (${Prisma.join(existingSlugs)})
                      AND is_others = false AND deleted_at IS NULL
                    ORDER BY id FOR SHARE
                `);
                if (rows.length !== new Set(existingSlugs).size) {
                    const invalidIndex = items.findIndex((item) => item.mode === "EXISTING" && !rows.some((row) => row.slug === item.rm_slug));
                    throw fieldError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid", ["recipe", "items", invalidIndex, "rm_slug"]);
                }
                for (const row of rows) existingRmIdBySlug.set(row.slug, row.id);
            }

            // --- 5. Recipe ---------------------------------------------------
            const recipeRows: Array<{ fg_id: string; rm_id: string; quantity: number; use_size_calc: boolean }> = [];

            if (pairedRM) {
                recipeRows.push({
                    fg_id: fg.id,
                    rm_id: pairedRM.id,
                    quantity: data.paired_rm_quantity ?? 1,
                    use_size_calc: false,
                });
            }

            for (const [index, item] of items.entries()) {
                const rmId = item.mode === "NEW"
                    ? newItemRmIds.get(index)
                    : existingRmIdBySlug.get(item.rm_slug);
                if (!rmId) throw new BadRequestError("Bahan baku tidak valid");
                recipeRows.push({
                    fg_id: fg.id,
                    rm_id: rmId,
                    quantity: item.quantity,
                    use_size_calc: item.use_size_calc ?? false,
                });
            }

            if (recipeRows.length > 0) {
                await tx.fGRecipe.create({
                    data: {
                        fg_id: fg.id,
                        description: data.recipe?.description ?? null,
                        updated_by: actorEmail,
                    },
                });
                await tx.fGRecipeItem.createMany({ data: recipeRows });
            }

            const full = await tx.finishGood.findUniqueOrThrow({
                where: { id: fg.id },
                include: FG_INCLUDE,
            });

            const createdSuppliers = createdSupplierSlugs.length > 0
                ? await tx.supplier.findMany({ where: { slug: { in: [...new Set(createdSupplierSlugs)] } }, select: { id: true, slug: true } })
                : [];

            return {
                createdSuppliers,
                fgId: fg.id,
                pairedRM,
                createdRMs,
                response: {
                    fg: mapFGResponse(full),
                    paired_rm_slug: pairedRM?.slug ?? null,
                    recipe_item_count: recipeRows.length,
                    created_rm_slugs: createdRMs.map((rm) => rm.slug),
                    created_supplier_slugs: [...new Set(createdSupplierSlugs)],
                },
            };
        }, BUILDER_TRANSACTION_OPTIONS);

        // Side effects run after commit so a queue failure can never roll back
        // committed master data.
        void enqueueFGSheetSync({ action: "upsert", fgId: result.fgId });
        if (result.pairedRM) {
            void enqueueRMSheetSync({ action: "upsert", rawMaterialId: result.pairedRM.id });
        }
        for (const rm of result.createdRMs) {
            void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        }

        for (const supplier of result.createdSuppliers) {
            void enqueueSupplierSheetSync({ action: "upsert", supplierId: supplier.id, slug: supplier.slug });
        }

        return result.response;
    } catch (err) {
        if (err instanceof BadRequestError) throw err;
        if (isPrismaUniqueError(err)) {
            if (isPrismaUniqueErrorOn(err, "paired_fg_id")) {
                throw fieldError("FG ini sudah punya RM pasangan", ["create_paired_rm"]);
            }
            throw fieldError("Kode FG sudah digunakan", ["fg", "code"]);
        }
        throw err;
    }
};
