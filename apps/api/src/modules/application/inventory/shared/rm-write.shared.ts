import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { getOrCreateUnit, getOrCreateRMCategory } from "../../../../lib/get-or-create.js";
import {
    DEFAULT_RM_Z_VALUE,
    type RequestSupplierMaterialDTO,
} from "@erp/shared/inventory/rm/rm.schema";
import { resolveSupplierBySlug, getOrCreateSupplier } from "./supplier-resolve.shared.js";

// Slugs must be unique; collisions append an incrementing suffix. The cap
// prevents an unbounded scan when a name is pathologically duplicated.
export const generateRMSlug = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (await tx.rawMaterial.findFirst({ where: { slug } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        slug = `${base}-${counter++}`;
    }
    return slug;
};

// Row locks serialize concurrent supplier edits on the same RM so two writers
// can't both clear and re-set the preferred flag. Returns the slugs of any
// suppliers this call newly created, so composite callers can report them.
export const syncSuppliers = async (
    tx: Prisma.TransactionClient,
    rawMaterialId: string,
    suppliers: RequestSupplierMaterialDTO[],
): Promise<string[]> => {
    const createdSupplierSlugs: string[] = [];
    await tx.$queryRaw(Prisma.sql`
        SELECT id FROM "raw_materials" WHERE id = ${rawMaterialId} FOR UPDATE
    `);
    await tx.$queryRaw(Prisma.sql`
        SELECT sm.id
        FROM "supplier_materials" sm
        WHERE sm.raw_material_id = ${rawMaterialId}
        ORDER BY sm.raw_material_id, sm.id
        FOR UPDATE OF sm
    `);
    const resolvedIds: number[] = [];

    if (suppliers.some((entry) => entry.is_preferred)) {
        await tx.supplierMaterial.updateMany({
            where: { raw_material_id: rawMaterialId, is_preferred: true },
            data: { is_preferred: false },
        });
    }

    for (const entry of suppliers) {
        let supplierId: number;
        if (entry.supplier_slug) {
            supplierId = await resolveSupplierBySlug(tx, entry.supplier_slug);
        } else {
            const resolved = await getOrCreateSupplier(tx, entry.supplier!);
            supplierId = resolved.id;
            if (resolved.created) createdSupplierSlugs.push(resolved.slug);
        }

        resolvedIds.push(supplierId);

        await tx.supplierMaterial.upsert({
            where: { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: rawMaterialId } },
            create: {
                supplier_id: supplierId,
                raw_material_id: rawMaterialId,
                unit_price: Number(entry.unit_price),
                min_buy: entry.min_buy != null ? Number(entry.min_buy) : null,
                lead_time: entry.lead_time != null ? Number(entry.lead_time) : null,
                is_preferred: entry.is_preferred ?? false,
            },
            update: {
                unit_price: Number(entry.unit_price),
                min_buy: entry.min_buy != null ? Number(entry.min_buy) : null,
                lead_time: entry.lead_time != null ? Number(entry.lead_time) : null,
                is_preferred: entry.is_preferred ?? false,
            },
        });
    }

    await tx.supplierMaterial.deleteMany({
        where: { raw_material_id: rawMaterialId, supplier_id: { notIn: resolvedIds } },
    });

    return createdSupplierSlugs;
};

export type CreateRMInput = {
    name: string;
    unit: string;
    barcode?: string | null;
    min_stock?: number | null;
    raw_mat_category?: string | null;
    is_others?: boolean;
    z_value?: number | null;
    paired_fg_id?: string | null;
};

// Creates an RM plus its forecast param in one place so every caller
// (RM module, FG builder) produces structurally identical rows.
export const createRMWithParams = async (
    tx: Prisma.TransactionClient,
    input: CreateRMInput,
    actorEmail: string,
): Promise<{ id: string; slug: string }> => {
    const slug = await generateRMSlug(tx, input.name);
    const unitId = (await getOrCreateUnit(tx, input.unit)).id;
    const catId = input.raw_mat_category
        ? (await getOrCreateRMCategory(tx, input.raw_mat_category)).id
        : null;

    const created = await tx.rawMaterial.create({
        data: {
            slug,
            barcode: input.barcode ?? null,
            name: input.name,
            min_stock: input.min_stock != null ? Number(input.min_stock) : null,
            unit_id: unitId,
            raw_mat_categories_id: catId,
            is_others: input.is_others ?? false,
            paired_fg_id: input.paired_fg_id ?? null,
            updated_by: actorEmail,
        },
        select: { id: true, slug: true },
    });

    await tx.rawMaterialForecastParam.create({
        data: { rm_id: created.id, z_value: input.z_value ?? DEFAULT_RM_Z_VALUE },
    });

    return created;
};
