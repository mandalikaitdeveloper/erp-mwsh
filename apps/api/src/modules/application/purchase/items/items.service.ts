import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryItemOptionsDTO, ResponseItemOptionDTO } from "./items.schema.js";

/*
 * PO line picker (docs/modules/inventory/item-master IM15, IM26): the items a PO line can take, of any
 * kind, paged. A DISCONTINUE item is listed (a PO save refuses it with ITEM_DISCONTINUED, IM15); an item in
 * Trash is left out. Supplier rows follow the supplier read access of the caller (IM19): a fragrance
 * supplier needs the fragrance key.
 */

export type SupplierReadAccess = { general: boolean; fragrance: boolean };

const supplierAccessWhere = (access: SupplierReadAccess): Prisma.SupplierWhereInput => {
    if (access.general && access.fragrance) return {};
    if (access.general) return { is_fragrance: false };
    if (access.fragrance) return { is_fragrance: true };
    return { id: { in: [] } };
};

const roleActive = (detail: { removed_at: Date | null } | null): boolean => detail !== null && detail.removed_at === null;

/**
 * One statement for the items and one nested read for their supplier rows (D09): no query per item.
 * With `supplier_slug`, only items that have a price row for that supplier are listed, and only that row is returned.
 */
export const listItemOptions = async (
    query: QueryItemOptionsDTO,
    access: SupplierReadAccess,
): Promise<PaginatedResponse<ResponseItemOptionDTO, QueryItemOptionsDTO>> => {
    const supplierWhere: Prisma.SupplierWhereInput = {
        deleted_at: null,
        ...supplierAccessWhere(access),
        ...(query.supplier_slug ? { slug: query.supplier_slug } : {}),
    };
    const where: Prisma.ItemWhereInput = {
        deleted_at: null,
        ...(query.search
            ? { OR: [{ name: { contains: query.search, mode: "insensitive" } }, { sku: { contains: query.search, mode: "insensitive" } }] }
            : {}),
        ...(query.supplier_slug ? { supplier_materials: { some: { supplier: supplierWhere } } } : {}),
    };
    const [total, rows] = await Promise.all([prisma.item.count({ where }), prisma.item.findMany({
        where,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (query.page - 1) * query.take,
        take: query.take,
        select: {
            slug: true,
            sku: true,
            name: true,
            unit: { select: { name: true } },
            fg_detail: { select: { removed_at: true } },
            rm_detail: { select: { removed_at: true } },
            supplier_materials: {
                where: { supplier: supplierWhere },
                orderBy: [{ is_preferred: "desc" }, { unit_price: "asc" }, { id: "asc" }],
                select: {
                    unit_price: true,
                    currency: true,
                    lead_time: true,
                    is_preferred: true,
                    supplier: { select: { slug: true, name: true } },
                },
            },
        },
    })]);
    const items = rows.map((row): ResponseItemOptionDTO => {
        const roles: ResponseItemOptionDTO["roles"] = [
            ...(roleActive(row.fg_detail) ? (["FG"] as const) : []),
            ...(roleActive(row.rm_detail) ? (["RM"] as const) : []),
        ];
        return {
            slug: row.slug,
            sku: row.sku,
            name: row.name,
            unit: row.unit?.name ?? null,
            // IM2: GENERAL means no role row ever; a removed role row keeps the item ROLE (as po.service lineItemKind).
            item_kind: row.fg_detail !== null || row.rm_detail !== null ? "ROLE" : "GENERAL",
            roles,
            suppliers: row.supplier_materials.map((material) => ({
                supplier_slug: material.supplier.slug,
                supplier_name: material.supplier.name,
                currency: material.currency,
                unit_price: material.unit_price.toNumber(),
                is_preferred: material.is_preferred,
                lead_time: material.lead_time,
            })),
        };
    });
    return { items, total, page: query.page, take: query.take, query };
};
