import { Prisma } from "@prisma/client";
import type { GENDER, FGStatus } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { BadRequestError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../../../../../lib/get-or-create.js";
import { generateUniqueFGSlug } from "../fg.utils.js";
import { FG_INCLUDE, mapFGResponse } from "../fg.service.js";
import type { FGWithRelations } from "../fg.service.js";
import { createRMWithParams, syncSuppliers } from "../../shared/rm-write.shared.js";
import { enqueueFGSheetSync } from "../sheet/sheet.queue.js";
import { enqueueRMSheetSync } from "../../rm/sheet/sheet.queue.js";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "./builder.schema.js";

type CreatedRM = { id: string; slug: string };

export const create = async (
    data: RequestFGBuilderDTO,
    actorEmail: string,
): Promise<ResponseFGBuilderDTO> => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            // --- 1. FG -------------------------------------------------------
            const sizeRec = await getOrCreateSize(tx, Number(data.fg.size));
            const categoryRec = await getOrCreateCategory(tx, String(data.fg.category));
            const unitRec = await getOrCreateUnit(tx, data.fg.unit ?? "PCS");
            const fgSlug = await generateUniqueFGSlug(tx, data.fg.name);

            const fg = await tx.finishGood.create({
                data: {
                    code: data.fg.code,
                    slug: fgSlug,
                    name: data.fg.name,
                    gender: (data.fg.gender ?? "UNISEX") as GENDER,
                    status: (data.fg.status ?? "ACTIVE") as FGStatus,
                    size_id: sizeRec.id,
                    category_id: categoryRec.id,
                    unit_id: unitRec.id,
                    description: data.fg.description ?? null,
                    is_others: data.fg.is_others ?? false,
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
                    throw new BadRequestError("Kode produk sudah dipakai sebagai barcode RM lain");
                }

                pairedRM = await createRMWithParams(tx, {
                    name: data.fg.name,
                    unit: data.fg.unit!,
                    barcode: data.fg.code,
                    is_others: false,
                    paired_fg_id: fg.id,
                }, actorEmail);

                if (data.paired_rm_suppliers?.length) {
                    createdSupplierSlugs.push(...await syncSuppliers(tx, pairedRM.id, data.paired_rm_suppliers));
                }
            }

            // --- 3. NEW materials --------------------------------------------
            const createdRMs: CreatedRM[] = [];
            const newItemRmIds = new Map<number, string>();
            const items = data.recipe?.items ?? [];

            for (const [index, item] of items.entries()) {
                if (item.mode !== "NEW") continue;
                const created = await createRMWithParams(tx, {
                    name: item.rm.name,
                    unit: item.rm.unit,
                    barcode: item.rm.barcode ?? null,
                    min_stock: item.rm.min_stock != null ? Number(item.rm.min_stock) : null,
                    raw_mat_category: item.rm.raw_mat_category ?? null,
                    is_others: false,
                    z_value: item.rm.z_value != null ? Number(item.rm.z_value) : null,
                }, actorEmail);

                if (item.rm.suppliers?.length) {
                    createdSupplierSlugs.push(...await syncSuppliers(tx, created.id, item.rm.suppliers));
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
                    throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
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

            return {
                fgId: fg.id,
                pairedRM,
                createdRMs,
                response: {
                    fg: mapFGResponse(full as FGWithRelations),
                    paired_rm_slug: pairedRM?.slug ?? null,
                    recipe_item_count: recipeRows.length,
                    created_rm_slugs: createdRMs.map((rm) => rm.slug),
                    created_supplier_slugs: [...new Set(createdSupplierSlugs)],
                },
            };
        });

        // Side effects run after commit so a queue failure can never roll back
        // committed master data.
        void enqueueFGSheetSync({ action: "upsert", fgId: result.fgId });
        if (result.pairedRM) {
            void enqueueRMSheetSync({ action: "upsert", rawMaterialId: result.pairedRM.id });
        }
        for (const rm of result.createdRMs) {
            void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        }

        return result.response;
    } catch (err) {
        if (err instanceof BadRequestError) throw err;
        if (isPrismaUniqueError(err)) {
            throw new BadRequestError("Kode FG sudah digunakan");
        }
        throw err;
    }
};
