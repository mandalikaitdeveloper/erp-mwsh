import { Prisma } from "@prisma/client";
import { BadRequestError, ForbiddenError, NotFoundError } from "../../../../lib/errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { buildSupplierCode } from "../../../../lib/supplier-code.js";

export type SupplierRef = {
    name: string;
    country: string;
    source?: string;
    currency?: string;
    addresses?: string | null;
    phone?: string | null;
};

// Resolves an existing supplier by slug. Soft-deleted suppliers are rejected
// rather than silently revived — restoring is an explicit action on the
// Supplier page.
export const resolveSupplierBySlug = async (
    tx: Prisma.TransactionClient,
    slug: string,
): Promise<number> => {
    const supplier = await tx.supplier.findFirst({ where: { slug } });
    if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
    if (supplier.deleted_at !== null) {
        throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
    }
    return supplier.id;
};

// Returns the id of an existing supplier with the same slug, or creates one.
// Inline supplier creation is how RM/FG forms avoid a round trip to the
// Supplier module. `created` lets composite callers report exactly which
// suppliers the request brought into existence.
export const getOrCreateSupplier = async (
    tx: Prisma.TransactionClient,
    ref: SupplierRef,
): Promise<{ id: number; slug: string; created: boolean }> => {
    const slug = normalizeSlug(ref.name);
    const existing = await tx.supplier.findUnique({
        where: { slug },
        select: { id: true, deleted_at: true },
    });
    if (existing) {
        if (existing.deleted_at !== null) {
            throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
        }
        return { id: existing.id, slug, created: false };
    }
    const code = await buildSupplierCode(ref.name, tx);
    const created = await tx.supplier.create({
        data: {
            code,
            name: ref.name,
            slug,
            country: ref.country,
            source: (ref.source as "LOCAL" | "IMPORT") ?? "LOCAL",
            currency: (ref.currency as "IDR" | "USD" | "CNY" | "EUR" | "JPY") ?? "IDR",
            addresses: ref.addresses ?? null,
            phone: ref.phone ?? null,
        },
        select: { id: true },
    });
    return { id: created.id, slug, created: true };
};

export type SupplierLinkAccess = { general: boolean; fragrance: boolean };

// A supplier link by slug needs the read key of that supplier's master:
// `supplier:read` for a general supplier, `supplier:fragrance:read` for a
// fragrance supplier. Unknown slugs pass here; resolveSupplierBySlug reports them.
export const assertSupplierLinkAccess = async (
    tx: Prisma.TransactionClient,
    slugs: readonly string[],
    access: SupplierLinkAccess,
): Promise<void> => {
    if (slugs.length === 0 || (access.general && access.fragrance)) return;
    const rows = await tx.supplier.findMany({ where: { slug: { in: [...slugs] } }, select: { is_fragrance: true } });
    const blocked = rows.some((row) => (row.is_fragrance ? !access.fragrance : !access.general));
    if (blocked) throw new ForbiddenError("Tidak memiliki akses untuk menghubungkan supplier ini.");
};
