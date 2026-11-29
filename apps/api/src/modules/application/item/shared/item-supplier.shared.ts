import { Prisma } from "@prisma/client";
import {
    ITEM_PREFERRED_REQUIRED_MESSAGE,
    type RequestItemSupplierDTO,
    type RequestItemSuppliersDTO,
    type ResponseItemSupplierDTO,
} from "@erp/shared/item/item-supplier.schema";
import type { Context } from "hono";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaCheckViolationOn } from "../../../../lib/prisma-errors.js";
import { buildSupplierCode } from "../../../../lib/supplier-code.js";
import { hasPerm } from "../../../../lib/validator.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";

// Purchase data of an item (docs/modules/item/purchase/flow.md → "Edit with supplier rows").
// The resolve and lock order copy `inventory/shared/rm-write.shared.ts:30-98`: A02 keeps every
// top-level feature to itself, and the RM module ends at T7 of the item target.

export type SupplierReadAccess = { general: boolean; fragrance: boolean };
export const unrestrictedSupplierAccess: SupplierReadAccess = { general: true, fragrance: true };
// Fail closed: an import without a stored access refuses every supplier cell (BR8).
export const noSupplierAccess: SupplierReadAccess = { general: false, fragrance: false };
export const canReadSupplier = (isFragrance: boolean, access: SupplierReadAccess): boolean =>
    isFragrance ? access.fragrance : access.general;

// BR8: the actor reads a supplier row only with the read key of its kind (as `inventory/rm`).
export const supplierAccess = (c: Context): SupplierReadAccess => ({
    general: hasPerm(c, "supplier:read"),
    fragrance: hasPerm(c, "supplier:fragrance:read"),
});

// BR8: the row is visible only with the read key of its supplier kind; the preferred row first,
// then the supplier name, then the id so the order is stable.
export const ITEM_SUPPLIER_INCLUDE = { suppliers: { include: { supplier: true } } } satisfies Prisma.ItemInclude;

export type ItemSupplierRow = Prisma.ItemSupplierGetPayload<{ include: { supplier: true } }>;

const toResponseRow = (row: ItemSupplierRow): ResponseItemSupplierDTO => ({
    supplier_slug: row.supplier.slug,
    supplier_code: row.supplier.code,
    supplier_name: row.supplier.name,
    supplier_country: row.supplier.country,
    supplier_source: row.supplier.source,
    supplier_currency: row.supplier.currency,
    currency: row.currency,
    unit_price: Number(row.unit_price),
    min_buy: row.min_buy === null ? null : Number(row.min_buy),
    lead_time: row.lead_time,
    is_preferred: row.is_preferred,
});

// BR8, BR12: the filter matches only the supplier kinds the actor can read, as the RM list
// (`rm.service.ts:91,98`). With neither key the empty `OR` matches no row.
export const readableSupplierKinds = (access: SupplierReadAccess): Array<{ is_fragrance: boolean }> => [
    ...(access.general ? [{ is_fragrance: false }] : []),
    ...(access.fragrance ? [{ is_fragrance: true }] : []),
];

// BR8, S10: the rows the actor cannot read never leave the server. The preferred row first, then
// the supplier name, then the id so the order is stable.
export const mapReadableSuppliers = (
    rows: ItemSupplierRow[],
    access: SupplierReadAccess,
): ResponseItemSupplierDTO[] => rows
    .filter((row) => canReadSupplier(row.supplier.is_fragrance, access))
    .sort((a, b) => Number(b.is_preferred) - Number(a.is_preferred)
        || a.supplier.name.localeCompare(b.supplier.name)
        || a.id - b.id)
    .map(toResponseRow);

// BR8 (as RM `can_edit`, `rm.service.ts:61`): an item with a fragrance row is editable only with
// `supplier:fragrance:read`.
export const mapItemSuppliers = (
    rows: ItemSupplierRow[],
    access: SupplierReadAccess,
): { suppliers: ResponseItemSupplierDTO[]; can_edit_suppliers: boolean } => ({
    can_edit_suppliers: access.fragrance || !rows.some((row) => row.supplier.is_fragrance),
    suppliers: mapReadableSuppliers(rows, access),
});

// BR2, BR6: an FG item with the setting off holds no row. The check reads the final state under
// the item row lock (D14; `docs/modules/item/purchase/README.md` → Invariants).
export const assertPlanPurchaseAllowsRows = (planPurchase: boolean, rowCount: number): void => {
    if (planPurchase || rowCount === 0) return;
    throw new ConflictError(
        "Hapus semua supplier sebelum mematikan Rencanakan Pembelian.",
        "ITEM_HAS_SUPPLIERS",
    );
};

const fragranceRefused = (): ForbiddenError =>
    new ForbiddenError("Tidak memiliki akses untuk mengubah supplier item ini.");

type SupplierSlugRow = { id: number; slug: string; deleted_at: Date | null; is_fragrance: boolean };

// BR7: one query for every slug. Unknown answers 404 "Supplier tidak ditemukan"; a supplier in
// Trash answers 400 with the restore message (`rm-write.shared.ts:41-45`).
const resolveSupplierSlugs = async (
    tx: Prisma.TransactionClient,
    slugs: readonly string[],
): Promise<Map<string, SupplierSlugRow>> => {
    if (slugs.length === 0) return new Map();
    const rows = await tx.supplier.findMany({
        where: { slug: { in: [...new Set(slugs)] } },
        select: { id: true, slug: true, deleted_at: true, is_fragrance: true },
    });
    const bySlug = new Map(rows.map((row) => [row.slug, row]));
    for (const slug of slugs) {
        const row = bySlug.get(slug);
        if (!row) throw new NotFoundError("Supplier tidak ditemukan");
        if (row.deleted_at !== null) {
            throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
        }
    }
    return bySlug;
};

// BR7: an inline supplier is created with the row when the entry sends no slug. The name resolves
// to a slug, so an existing supplier answers with its kind: BR8 must see a fragrance one (F1).
// D13: two writers that create the same inline supplier race on the unique `slug`, and the loser
// must not abort its transaction. A statement that raises unique violation aborts it (25P02), so
// the insert absorbs the conflict instead of catching an error.
const INLINE_SUPPLIER_INSERT_ATTEMPTS = 3;

const readSupplierBySlug = async (
    tx: Prisma.TransactionClient,
    slug: string,
): Promise<{ id: number; is_fragrance: boolean } | null> => {
    const row = await tx.supplier.findUnique({
        where: { slug },
        select: { id: true, deleted_at: true, is_fragrance: true },
    });
    if (!row) return null;
    if (row.deleted_at !== null) {
        throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
    }
    return { id: row.id, is_fragrance: row.is_fragrance };
};

// `ON CONFLICT DO NOTHING` without an arbiter absorbs a conflict on any unique key, so the winning
// row of the other transaction comes back as no row and the caller reads it. A conflict on `code`
// with another slug leaves that read empty, so the next attempt builds a fresh code.
const insertInlineSupplier = async (
    tx: Prisma.TransactionClient,
    ref: NonNullable<RequestItemSupplierDTO["supplier"]>,
    slug: string,
): Promise<number | null> => {
    const code = await buildSupplierCode(ref.name, tx);
    const now = new Date();
    const [inserted] = await tx.$queryRaw<Array<{ id: number }>>`
        INSERT INTO suppliers
            (code, name, slug, country, source, currency, created_at, updated_at)
        VALUES (
            ${code},
            ${ref.name},
            ${slug},
            ${ref.country},
            CAST(${ref.source ?? "LOCAL"} AS "SupplierSource"),
            CAST(${ref.currency ?? "IDR"} AS "SupplierCurrency"),
            ${now},
            ${now}
        )
        ON CONFLICT DO NOTHING
        RETURNING id
    `;
    return inserted?.id ?? null;
};

const getOrCreateSupplier = async (
    tx: Prisma.TransactionClient,
    ref: NonNullable<RequestItemSupplierDTO["supplier"]>,
): Promise<{ id: number; created: boolean; is_fragrance: boolean }> => {
    const slug = normalizeSlug(ref.name);
    for (let attempt = 0; attempt < INLINE_SUPPLIER_INSERT_ATTEMPTS; attempt += 1) {
        const existing = await readSupplierBySlug(tx, slug);
        if (existing) return { id: existing.id, created: false, is_fragrance: existing.is_fragrance };
        const createdId = await insertInlineSupplier(tx, ref, slug);
        // A supplier created here is never a fragrance supplier: `is_fragrance` defaults to false
        // and the supplier module marks the kind (it is not a request field). A null id means the
        // insert lost the race, so the loop reads the winner's row or builds a new code.
        if (createdId !== null) return { id: createdId, created: true, is_fragrance: false };
    }
    throw new ConflictError("Supplier baru bentrok dengan penulisan lain, ulangi simpan.", "SUPPLIER_INSERT_RACE");
};

export type ResolvedItemSuppliers = {
    rows: Map<number, RequestItemSupplierDTO>;
    // Suppliers this transaction created: no other writer can hold them, so they need no lock.
    createdSupplierIds: Set<number>;
    // BR8: the fragrance suppliers of the body, so the check needs no second query.
    incomingFragranceIds: number[];
};

// Step 1 of the flow: resolve the slugs, create the inline suppliers, then lock the existing
// supplier rows FOR SHARE ORDER BY id and read their state in that statement (N13). Call it before
// the item row lock (D14).
export const resolveItemSuppliers = async (
    tx: Prisma.TransactionClient,
    suppliers: RequestItemSuppliersDTO,
): Promise<ResolvedItemSuppliers> => {
    const bySlug = await resolveSupplierSlugs(
        tx,
        suppliers.flatMap((entry) => (entry.supplier_slug ? [entry.supplier_slug] : [])),
    );
    const rows = new Map<number, RequestItemSupplierDTO>();
    const createdSupplierIds = new Set<number>();
    // Inline creation stays one call per new supplier: it is rare and needs a unique code
    // (`rm-write.shared.ts:69`).
    for (const entry of suppliers) {
        let supplierId: number;
        if (entry.supplier_slug) {
            const found = bySlug.get(entry.supplier_slug);
            if (!found) throw new NotFoundError("Supplier tidak ditemukan");
            supplierId = found.id;
        } else {
            if (!entry.supplier) throw new BadRequestError("Tiap baris butuh supplier");
            const resolved = await getOrCreateSupplier(tx, entry.supplier);
            supplierId = resolved.id;
            if (resolved.created) createdSupplierIds.add(resolved.id);
        }
        rows.set(supplierId, entry);
    }

    const existingIds = [...rows.keys()].filter((id) => !createdSupplierIds.has(id)).sort((a, b) => a - b);
    let incomingFragranceIds: number[] = [];
    if (existingIds.length > 0) {
        // N13: FOR SHARE waits for a soft delete (`UPDATE … SET deleted_at`), and this read sees its
        // result. The pre-lock read above cannot see a Trash that commits after it (PLAN r1 F3).
        const locked = await tx.$queryRaw<Array<{ id: number; deleted_at: Date | null; is_fragrance: boolean }>>(Prisma.sql`
            SELECT id, deleted_at, is_fragrance FROM "suppliers"
            WHERE id IN (${Prisma.join(existingIds)})
            ORDER BY id
            FOR SHARE
        `);
        if (locked.some((row) => row.deleted_at !== null)) {
            throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
        }
        // BR8: the fragrance kind is read under the lock, so a kind change that committed first counts.
        // F1: an inline name that resolves to an existing fragrance supplier is a fragrance link too.
        const fragranceNow = new Set(locked.filter((row) => row.is_fragrance).map((row) => row.id));
        incomingFragranceIds = [...rows.keys()].filter((id) => fragranceNow.has(id));
    }
    return { rows, createdSupplierIds, incomingFragranceIds };
};

const PREFERRED_CONSTRAINT = "item_suppliers_one_preferred_check";

// N5: the deferred trigger runs at COMMIT. adapter-pg then throws the raw DriverAdapterError, not a
// Prisma error, so the check reads its cause (SQLSTATE 23514) and the constraint prefix of its message.
const isCommitPreferredViolation = (error: unknown): boolean => {
    if (typeof error !== "object" || error === null || !("cause" in error)) return false;
    const cause: unknown = error.cause;
    if (typeof cause !== "object" || cause === null || !("originalCode" in cause)) return false;
    return cause.originalCode === "23514"
        && error instanceof Error
        && error.message.startsWith(`${PREFERRED_CONSTRAINT}:`);
};

// N5: the deferred trigger refuses a supplier list without a preferred row at commit. The contract
// refuses the same input first, so this mapping answers only a writer that bypasses the contract (E03).
export const mapPreferredViolation = (error: unknown): unknown =>
    isPrismaCheckViolationOn(error, PREFERRED_CONSTRAINT) || isCommitPreferredViolation(error)
        ? new ValidationError("Validasi gagal", [
            { code: "custom", path: ["suppliers"], message: ITEM_PREFERRED_REQUIRED_MESSAGE },
        ])
        : error;

// BR8, flow step 3: run it after the item row lock, so a fragrance row that commits between the
// first read and the lock is seen (as `rm.service.ts:213`).
export const assertFragranceSupplierChange = async (
    tx: Prisma.TransactionClient,
    access: SupplierReadAccess,
    incomingFragranceIds: readonly number[],
    itemId?: string,
): Promise<void> => {
    if (access.fragrance) return;
    if (incomingFragranceIds.length > 0) throw fragranceRefused();
    if (itemId === undefined) return;
    const stored = await tx.itemSupplier.count({ where: { item_id: itemId, supplier: { is_fragrance: true } } });
    if (stored > 0) throw fragranceRefused();
};

// Flow step 5: replace the row set under the item row lock. The dropped suppliers are deleted,
// the kept ones updated, the new ones inserted (data.md → "Delete strategy").
export const replaceItemSuppliers = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    { rows }: ResolvedItemSuppliers,
): Promise<void> => {
    // BR4: the partial unique allows one preferred row per item, so the old flag clears first.
    if ([...rows.values()].some((entry) => entry.is_preferred)) {
        await tx.itemSupplier.updateMany({ where: { item_id: itemId, is_preferred: true }, data: { is_preferred: false } });
    }

    if (rows.size > 0) {
        const now = new Date();
        const values = [...rows].map(([supplierId, entry]) => Prisma.sql`(
            ${itemId},
            ${supplierId},
            ${Number(entry.unit_price)},
            CAST(${entry.currency} AS "SupplierCurrency"),
            ${entry.min_buy != null ? Number(entry.min_buy) : null},
            ${entry.lead_time != null ? Number(entry.lead_time) : null},
            ${entry.is_preferred ?? false},
            ${now},
            ${now}
        )`);
        await tx.$executeRaw`
            INSERT INTO item_suppliers
                (item_id, supplier_id, unit_price, currency, min_buy, lead_time, is_preferred, created_at, updated_at)
            VALUES ${Prisma.join(values)}
            ON CONFLICT (item_id, supplier_id) DO UPDATE SET
                unit_price   = EXCLUDED.unit_price,
                currency     = EXCLUDED.currency,
                min_buy      = EXCLUDED.min_buy,
                lead_time    = EXCLUDED.lead_time,
                is_preferred = EXCLUDED.is_preferred,
                updated_at   = EXCLUDED.updated_at
        `;
    }

    await tx.itemSupplier.deleteMany({
        where: { item_id: itemId, supplier_id: { notIn: [...rows.keys()] } },
    });
};

// One count of the stored rows, used when the body omits `suppliers` (BR6 final state).
export const countItemSuppliers = (tx: Prisma.TransactionClient, itemId: string): Promise<number> =>
    tx.itemSupplier.count({ where: { item_id: itemId } });
