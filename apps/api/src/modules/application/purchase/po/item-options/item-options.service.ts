import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import { unitOptionsFor } from "@erp/shared/lib/unit-ratio";
import type { RequestUser } from "../../../../../types/index.js";
import {
    assertPurchaseOrderPermission,
    purchasableItemSelect,
    purchasableItemWhere,
    toPurchasableItem,
    toUnitPriceNumber,
} from "../../internal/purchase-order.shared.js";
import type {
    QueryPurchaseOrderItemOptionsDTO,
    ResponsePurchaseOrderItemOptionsDTO,
} from "./item-options.schema.js";

/**
 * The item picker of the PO line editor (BR1, BR6, BR12): the eligible items linked to the supplier, with the
 * units a line can use and the master price of that supplier row. The category read key is checked here, after
 * the supplier lookup (S05). The eligibility rule is `purchasableItemWhere`, the one rule the draft save uses.
 */
export const listItemOptions = async (
    query: QueryPurchaseOrderItemOptionsDTO,
    actor: RequestUser,
): Promise<ResponsePurchaseOrderItemOptionsDTO> => {
    const supplier = await prisma.supplier.findFirst({
        where: { slug: query.supplier_slug, deleted_at: null },
        select: { id: true, is_fragrance: true, source: true },
    });
    if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
    assertPurchaseOrderPermission(actor, supplier, "read");

    const search = query.search?.trim();
    const where: Prisma.ItemWhereInput = {
        AND: [
            purchasableItemWhere,
            { suppliers: { some: { supplier_id: supplier.id } } },
            ...(search
                ? [{ OR: [{ sku: { contains: search, mode: "insensitive" as const } }, { name: { contains: search, mode: "insensitive" as const } }] }]
                : []),
        ],
    };
    // One query: the item, its conversion tree, and the row of this supplier (D09).
    const rows = await prisma.item.findMany({
        where,
        select: {
            ...purchasableItemSelect,
            suppliers: { where: { supplier_id: supplier.id }, select: { unit_price: true, currency: true } },
        },
        orderBy: { sku: "asc" },
        take: query.take,
    });

    return {
        items: rows.map((row) => {
            const item = toPurchasableItem(row);
            const link = row.suppliers[0];
            return {
                item_id: item.id,
                sku: item.sku,
                name: item.name,
                item_type: item.type,
                unit: item.unit,
                units: unitOptionsFor(item.unit, item.conversion),
                master_price: link ? toUnitPriceNumber(link.unit_price) : null,
                master_currency: link?.currency ?? null,
            };
        }),
    };
};
