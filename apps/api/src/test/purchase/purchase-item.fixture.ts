import type { ItemStatus, Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { deleteItemLeftovers, deleteItems } from "../inventory/fg/fg-item.fixture.js";

// Plan T16: purchase fixtures on the item master. A PO line, a supplier price, and a stock row all
// reference `items` (IM15, IM26). These helpers keep the old raw material call shapes of the purchase
// tests (`barcode`, `slug`, `id`, `is_others`) and write an item with its role rows instead.

export type PurchaseItemData = {
    id?: string;
    slug: string;
    /** The old barcode; becomes the SKU. Defaults to the id, then the slug. */
    barcode?: string | null;
    sku?: string;
    name?: string;
    is_others?: boolean;
    unit_id?: number | null;
    updated_by?: string | null;
    status?: ItemStatus;
    deleted_at?: Date | null;
    /** Role rows of the item; an empty list is a general item (IM25). Defaults to the RM role. */
    roles?: Array<"FG" | "RM">;
};

type WhereLike = Record<string, unknown>;

/** Old raw material filters read `barcode`; the item column is `sku`. */
const toItemWhere = (where: WhereLike | undefined): Prisma.ItemWhereInput => {
    if (!where) return {};
    const { barcode, ...rest } = where;
    return (barcode === undefined ? rest : { ...rest, sku: barcode }) as Prisma.ItemWhereInput;
};

const withBarcode = <T extends { sku: string }>(item: T): T & { barcode: string } => ({ ...item, barcode: item.sku });

/** An item with the RM role (or the roles given), with a fixed id when the test passes one; the SKU registry row is included. */
export const createRmItem = async (data: PurchaseItemData) => {
    const roles = data.roles ?? ["RM"];
    const item = await prisma.item.create({
        data: {
            ...(data.id ? { id: data.id } : {}),
            sku: data.sku ?? data.barcode ?? data.id ?? data.slug,
            slug: data.slug,
            name: data.name ?? data.slug,
            status: data.status ?? "ACTIVE",
            deleted_at: data.deleted_at ?? null,
            unit_id: data.unit_id ?? null,
            is_others: data.is_others ?? false,
            updated_by: data.updated_by ?? null,
        },
    });
    await prisma.itemSkuRegistry.create({ data: { sku: item.sku, item_id: item.id } });
    if (roles.includes("FG")) await prisma.finishGoodDetail.create({ data: { item_id: item.id } });
    if (roles.includes("RM")) await prisma.rawMaterialDetail.create({ data: { item_id: item.id } });
    return withBarcode(item);
};

/** Drop-in for the `prisma.rawMaterial` calls of the old purchase tests. */
export const rmItems = {
    create: ({ data }: { data: PurchaseItemData }) => createRmItem(data),
    createMany: async ({ data }: { data: PurchaseItemData[] }) => {
        for (const row of data) await createRmItem(row);
        return { count: data.length };
    },
    deleteMany: async ({ where }: { where?: WhereLike } = {}) => {
        const ids = (await prisma.item.findMany({ where: toItemWhere(where), select: { id: true } })).map((row) => row.id);
        if (ids.length > 0) await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: { in: ids } } });
        await deleteItems(toItemWhere(where));
        return { count: 0 };
    },
    delete: async ({ where }: { where: WhereLike }) => {
        await deleteItems(toItemWhere(where));
    },
    update: async ({ where, data }: { where: WhereLike; data: Prisma.ItemUpdateInput }) =>
        withBarcode(await prisma.item.update({ where: toItemWhere(where) as Prisma.ItemWhereUniqueInput, data })),
    findUniqueOrThrow: async ({ where }: { where: WhereLike }) =>
        withBarcode(await prisma.item.findUniqueOrThrow({ where: toItemWhere(where) as Prisma.ItemWhereUniqueInput })),
    findFirstOrThrow: async ({ where }: { where: WhereLike }) =>
        withBarcode(await prisma.item.findFirstOrThrow({ where: toItemWhere(where) })),
};

/** Removes the registry rows that a clean delete of test items leaves behind (IM1: production never deletes them). */
export const cleanupItemLeftovers = (skuPrefix: string): Promise<void> => deleteItemLeftovers(skuPrefix);
