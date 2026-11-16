import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ConflictError } from "../../../../../lib/errors.js";
import { lockItems } from "../../../../../lib/item-lock.js";
import {
    assertItemSupplierWrite,
    readItemSupplierRows,
    resolveItemSupplierRows,
    supplierAccessOf,
    syncItemSupplierRows,
    type SupplierRowsActor,
} from "../../../../../lib/item-supplier-rows.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../../lib/locks.js";
import { isPrismaLockConflictError } from "../../../../../lib/prisma-errors.js";
import { itemNotFound } from "../../shared/item-access.shared.js";
import { resolveItemId } from "../../shared/item-resolve.shared.js";
import type { RequestFGSuppliersDTO, ResponseFGSuppliersDTO } from "./fg-supplier.schema.js";

/*
 * GET and PUT /inventory/fg/:slug/suppliers (api.md "General items", IM26): the "Supplier & Harga" row action
 * of an FG-only item. A dual-role item keeps its supplier rows in the RM form, so this endpoint serves only an
 * item with an active FG role and no active RM role: the FG view exposes no RM-only field (IM19, AB12), and a
 * general, RM-only, dual-role, or trashed item answers 404 (AB17). The slug resolves in the FG menu (canonical,
 * then the FG legacy slug, IM18, IM21). The writer locks the item (IM4) and reads the roles after the lock.
 */

const NOT_FOUND = "FG tidak ditemukan";
const TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 } as const;

/** FG-only item: an active FG role, no active RM role (a removed RM role row does not count, IM2). */
const FG_ONLY: Prisma.ItemWhereInput = {
    fg_detail: { is: { removed_at: null } },
    OR: [{ rm_detail: null }, { rm_detail: { is: { removed_at: { not: null } } } }],
};

export const getSuppliers = async (slug: string, actor: SupplierRowsActor): Promise<ResponseFGSuppliersDTO> => {
    const id = await resolveItemId(prisma, slug, "FG");
    const row = id ? await prisma.item.findFirst({ where: { id, deleted_at: null, ...FG_ONLY }, select: { id: true, slug: true } }) : null;
    if (!row) throw itemNotFound(NOT_FOUND);
    return { slug: row.slug, suppliers: await readItemSupplierRows(prisma, row.id, supplierAccessOf(actor)) };
};

/** Lock order D14: supplier domain lock, suppliers FOR KEY SHARE, item row, links. */
export const saveSuppliers = async (
    slug: string,
    data: RequestFGSuppliersDTO,
    actor: SupplierRowsActor,
): Promise<ResponseFGSuppliersDTO & { sku: string }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            await takeDomainLock(tx, SUPPLIER_CATEGORY);
            const resolved = await resolveItemSupplierRows(tx, data.suppliers, actor);
            const id = await resolveItemId(tx, slug, "FG");
            const locked = id ? (await lockItems(tx, [id])).get(id) : undefined;
            // The roles come from the lock, the state after it: a role added meanwhile turns this into a 404.
            if (!locked || locked.deleted_at !== null || !locked.fg_role || locked.rm_role) throw itemNotFound(NOT_FOUND);
            await assertItemSupplierWrite(tx, locked.id, resolved, actor);
            await syncItemSupplierRows(tx, locked.id, resolved);
            const item = await tx.item.findUniqueOrThrow({ where: { id: locked.id }, select: { slug: true, sku: true } });
            return { slug: item.slug, sku: item.sku, suppliers: await readItemSupplierRows(tx, locked.id, supplierAccessOf(actor)) };
        }, TX_OPTIONS);
    } catch (err) {
        throw isPrismaLockConflictError(err) ? new ConflictError("Data sedang diproses. Coba lagi.") : err;
    }
};
