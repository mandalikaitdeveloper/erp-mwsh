import { Prisma } from "@prisma/client";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import type { RequestSupplierMaterialDTO, ResponseSupplierMaterialDTO } from "@erp/shared/inventory/rm/rm.schema";
import { BadRequestError, ForbiddenError, NotFoundError, ValidationError } from "./errors.js";

/*
 * Supplier prices of one item that has no RM form: an FG-only item and a general item (item master IM26,
 * api.md "General items"). Both endpoints share this code, so it lives in src/lib (A02: purchase and
 * inventory do not import each other). The RM form keeps its own writer (inventory/shared/rm-write.shared.ts).
 * Rules: the IM19 read filters, the fragrance write guard after the item lock, one preferred row (the partial
 * unique `supplier_materials_one_preferred_per_rm`, the column `raw_material_id` now points to `items`).
 * Lock order (D14): the supplier domain lock, the supplier rows FOR SHARE, the item row, the links.
 */

export type SupplierRowsActor = { can: (key: PermissionKey) => boolean };
export type SupplierReadAccess = { general: boolean; fragrance: boolean };

export const supplierAccessOf = (actor: SupplierRowsActor): SupplierReadAccess => ({
    general: actor.can(PERMISSIONS.supplier.read),
    fragrance: actor.can(PERMISSIONS.supplier.fragranceRead),
});

const canReadSupplier = (isFragrance: boolean, access: SupplierReadAccess): boolean => (isFragrance ? access.fragrance : access.general);

export type ResolvedItemSupplierRows = { rows: Map<number, RequestSupplierMaterialDTO>; hasFragrance: boolean };

/**
 * Resolves the supplier slugs of a request in one statement that locks the suppliers FOR SHARE ORDER BY id
 * (PO submit locks the supplier before the item) and returns their locked values: the classification and the
 * deleted flag are checked on those, so a concurrent fragrance switch cannot slip past the access check. Refuses an
 * inline supplier object (422: creating a supplier needs the supplier module and its key, S10), an unknown
 * supplier (404), a deleted supplier (400), and a supplier whose master the actor cannot read (403, S05).
 * Call it before the item lock.
 */
export const resolveItemSupplierRows = async (
    tx: Prisma.TransactionClient,
    entries: readonly RequestSupplierMaterialDTO[],
    actor: SupplierRowsActor,
): Promise<ResolvedItemSupplierRows> => {
    if (entries.some((entry) => entry.supplier !== undefined)) {
        const message = "Supplier baru dibuat di halaman Supplier. Pilih supplier yang sudah ada.";
        throw new ValidationError(message, [{ path: ["suppliers"], message }]);
    }
    const slugs = entries.flatMap((entry) => (entry.supplier_slug ? [entry.supplier_slug] : []));
    // IM19/D14: lock FOR SHARE first (blocks a concurrent is_fragrance or delete update; KEY SHARE would not),
    // and classify on the values this statement returns, which are the committed ones after any lock wait.
    const found = slugs.length === 0
        ? []
        : await tx.$queryRaw<Array<{ id: number; slug: string; deleted_at: Date | null; is_fragrance: boolean }>>(Prisma.sql`
            SELECT id, slug, deleted_at, is_fragrance FROM "suppliers"
            WHERE slug IN (${Prisma.join([...new Set(slugs)])})
            ORDER BY id FOR SHARE
        `);
    const bySlug = new Map(found.map((row) => [row.slug, row]));
    const access = supplierAccessOf(actor);
    const rows = new Map<number, RequestSupplierMaterialDTO>();
    let hasFragrance = false;
    for (const entry of entries) {
        const supplier = entry.supplier_slug ? bySlug.get(entry.supplier_slug) : undefined;
        if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
        if (supplier.deleted_at !== null) throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
        if (!canReadSupplier(supplier.is_fragrance, access)) throw new ForbiddenError("Tidak memiliki akses untuk menghubungkan supplier ini.");
        hasFragrance ||= supplier.is_fragrance;
        // A supplier sent twice keeps its last row.
        rows.set(supplier.id, entry);
    }
    return { rows, hasFragrance };
};

/**
 * IM19 after the item lock: an actor without fragrance access cannot write the suppliers of an item that has
 * a stored fragrance link or links a fragrance supplier (same message as the RM edit guard). A writer who
 * cannot read general suppliers cannot replace links it cannot see (S10): the replace would delete them.
 */
export const assertItemSupplierWrite = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    resolved: ResolvedItemSupplierRows,
    actor: SupplierRowsActor,
): Promise<void> => {
    const access = supplierAccessOf(actor);
    if (access.fragrance && access.general) return;
    const stored = await tx.supplierMaterial.findMany({ where: { raw_material_id: itemId }, select: { supplier: { select: { is_fragrance: true } } } });
    const storedFragrance = stored.some((link) => link.supplier.is_fragrance);
    const storedGeneral = stored.some((link) => !link.supplier.is_fragrance);
    if (!access.fragrance && (storedFragrance || resolved.hasFragrance)) throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
    if (!access.general && storedGeneral) throw new ForbiddenError("Tidak memiliki akses untuk mengubah harga supplier barang ini.");
};

/**
 * Replaces the supplier links of the item (the caller holds the item lock): locks the stored links ORDER BY id,
 * clears the preferred flag when the request names one, upserts the rows in one statement, and deletes the
 * links that the request leaves out. A query count independent of the row count (D09).
 */
export const syncItemSupplierRows = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    { rows }: ResolvedItemSupplierRows,
): Promise<void> => {
    await tx.$queryRaw(Prisma.sql`
        SELECT sm.id FROM "supplier_materials" sm
        WHERE sm.raw_material_id = ${itemId}
        ORDER BY sm.raw_material_id, sm.id
        FOR UPDATE OF sm
    `);
    if ([...rows.values()].some((entry) => entry.is_preferred)) {
        await tx.supplierMaterial.updateMany({ where: { raw_material_id: itemId, is_preferred: true }, data: { is_preferred: false } });
    }
    if (rows.size > 0) {
        const now = new Date();
        const values = [...rows].map(([supplierId, entry]) => Prisma.sql`(
            ${supplierId},
            ${itemId},
            ${Number(entry.unit_price)},
            CAST(${entry.currency} AS "SupplierCurrency"),
            ${entry.min_buy != null ? Number(entry.min_buy) : null},
            ${entry.lead_time != null ? Number(entry.lead_time) : null},
            ${entry.is_preferred ?? false},
            ${now},
            ${now}
        )`);
        await tx.$executeRaw`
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
    await tx.supplierMaterial.deleteMany({ where: { raw_material_id: itemId, supplier_id: { notIn: [...rows.keys()] } } });
};

/** The supplier rows that the actor may read (IM19): one query with the supplier joined (D09). */
export const readItemSupplierRows = async (
    db: Pick<Prisma.TransactionClient, "supplierMaterial">,
    itemId: string,
    access: SupplierReadAccess,
): Promise<ResponseSupplierMaterialDTO[]> => {
    if (!access.general && !access.fragrance) return [];
    const links = await db.supplierMaterial.findMany({
        where: { raw_material_id: itemId, supplier: { OR: [...(access.general ? [{ is_fragrance: false }] : []), ...(access.fragrance ? [{ is_fragrance: true }] : [])] } },
        include: { supplier: true },
        orderBy: [{ is_preferred: "desc" }, { supplier: { name: "asc" } }, { id: "asc" }],
    });
    return links.map((link) => ({
        supplier_slug: link.supplier.slug,
        supplier_name: link.supplier.name,
        supplier_country: link.supplier.country,
        supplier_source: link.supplier.source,
        supplier_currency: link.supplier.currency,
        currency: link.currency,
        unit_price: Number(link.unit_price),
        min_buy: link.min_buy != null ? Number(link.min_buy) : null,
        lead_time: link.lead_time,
        is_preferred: link.is_preferred,
    }));
};
