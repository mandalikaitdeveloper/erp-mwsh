import type { ItemStatus, StockCondition, WarehouseStockRole } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { ensureQcWarehouse } from "../../fixtures/qc-warehouse.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";

// Shared fixture of the FG item Forecast suites (S8, docs/modules/forecast/fg-items): FG items with a parameter row,
// item issuance, item stock balances at Warehouses and outlets, and the forecast rows of both keys. Every row of one
// suite carries one prefix, so cleanup is scoped. Test code only.
export const ITEM_FORECAST_ACTOR = "item-forecast-fixture@test.local";

export type ItemForecastFixtureOptions = {
    /** Prefix of every sku, code, and slug of the suite. */
    prefix: string;
    /** SKUs outside the prefix that the suite needs (a test that matches a fixed SKU, such as AC13). */
    extraSkus?: string[];
};

export type FgItemInput = {
    suffix: string;
    status?: ItemStatus;
    deleted?: boolean;
    isOthers?: boolean;
    /** Parameter row with the defaults (default true, the run needs it for z and lead time). */
    withParam?: boolean;
    /** Full sku; default `<prefix><suffix>`. */
    sku?: string;
};

export type FgItemFixture = { id: string; sku: string };

const slugOf = (value: string): string => value.toLowerCase();

export function itemForecastFixture({ prefix, extraSkus = [] }: ItemForecastFixtureOptions) {
    const upper = prefix.toUpperCase();
    const channelPrefix = `${upper.replace(/[^A-Z0-9]/g, "_")}CH_`;

    async function category(): Promise<number> {
        const slug = `${slugOf(prefix)}kategori`;
        const row = await prisma.itemCategory.upsert({
            where: { slug },
            create: { slug, name: `${upper}KATEGORI` },
            update: {},
        });
        return row.id;
    }

    async function unit(): Promise<number> {
        const slug = `${slugOf(prefix)}unit`;
        const row = await prisma.unit.upsert({ where: { slug }, create: { slug, name: `${upper}UNIT` }, update: {} });
        return row.id;
    }

    async function size(): Promise<number> {
        const value = 9901;
        const row = await prisma.finishGoodSize.upsert({ where: { size: value }, create: { size: value }, update: {} });
        return row.id;
    }

    async function cleanup(): Promise<void> {
        const itemWhere = { OR: [{ sku: { startsWith: prefix } }, { sku: { in: extraSkus } }] };
        const where = { item: itemWhere };
        await prisma.forecast.deleteMany({ where });
        await prisma.fGSafetyStock.deleteMany({ where });
        await prisma.finishGoodForecastParam.deleteMany({ where });
        await prisma.itemStockBalance.deleteMany({ where });
        await prisma.itemIssuance.deleteMany({ where });
        await prisma.item.deleteMany({ where: itemWhere });
        await prisma.outlet.deleteMany({ where: { code: { startsWith: upper } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: slugOf(prefix) } } });
        await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: channelPrefix } } });
        await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: slugOf(prefix) } } });
    }

    /** One FG item (type FG, status ACTIVE unless given) with a parameter row keyed by item_id. */
    async function createFgItem(input: FgItemInput): Promise<FgItemFixture> {
        const sku = input.sku ?? `${prefix}${input.suffix}`;
        const item = await prisma.item.create({
            data: {
                sku,
                type: "FG",
                name: `${upper} ${input.suffix}`,
                category_id: await category(),
                unit_id: await unit(),
                size_id: await size(),
                gender: "WOMEN",
                status: input.status ?? "ACTIVE",
                is_others: input.isOthers ?? false,
                deleted_at: input.deleted ? new Date() : null,
                updated_by: ITEM_FORECAST_ACTOR,
            },
            select: { id: true, sku: true },
        });
        if (input.withParam ?? true) {
            await prisma.finishGoodForecastParam.create({
                data: { item_id: item.id, item_type: "FG", z_value: 1.65, lead_time: 30 },
            });
        }
        return item;
    }

    async function createChannel(suffix = "1"): Promise<{ id: number }> {
        return prisma.issuanceChannel.create({
            data: { code: `${channelPrefix}${suffix}`, name: `${upper} channel ${suffix}`, created_by: ITEM_FORECAST_ACTOR },
            select: { id: true },
        });
    }

    async function addIssuance(itemId: string, channelId: number, period: { year: number; month: number }, qty: number): Promise<void> {
        await prisma.itemIssuance.create({
            data: { item_id: itemId, item_type: "FG", channel_id: channelId, year: period.year, month: period.month, qty, created_by: ITEM_FORECAST_ACTOR },
        });
    }

    /** `months` consecutive months ending at the anchor, all with the same quantity, on one channel. */
    async function addIssuanceSeries(itemId: string, channelId: number, endsAt: { year: number; month: number }, months: number, qty: number): Promise<void> {
        for (let offset = 0; offset < months; offset += 1) {
            const index = endsAt.year * 12 + (endsAt.month - 1) - offset;
            await addIssuance(itemId, channelId, { year: Math.floor(index / 12), month: (index % 12) + 1 }, qty);
        }
    }

    /** IN_TRANSIT is the one system Warehouse "Dalam Perjalanan" (ADR 0009) and QC_INCOMING the one QC Warehouse (BR35); the others are created with the prefix. */
    async function createWarehouse(suffix: string, role: WarehouseStockRole = "STANDARD", deleted = false): Promise<{ id: string }> {
        if (role === "IN_TRANSIT") return ensureSystemWarehouse();
        if (role === "QC_INCOMING") return ensureQcWarehouse();
        return prisma.warehouse.create({
            data: {
                slug: `${slugOf(prefix)}wh-${suffix}`,
                name: `${upper} WH ${suffix}`,
                type: ["FINISH_GOODS"],
                stock_role: role,
                deleted_at: deleted ? new Date() : null,
            },
            select: { id: true },
        });
    }

    async function createOutlet(suffix: string): Promise<{ id: string }> {
        return prisma.outlet.create({
            data: { slug: `${slugOf(prefix)}out-${suffix}`, code: `${upper}${suffix}`, name: `${upper} Outlet ${suffix}` },
            select: { id: true },
        });
    }

    async function setWarehouseStock(itemId: string, warehouseId: string, qty: number, condition: StockCondition = "GOOD"): Promise<void> {
        await prisma.itemStockBalance.create({ data: { item_id: itemId, item_type: "FG", warehouse_id: warehouseId, stock_condition: condition, qty } });
    }

    async function setOutletStock(itemId: string, outletId: string, qty: number, condition: StockCondition = "GOOD"): Promise<void> {
        await prisma.itemStockBalance.create({ data: { item_id: itemId, item_type: "FG", outlet_id: outletId, stock_condition: condition, qty } });
    }

    return { cleanup, createFgItem, createChannel, addIssuance, addIssuanceSeries, createWarehouse, createOutlet, setWarehouseStock, setOutletStock };
}
