import type { ItemStatus, Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { deleteItems } from "../../inventory/fg/fg-item.fixture.js";
import { fx as forecastFx } from "../forecast.fixture.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

/*
 * Item master test fixtures for the RM planning tests (plan T13, N4). The old tests wrote
 * raw_materials, rm_stocks, rm_issuances, finish_goods, and their FG twins. An RM is now an item with an
 * RM role row (raw_material_details), its monthly usage is item_issuances, and its stock is item_stocks
 * (IM2, IM8). This file keeps the call shapes of the old fixtures (`fx.rawMaterial.create`,
 * `fx.rMStock.create`, ...) so the tests state the same scenarios on the new tables. `barcode` and `code`
 * stay the wire names of the SKU (IM1); `rm_id` and `fg_id` are the item id.
 */

type RelationKeys = Record<string, string>;
const KEY_MAP: RelationKeys = { rm_id: "item_id", fg_id: "item_id", rm: "item", fg: "item", barcode: "sku", code: "sku" };

/** Old where shape (barcode, code, rm: {...}, fg: {...}, rm_id, fg_id) to the item shape. */
const mapWhere = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(mapWhere);
    if (value === null || typeof value !== "object" || value instanceof Date) return value;
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
        const target = KEY_MAP[key] ?? key;
        const mapped = mapWhere(inner);
        // A relation filter already written on the role row (`rm: { item: {...} }`) unwraps to the item.
        out[target] = target === "item" && mapped !== null && typeof mapped === "object" && "item" in (mapped as object)
            ? (mapped as Record<string, unknown>).item
            : mapped;
    }
    return out;
};

export type FxRmCreate = {
    id?: string;
    barcode?: string | null;
    slug: string;
    name: string;
    status?: ItemStatus;
    is_others?: boolean;
    unit_id?: number | null;
    raw_mat_categories_id?: number | null;
    category_id?: number | null;
    updated_by?: string | null;
    deleted_at?: Date | null;
    /**
     * The old pair: an RM paired with an FG. In the item master the pair is one item with both roles (IM2),
     * so this adds the RM role to the FG item and returns that item. barcode, slug, and name are ignored.
     */
    paired_fg_id?: string | null;
};

export type FxRm = {
    id: string;
    slug: string;
    barcode: string;
    sku: string;
    name: string;
    status: ItemStatus;
    is_others: boolean;
    unit_id: number | null;
    category_id: number | null;
    deleted_at: Date | null;
    updated_by: string | null;
};

type ItemRow = { id: string; slug: string; sku: string; name: string; status: ItemStatus; is_others: boolean; unit_id: number | null; category_id: number | null; deleted_at: Date | null; updated_by: string | null };

const asRm = (item: ItemRow): FxRm => ({ ...item, barcode: item.sku });

const rmItemData = (data: FxRmCreate): Prisma.ItemUncheckedCreateInput => ({
    ...(data.id ? { id: data.id } : {}),
    sku: data.barcode ?? data.slug,
    slug: data.slug,
    name: data.name,
    status: data.status ?? "ACTIVE",
    is_others: data.is_others ?? false,
    unit_id: data.unit_id ?? null,
    category_id: data.category_id ?? data.raw_mat_categories_id ?? null,
    updated_by: data.updated_by ?? null,
    deleted_at: data.deleted_at ?? null,
});

type RmUpdate = Partial<Omit<FxRmCreate, "barcode" | "raw_mat_categories_id">> & { barcode?: string };

const itemUpdate = (data: RmUpdate): Prisma.ItemUncheckedUpdateManyInput => ({
    ...(data.id !== undefined ? { id: data.id } : {}),
    ...(data.barcode !== undefined ? { sku: data.barcode } : {}),
    ...(data.slug !== undefined ? { slug: data.slug } : {}),
    ...(data.name !== undefined ? { name: data.name } : {}),
    ...(data.status !== undefined ? { status: data.status } : {}),
    ...(data.is_others !== undefined ? { is_others: data.is_others } : {}),
    ...(data.unit_id !== undefined ? { unit_id: data.unit_id } : {}),
    ...(data.category_id !== undefined ? { category_id: data.category_id } : {}),
    ...(data.updated_by !== undefined ? { updated_by: data.updated_by } : {}),
    ...(data.deleted_at !== undefined ? { deleted_at: data.deleted_at } : {}),
});

/** Rows that restrict an RM item and that a test fixture never needs to keep. */
const deleteRmChildren = async (ids: string[]): Promise<void> => {
    if (ids.length === 0) return;
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: { rm_id: { in: ids } } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: ids } } });
    await prisma.rMForecast.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMSafetyStock.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMNeedOverride.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.rmPlanningNote.deleteMany({ where: { rm_id: { in: ids } } });
    await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ rm_id: { in: ids } }, { fg_id: { in: ids } }] } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: ids } } });
};

type StockCreate = Omit<Prisma.ItemStockUncheckedCreateInput, "item_id"> & { rm_id: string };
type IssuanceCreate = Omit<Prisma.ItemIssuanceUncheckedCreateInput, "item_id"> & { rm_id: string };

const toStock = (data: StockCreate): Prisma.ItemStockUncheckedCreateInput => {
    const { rm_id: itemId, ...rest } = data;
    return { ...rest, item_id: itemId };
};
const toIssuance = (data: IssuanceCreate): Prisma.ItemIssuanceUncheckedCreateInput => {
    const { rm_id: itemId, ...rest } = data;
    return { ...rest, item_id: itemId };
};

type Where = Record<string, unknown>;

export const fx = {
    ...forecastFx,
    rawMaterial: {
        /** One RM item with its RM role row and its SKU registry row (IM1, IM2). The forecast parameter row stays a separate step. */
        async create({ data }: { data: FxRmCreate }): Promise<FxRm> {
            if (data.paired_fg_id) {
                await prisma.rawMaterialDetail.create({ data: { item_id: data.paired_fg_id } });
                if (data.unit_id) await prisma.item.update({ where: { id: data.paired_fg_id }, data: { unit_id: data.unit_id } });
                return asRm(await prisma.item.findUniqueOrThrow({ where: { id: data.paired_fg_id } }));
            }
            const item = await prisma.item.create({ data: rmItemData(data) });
            await prisma.itemSkuRegistry.create({ data: { sku: item.sku, item_id: item.id } });
            await prisma.rawMaterialDetail.create({ data: { item_id: item.id } });
            return asRm(item);
        },
        /**
         * Adds the RM role to an existing FG item: one item with both roles (IM2), the shape that replaced the
         * old FG/RM pair. The item gets the shared pair unit (an item of both roles has one unit). Its id is both
         * the FG id and the RM id.
         */
        async dualFromFg(fgId: string): Promise<FxRm> {
            await prisma.rawMaterialDetail.create({ data: { item_id: fgId } });
            await givePairUnit(fgId);
            return asRm(await prisma.item.findUniqueOrThrow({ where: { id: fgId } }));
        },
        async createMany({ data }: { data: FxRmCreate[] }): Promise<{ count: number }> {
            const created = await prisma.item.createManyAndReturn({ data: data.map(rmItemData), select: { id: true, sku: true } });
            await prisma.itemSkuRegistry.createMany({ data: created.map((item) => ({ sku: item.sku, item_id: item.id })) });
            await prisma.rawMaterialDetail.createMany({ data: created.map((item) => ({ item_id: item.id })) });
            return { count: created.length };
        },
        async update({ where, data }: { where: { id: string }; data: RmUpdate }): Promise<FxRm> {
            return asRm(await prisma.item.update({ where: { id: where.id }, data: itemUpdate(data) }));
        },
        async updateMany({ where, data }: { where: Where; data: RmUpdate }): Promise<{ count: number }> {
            return prisma.item.updateMany({ where: mapWhere(where) as Prisma.ItemWhereInput, data: itemUpdate(data) });
        },
        /** Update by SKU when the item exists, else create it. The old tests upserted by barcode. */
        async upsert({ where, update, create }: { where: { barcode: string }; update: RmUpdate; create: FxRmCreate }): Promise<FxRm> {
            const found = await prisma.item.findUnique({ where: { sku: where.barcode } });
            if (found) return asRm(await prisma.item.update({ where: { id: found.id }, data: itemUpdate(update) }));
            return fx.rawMaterial.create({ data: create });
        },
        async findFirstOrThrow({ where }: { where: Where }): Promise<FxRm> {
            return asRm(await prisma.item.findFirstOrThrow({ where: mapWhere(where) as Prisma.ItemWhereInput }));
        },
        async findUniqueOrThrow({ where }: { where: { id: string } | { slug: string } }): Promise<FxRm> {
            return asRm(await prisma.item.findUniqueOrThrow({ where }));
        },
        // `select` is accepted for the old call shape; the full FxRm is returned.
        async findMany({ where }: { where: Where; select?: Where }): Promise<FxRm[]> {
            return (await prisma.item.findMany({ where: mapWhere(where) as Prisma.ItemWhereInput })).map(asRm);
        },
        async count({ where }: { where: Where }): Promise<number> {
            return prisma.item.count({ where: mapWhere(where) as Prisma.ItemWhereInput });
        },
        /** Removes the RM items and every test child row that restricts them. */
        async deleteMany({ where }: { where: Where }): Promise<void> {
            const itemWhere = mapWhere(where) as Prisma.ItemWhereInput;
            const ids = (await prisma.item.findMany({ where: itemWhere, select: { id: true } })).map((row) => row.id);
            // Chunks keep each statement under the Postgres bind-parameter limit (a report test seeds 50,000 items).
            for (let offset = 0; offset < ids.length; offset += 5_000) {
                const chunk = ids.slice(offset, offset + 5_000);
                await deleteRmChildren(chunk);
                await deleteItems({ id: { in: chunk } });
            }
        },
    },
    finishGood: {
        ...forecastFx.finishGood,
        async findFirstOrThrow({ where }: { where: Where }) {
            const item = await prisma.item.findFirstOrThrow({ where: mapWhere(where) as Prisma.ItemWhereInput });
            return { ...item, code: item.sku };
        },
        /** The old unique keys: id, code (the SKU), or slug. */
        async findUniqueOrThrow({ where }: { where: { id?: string; code?: string; slug?: string } }) {
            const item = await prisma.item.findFirstOrThrow({
                where: { ...(where.id ? { id: where.id } : {}), ...(where.code ? { sku: where.code } : {}), ...(where.slug ? { slug: where.slug } : {}) },
            });
            return { ...item, code: item.sku };
        },
        async deleteMany({ where }: { where: Where }): Promise<void> {
            const ids = (await prisma.item.findMany({ where: mapWhere(where) as Prisma.ItemWhereInput, select: { id: true } })).map((row) => row.id);
            for (let offset = 0; offset < ids.length; offset += 5_000) {
                const chunk = ids.slice(offset, offset + 5_000);
                await prisma.fGSafetyStock.deleteMany({ where: { fg_id: { in: chunk } } });
                await deleteRmChildren(chunk);
                await deleteItems({ id: { in: chunk } });
            }
        },
        async delete({ where }: { where: { id: string } }): Promise<void> {
            await fx.finishGood.deleteMany({ where });
        },
    },
    rMStock: {
        async create({ data }: { data: StockCreate }): Promise<void> {
            await prisma.itemStock.create({ data: toStock(data) });
        },
        async createMany({ data }: { data: StockCreate[] }): Promise<{ count: number }> {
            return prisma.itemStock.createMany({ data: data.map(toStock) });
        },
        async upsert({ where, create, update }: { where: { rm_stock_period_unique: { rm_id: string; location_id: string; stock_condition: "GOOD" | "HOLD" | "REJECT"; period_month: Date } }; create: Omit<StockCreate, "stock_condition"> & { stock_condition?: "GOOD" | "HOLD" | "REJECT" }; update: { qty: number } }): Promise<void> {
            const key = where.rm_stock_period_unique;
            await prisma.itemStock.upsert({
                where: { item_stock_period_unique: { item_id: key.rm_id, location_id: key.location_id, stock_condition: key.stock_condition, period_month: key.period_month } },
                create: toStock(create as StockCreate),
                update,
            });
        },
        async deleteMany({ where }: { where: Where }): Promise<{ count: number }> {
            return prisma.itemStock.deleteMany({ where: mapWhere(where) as Prisma.ItemStockWhereInput });
        },
    },
    fGStock: {
        ...forecastFx.fGStock,
        async updateMany({ where, data }: { where: Where; data: Prisma.ItemStockUncheckedUpdateManyInput }): Promise<{ count: number }> {
            return prisma.itemStock.updateMany({ where: mapWhere(where) as Prisma.ItemStockWhereInput, data });
        },
        async deleteMany({ where }: { where: Where }): Promise<{ count: number }> {
            return prisma.itemStock.deleteMany({ where: mapWhere(where) as Prisma.ItemStockWhereInput });
        },
    },
    rMIssuance: {
        async create({ data }: { data: IssuanceCreate }): Promise<void> {
            await prisma.itemIssuance.create({ data: toIssuance(data) });
        },
        async createMany({ data }: { data: IssuanceCreate[] }): Promise<{ count: number }> {
            return prisma.itemIssuance.createMany({ data: data.map(toIssuance) });
        },
        async count({ where }: { where?: Where } = {}): Promise<number> {
            return prisma.itemIssuance.count({ where: mapWhere(where ?? {}) as Prisma.ItemIssuanceWhereInput });
        },
        async deleteMany({ where }: { where: Where }): Promise<{ count: number }> {
            return prisma.itemIssuance.deleteMany({ where: mapWhere(where) as Prisma.ItemIssuanceWhereInput });
        },
    },
    fGIssuance: {
        ...forecastFx.fGIssuance,
        async deleteMany({ where }: { where: Where }): Promise<{ count: number }> {
            return prisma.itemIssuance.deleteMany({ where: mapWhere(where) as Prisma.ItemIssuanceWhereInput });
        },
    },
};
