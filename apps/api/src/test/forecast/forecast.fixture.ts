import type { GENDER, ItemStatus, Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { deleteItems } from "../inventory/fg/fg-item.fixture.js";

/*
 * Item master test fixtures for the forecast tests (plan T11, N4). The old tests wrote finish_goods,
 * fg_issuances, and fg_stocks. An FG is now an item with an FG role row, its monthly sales are
 * item_issuances, and its stock is item_stocks (IM2, IM8). This file keeps the call shapes of the old
 * fixtures (`fx.finishGood.update`, `fx.fGIssuance.create`, ...) so the forecast tests state the same
 * scenarios on the new tables. `code` stays the wire name of the SKU (IM1).
 */

export type FxFinishGood = {
    id: string;
    category_id: number | null;
    code: string;
    slug: string;
    name: string;
    status: ItemStatus;
    is_others: boolean;
    deleted_at: Date | null;
};

type FxFgCreate = {
    id?: string;
    code: string;
    slug: string;
    name: string;
    updated_by?: string | null;
    status?: ItemStatus;
    is_others?: boolean;
    category_id?: number | null;
    size_id?: number | null;
    gender?: GENDER;
    deleted_at?: Date | null;
};

type FxFgUpdate = Partial<Pick<FxFgCreate, "code" | "name" | "status" | "is_others" | "category_id" | "deleted_at" | "size_id" | "gender">>;

type FxFgWhere = { id: string } | { id: { in: string[] } };

type FxIssuanceCreate = Omit<Prisma.ItemIssuanceUncheckedCreateInput, "item_id"> & { fg_id: string };
type FxIssuanceWhere = { fg_id: string; year?: number; month?: number } | { fg_id_channel_id_year_month: { fg_id: string; channel_id: number; year: number; month: number } };
type FxStockCreate = Omit<Prisma.ItemStockUncheckedCreateInput, "item_id"> & { fg_id: string };

const asFinishGood = (item: { id: string; category_id: number | null; sku: string; slug: string; name: string; status: ItemStatus; is_others: boolean; deleted_at: Date | null }): FxFinishGood => ({
    id: item.id,
    category_id: item.category_id,
    code: item.sku,
    slug: item.slug,
    name: item.name,
    status: item.status,
    is_others: item.is_others,
    deleted_at: item.deleted_at,
});

const itemWhere = (where: FxFgWhere): Prisma.ItemWhereInput => ({ id: where.id });
const detailWhere = (where: FxFgWhere): Prisma.FinishGoodDetailWhereInput => ({ item_id: where.id });

const splitUpdate = (data: FxFgUpdate): { item: Prisma.ItemUncheckedUpdateManyInput; detail: Prisma.FinishGoodDetailUncheckedUpdateManyInput } => ({
    item: {
        ...(data.code !== undefined ? { sku: data.code } : {}),
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.is_others !== undefined ? { is_others: data.is_others } : {}),
        ...(data.category_id !== undefined ? { category_id: data.category_id } : {}),
        ...(data.deleted_at !== undefined ? { deleted_at: data.deleted_at } : {}),
    },
    detail: {
        ...(data.size_id !== undefined ? { size_id: data.size_id } : {}),
        ...(data.gender !== undefined ? { gender: data.gender } : {}),
    },
});

const updateFinishGoods = async (where: FxFgWhere, data: FxFgUpdate): Promise<number> => {
    const { item, detail } = splitUpdate(data);
    let count = 0;
    if (Object.keys(item).length > 0) count = (await prisma.item.updateMany({ where: itemWhere(where), data: item })).count;
    if (Object.keys(detail).length > 0) {
        const touched = await prisma.finishGoodDetail.updateMany({ where: detailWhere(where), data: detail });
        count = Math.max(count, touched.count);
    }
    return count;
};

const toItemIssuance = (data: FxIssuanceCreate): Prisma.ItemIssuanceUncheckedCreateInput => {
    const { fg_id: itemId, ...rest } = data;
    return { ...rest, item_id: itemId };
};

const toItemStock = (data: FxStockCreate): Prisma.ItemStockUncheckedCreateInput => {
    const { fg_id: itemId, ...rest } = data;
    return { ...rest, item_id: itemId };
};

const issuanceWhere = (where: FxIssuanceWhere): Prisma.ItemIssuanceWhereInput =>
    "fg_id" in where
        ? { item_id: where.fg_id, ...(where.year !== undefined ? { year: where.year } : {}), ...(where.month !== undefined ? { month: where.month } : {}) }
        : {
              item_id: where.fg_id_channel_id_year_month.fg_id,
              channel_id: where.fg_id_channel_id_year_month.channel_id,
              year: where.fg_id_channel_id_year_month.year,
              month: where.fg_id_channel_id_year_month.month,
          };

export const fx = {
    finishGood: {
        /** One FG item with its FG role row. The forecast parameter row stays a separate step, as in the old tests. */
        async create({ data }: { data: FxFgCreate }): Promise<FxFinishGood> {
            const item = await prisma.item.create({
                data: {
                    ...(data.id ? { id: data.id } : {}),
                    sku: data.code,
                    slug: data.slug,
                    name: data.name,
                    status: data.status ?? "ACTIVE",
                    is_others: data.is_others ?? false,
                    category_id: data.category_id ?? null,
                    deleted_at: data.deleted_at ?? null,
                    updated_by: data.updated_by ?? null,
                },
            });
            await prisma.itemSkuRegistry.create({ data: { sku: item.sku, item_id: item.id } });
            await prisma.finishGoodDetail.create({ data: { item_id: item.id, size_id: data.size_id ?? null, gender: data.gender ?? "UNISEX" } });
            return asFinishGood(item);
        },
        /** Bulk insert of FG items with their role rows (D09); no forecast parameter rows. */
        async createMany({ data }: { data: FxFgCreate[] }): Promise<{ count: number }> {
            const created = await prisma.item.createManyAndReturn({
                data: data.map((row) => ({
                    ...(row.id ? { id: row.id } : {}),
                    sku: row.code,
                    slug: row.slug,
                    name: row.name,
                    status: row.status ?? "ACTIVE",
                    is_others: row.is_others ?? false,
                    category_id: row.category_id ?? null,
                    deleted_at: row.deleted_at ?? null,
                    updated_by: row.updated_by ?? null,
                })),
                select: { id: true, sku: true },
            });
            await prisma.itemSkuRegistry.createMany({ data: created.map((item) => ({ sku: item.sku, item_id: item.id })) });
            const bySku = new Map(data.map((row) => [row.code, row]));
            await prisma.finishGoodDetail.createMany({
                data: created.map((item) => ({
                    item_id: item.id,
                    size_id: bySku.get(item.sku)?.size_id ?? null,
                    gender: bySku.get(item.sku)?.gender ?? "UNISEX",
                })),
            });
            return { count: created.length };
        },
        async update({ where, data }: { where: { id: string }; data: FxFgUpdate }): Promise<void> {
            await updateFinishGoods(where, data);
        },
        async updateMany({ where, data }: { where: FxFgWhere; data: FxFgUpdate }): Promise<{ count: number }> {
            return { count: await updateFinishGoods(where, data) };
        },
        /** Ids of the FG items with a SKU prefix. */
        async findMany({ where }: { where: { code: { startsWith: string } }; select?: { id: true } }): Promise<Array<{ id: string }>> {
            return prisma.item.findMany({ where: { sku: { startsWith: where.code.startsWith } }, select: { id: true } });
        },
        async findUniqueOrThrow({ where }: { where: { id: string } }): Promise<FxFinishGood> {
            return asFinishGood(await prisma.item.findUniqueOrThrow({ where: { id: where.id } }));
        },
    },
    fGIssuance: {
        async create({ data }: { data: FxIssuanceCreate }): Promise<void> {
            await prisma.itemIssuance.create({ data: toItemIssuance(data) });
        },
        async createMany({ data }: { data: FxIssuanceCreate[] }): Promise<{ count: number }> {
            return prisma.itemIssuance.createMany({ data: data.map(toItemIssuance) });
        },
        async update({ where, data }: { where: FxIssuanceWhere; data: Prisma.ItemIssuanceUncheckedUpdateInput }): Promise<void> {
            await prisma.itemIssuance.updateMany({ where: issuanceWhere(where), data });
        },
        async updateMany({ where, data }: { where: FxIssuanceWhere; data: Prisma.ItemIssuanceUncheckedUpdateInput }): Promise<{ count: number }> {
            return prisma.itemIssuance.updateMany({ where: issuanceWhere(where), data });
        },
    },
    fGStock: {
        async create({ data }: { data: FxStockCreate }): Promise<void> {
            await prisma.itemStock.create({ data: toItemStock(data) });
        },
        async createMany({ data }: { data: FxStockCreate[] }): Promise<{ count: number }> {
            return prisma.itemStock.createMany({ data: data.map(toItemStock) });
        },
    },
};

/** Removes the FG items of a SKU prefix with every test child row (forecasts, parameters, stock, sales, roles). */
export async function deleteFgItems(skuPrefix: string): Promise<void> {
    const items = await prisma.item.findMany({ where: { sku: { startsWith: skuPrefix } }, select: { id: true } });
    const ids = items.map((item) => item.id);
    if (ids.length > 0) await prisma.fGSafetyStock.deleteMany({ where: { fg_id: { in: ids } } });
    await deleteItems({ sku: { startsWith: skuPrefix } });
    // A test that renamed a SKU leaves its first SKU in the registry (IM1: production never deletes it).
    if (ids.length > 0) await prisma.itemSkuRegistry.deleteMany({ where: { item_id: { in: ids } } });
}
