import { Prisma } from "@prisma/client";
import { BadRequestError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { getOrCreateUnit, getOrCreateRMCategory } from "../../../../lib/get-or-create.js";
import {
    DEFAULT_RM_Z_VALUE,
    MAX_RM_SUPPLIERS,
    type RequestSupplierMaterialDTO,
} from "@erp/shared/inventory/rm/rm.schema";
import { getOrCreateSupplier } from "./supplier-resolve.service.js";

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

// Resolves every supplier_slug in one query, with the same errors as
// resolveSupplierBySlug, reported for the first failing entry.
const resolveSupplierSlugs = async (
    tx: Prisma.TransactionClient,
    slugs: readonly string[],
): Promise<Map<string, number>> => {
    if (slugs.length === 0) return new Map();
    const rows = await tx.supplier.findMany({
        where: { slug: { in: [...new Set(slugs)] } },
        select: { id: true, slug: true, deleted_at: true },
    });
    const bySlug = new Map(rows.map((row) => [row.slug, row]));
    for (const slug of slugs) {
        const row = bySlug.get(slug);
        if (!row) throw new NotFoundError("Supplier tidak ditemukan");
        if (row.deleted_at !== null) {
            throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
        }
    }
    return new Map(rows.map((row) => [row.slug, row.id]));
};

export type ResolvedSuppliers = {
    rows: Map<number, RequestSupplierMaterialDTO>;
    createdSupplierSlugs: string[];
};

// Resolves the supplier rows of a form and locks the existing ones FOR KEY
// SHARE ORDER BY id. Call it before the RM row lock: the link INSERT takes
// FOR KEY SHARE on the supplier through the FK, and PO submit locks the
// supplier before the RM. Lock order (D14): supplier, RM, link.
export const resolveSuppliers = async (
    tx: Prisma.TransactionClient,
    suppliers: RequestSupplierMaterialDTO[],
): Promise<ResolvedSuppliers> => {
    const createdSupplierSlugs: string[] = [];
    const createdIds = new Set<number>();
    const slugIds = await resolveSupplierSlugs(
        tx,
        suppliers.flatMap((entry) => (entry.supplier_slug ? [entry.supplier_slug] : [])),
    );
    // Inline creation stays one call per new supplier: it is rare and needs a unique code.
    const rows = new Map<number, RequestSupplierMaterialDTO>();
    for (const entry of suppliers) {
        let supplierId: number;
        if (entry.supplier_slug) {
            supplierId = slugIds.get(entry.supplier_slug)!;
        } else {
            const resolved = await getOrCreateSupplier(tx, entry.supplier!);
            supplierId = resolved.id;
            if (resolved.created) {
                createdSupplierSlugs.push(resolved.slug);
                createdIds.add(resolved.id);
            }
        }
        // A supplier sent twice keeps its last row, as the per-row upsert did.
        rows.set(supplierId, entry);
    }

    // A supplier created in this transaction is a new row: no other writer can hold it.
    const existingIds = [...rows.keys()].filter((id) => !createdIds.has(id)).sort((a, b) => a - b);
    if (existingIds.length > 0) {
        await tx.$queryRaw(Prisma.sql`
            SELECT id FROM "suppliers"
            WHERE id IN (${Prisma.join(existingIds)})
            ORDER BY id
            FOR KEY SHARE
        `);
    }
    return { rows, createdSupplierSlugs };
};

// rm-supplier-limit BR5: an update leaves at most max(5, stored links) links, so an RM that
// already has more than 5 stays editable and cannot grow. Call it under the RM row lock:
// every writer that inserts or deletes a link takes that lock first (D14), so the count
// cannot change before syncSuppliers writes. The count includes links the actor cannot read (S10).
export const assertSupplierLinkLimit = async (
    tx: Prisma.TransactionClient,
    rawMaterialId: string,
    { rows }: ResolvedSuppliers,
): Promise<void> => {
    if (rows.size <= MAX_RM_SUPPLIERS) return;
    const stored = await tx.supplierMaterial.count({ where: { raw_material_id: rawMaterialId } });
    const limit = Math.max(MAX_RM_SUPPLIERS, stored);
    if (rows.size <= limit) return;
    const message = `Maksimal ${limit} supplier untuk bahan baku ini`;
    throw new ValidationError(message, [{ path: ["suppliers"], message }]);
};

// Row locks serialize concurrent supplier edits on the same RM so two writers
// can't both clear and re-set the preferred flag. Lock order (D14): suppliers
// (resolveSuppliers), RM, then its links ORDER BY id. A query count
// independent of the row count (D09). Each link gets its price and its
// currency together (BR3). Returns the slugs of any suppliers resolveSuppliers
// newly created, so composite callers can report them.
export const syncSuppliers = async (
    db: Prisma.TransactionClient,
    rawMaterialId: string,
    { rows, createdSupplierSlugs }: ResolvedSuppliers,
): Promise<string[]> => {
    await db.$queryRaw(Prisma.sql`
        SELECT id FROM "raw_materials" WHERE id = ${rawMaterialId} FOR UPDATE
    `);
    await db.$queryRaw(Prisma.sql`
        SELECT sm.id
        FROM "supplier_materials" sm
        WHERE sm.raw_material_id = ${rawMaterialId}
        ORDER BY sm.raw_material_id, sm.id
        FOR UPDATE OF sm
    `);

    if ([...rows.values()].some((entry) => entry.is_preferred)) {
        await db.supplierMaterial.updateMany({
            where: { raw_material_id: rawMaterialId, is_preferred: true },
            data: { is_preferred: false },
        });
    }

    if (rows.size > 0) {
        const now = new Date();
        const values = [...rows].map(([supplierId, entry]) => Prisma.sql`(
            ${supplierId},
            ${rawMaterialId},
            ${Number(entry.unit_price)},
            CAST(${entry.currency} AS "SupplierCurrency"),
            ${entry.min_buy != null ? Number(entry.min_buy) : null},
            ${entry.lead_time != null ? Number(entry.lead_time) : null},
            ${entry.is_preferred ?? false},
            ${now},
            ${now}
        )`);
        await db.$executeRaw`
            INSERT INTO supplier_materials
                (supplier_id, raw_material_id, unit_price, currency, min_buy, lead_time, is_preferred, created_at, updated_at)
            VALUES ${Prisma.join(values)}
            ON CONFLICT (supplier_id, raw_material_id) DO UPDATE SET
                unit_price   = EXCLUDED.unit_price,
                currency     = EXCLUDED.currency,
                min_buy      = EXCLUDED.min_buy,
                lead_time    = EXCLUDED.lead_time,
                is_preferred = EXCLUDED.is_preferred,
                updated_at   = EXCLUDED.updated_at
        `;
    }

    await db.supplierMaterial.deleteMany({
        where: { raw_material_id: rawMaterialId, supplier_id: { notIn: [...rows.keys()] } },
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
    // The exact unit row of a paired FG (FG README P4), so a unit name with another slug cannot pick another row.
    unit_id?: number;
};

// Creates an RM plus its forecast param in one place so every caller
// (RM module, FG builder) produces structurally identical rows.
export const createRMWithParams = async (
    db: Prisma.TransactionClient,
    input: CreateRMInput,
    actorEmail: string,
): Promise<{ id: string; slug: string }> => {
    const slug = await generateRMSlug(db, input.name);
    const unitId = input.unit_id ?? (await getOrCreateUnit(db, input.unit)).id;
    const catId = input.raw_mat_category
        ? (await getOrCreateRMCategory(db, input.raw_mat_category)).id
        : null;

    const created = await db.rawMaterial.create({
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

    await db.rawMaterialForecastParam.create({
        data: { rm_id: created.id, z_value: input.z_value ?? DEFAULT_RM_Z_VALUE },
    });

    return created;
};
