import { Prisma } from "@prisma/client";
import type { ForecastModel, ForecastRole, ForecastStatus, ItemStatus, StockCondition } from "@prisma/client";
import prisma from "../../../../config/prisma.js";

// Shared fixture of the RM planning suites on items (S3b-1, docs/modules/forecast/rm-items): RM and FG items, units with
// a conversion, recipes with line units, item forecast rows, FG safety rows, live item stock, and the pinned forecast
// settings. Every row of one suite carries one prefix, so cleanup is scoped. Test code only.
export const ITEM_PLANNING_ACTOR = "item-planning-fixture@test.local";

export type PlanningFgInput = {
    /** Full SKU; the fixture does not add the prefix, so a test can use a fixed SKU such as `KTP-GOR`. */
    sku: string;
    planPurchase?: boolean;
    status?: ItemStatus;
    isOthers?: boolean;
    /** FG size (an FG item always has one); default 30. */
    size?: number;
    group?: { id: string; role: ForecastRole };
};

export type PlanningRmInput = {
    sku: string;
    /** Unit name without the prefix; default `KG`. */
    unit?: string;
    conversionId?: number;
};

export type ConversionLevelSpec = readonly [parent: string, parentQuantity: number, child: string, childQuantity: number];

export type ForecastRowInput = {
    base: number;
    final?: number;
    model?: ForecastModel;
    status?: ForecastStatus;
    actionable?: boolean;
    systemRatio?: number;
};

export type SafetyRowInput = { quantity: number; ratio?: number; additional?: number; avg?: number };

export const anchorDate = (month: number, year: number): Date => new Date(Date.UTC(year, month - 1, 1));

type PinnedSetting = Record<string, boolean | number | string>;

export function itemPlanningFixture(prefix: string) {
    const upper = prefix.toUpperCase();
    const slugOf = (value: string): string => `${prefix}${value}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    let previousSetting: PinnedSetting | null = null;
    // True once `pinSetting` has looked at the row: `previousSetting` null then means "no row existed" (T06).
    let settingSaved = false;

    // No id cache: `bun test --serial` shares this fixture between files, and a reset can delete the unit in between (#890).
    async function unit(name: string): Promise<number> {
        const slug = slugOf(`unit-${name}`);
        const row = await prisma.unit.upsert({ where: { slug }, create: { slug, name: `${upper}${name}` }, update: {} });
        return row.id;
    }

    async function category(type: "FG" | "RM"): Promise<number> {
        const slug = slugOf(`kategori-${type}`);
        const row = await prisma.itemCategory.upsert({ where: { slug }, create: { slug, name: `${upper}KATEGORI-${type}` }, update: {} });
        return row.id;
    }

    async function sizeId(size: number): Promise<number> {
        const row = await prisma.finishGoodSize.upsert({ where: { size }, create: { size }, update: {} });
        return row.id;
    }

    /** A unit conversion from level specs; the unit names get the prefix. Returns the conversion and the unit ids by name. */
    async function createConversion(name: string, base: string, levels: readonly ConversionLevelSpec[]): Promise<{ conversionId: number; units: Record<string, number> }> {
        const names = [...new Set([base, ...levels.flatMap(([parent, , child]) => [parent, child])])];
        const units: Record<string, number> = {};
        for (const unitName of names) units[unitName] = await unit(unitName);
        const idOf = (unitName: string): number => units[unitName] ?? 0;
        const conversion = await prisma.unitConversion.create({
            data: {
                name: `${upper}${name}`,
                base_unit_id: idOf(base),
                levels: {
                    create: levels.map(([parent, parentQuantity, child, childQuantity]) => ({
                        parent_unit_id: idOf(parent),
                        child_unit_id: idOf(child),
                        parent_quantity: parentQuantity,
                        child_quantity: childQuantity,
                    })),
                },
            },
            select: { id: true },
        });
        return { conversionId: conversion.id, units };
    }

    async function createRm(input: PlanningRmInput): Promise<{ id: string; sku: string }> {
        return prisma.item.create({
            data: {
                sku: input.sku,
                type: "RM",
                name: `${upper} ${input.sku}`,
                category_id: await category("RM"),
                unit_id: await unit(input.unit ?? "KG"),
                unit_conversion_id: input.conversionId ?? null,
                updated_by: ITEM_PLANNING_ACTOR,
            },
            select: { id: true, sku: true },
        });
    }

    async function createFg(input: PlanningFgInput): Promise<{ id: string; sku: string }> {
        const item = await prisma.item.create({
            data: {
                sku: input.sku,
                type: "FG",
                name: `${upper} ${input.sku}`,
                category_id: await category("FG"),
                unit_id: await unit("PCS"),
                size_id: await sizeId(input.size ?? 30),
                gender: "WOMEN",
                status: input.status ?? "ACTIVE",
                is_others: input.isOthers ?? false,
                plan_purchase: input.planPurchase ?? false,
                updated_by: ITEM_PLANNING_ACTOR,
            },
            select: { id: true, sku: true },
        });
        await prisma.finishGoodForecastParam.create({
            data: {
                item_id: item.id,
                item_type: "FG",
                z_value: 1.65,
                lead_time: 30,
                forecast_group_id: input.group?.id ?? null,
                forecast_role: input.group?.role ?? null,
            },
        });
        return item;
    }

    async function createGroup(suffix: string): Promise<{ id: string }> {
        return prisma.forecastGroup.create({
            data: { name: `${upper}GROUP-${suffix}`, name_key: `${slugOf("group")}-${suffix}`.toLowerCase(), created_by: ITEM_PLANNING_ACTOR },
            select: { id: true },
        });
    }

    /** Item issuance of an FG item in one month; the sales of M−1 rank its group. */
    async function addIssuance(
        itemId: string,
        period: { year: number; month: number },
        qty: number,
        options: { itemType?: "FG" | "RM"; channel?: string } = {},
    ): Promise<void> {
        const code = `${upper.replace(/[^A-Z0-9]/g, "_")}CH_${options.channel ?? "1"}`;
        const channel = await prisma.issuanceChannel.upsert({
            where: { code },
            create: { code, name: `${upper} channel`, created_by: ITEM_PLANNING_ACTOR },
            update: {},
            select: { id: true },
        });
        await prisma.itemIssuance.create({
            data: { item_id: itemId, item_type: options.itemType ?? "FG", channel_id: channel.id, year: period.year, month: period.month, qty, created_by: ITEM_PLANNING_ACTOR },
        });
    }

    /** A recipe with its lines; a line without `unitId` uses the item unit of its component. */
    async function setRecipe(
        fgId: string,
        lines: Array<{ componentId: string; quantity: number; unitId?: number; useSizeCalc?: boolean }>,
    ): Promise<void> {
        await prisma.productionRecipe.create({
            data: {
                item_id: fgId,
                item_type: "FG",
                created_by: ITEM_PLANNING_ACTOR,
                lines: {
                    create: lines.map((line) => ({
                        component_item_id: line.componentId,
                        quantity: line.quantity,
                        unit_id: line.unitId ?? null,
                        use_size_calc: line.useSizeCalc ?? false,
                    })),
                },
            },
        });
    }

    async function setForecast(itemId: string, month: number, year: number, row: ForecastRowInput): Promise<void> {
        await prisma.forecast.create({
            data: {
                item_id: itemId,
                item_type: "FG",
                month,
                year,
                base_forecast: new Prisma.Decimal(row.base),
                final_forecast: new Prisma.Decimal(row.final ?? row.base),
                model_used: row.model ?? "LINEAR_REGRESSION",
                status: row.status ?? "DRAFT",
                is_actionable: row.actionable ?? false,
                system_ratio: row.systemRatio === undefined ? null : new Prisma.Decimal(row.systemRatio),
                forecast_for: anchorDate(month, year),
                generated_in: anchorDate(month, year),
            },
        });
    }

    /** A stored RM engine row of an item (the `rm_forecasts` row of `item_id`). */
    async function setRmForecast(
        itemId: string,
        itemType: "FG" | "RM",
        month: number,
        year: number,
        row: { base: number; final?: number; status?: ForecastStatus; actionable?: boolean },
    ): Promise<void> {
        await prisma.rMForecast.create({
            data: {
                item_id: itemId,
                item_type: itemType,
                month,
                year,
                base_forecast: new Prisma.Decimal(row.base),
                final_forecast: new Prisma.Decimal(row.final ?? row.base),
                status: row.status ?? "DRAFT",
                is_actionable: row.actionable ?? false,
                forecast_for: anchorDate(month, year),
                generated_in: anchorDate(month, year),
            },
        });
    }

    /** The forecast parameter row of an item with its safety % (BR25). */
    async function setSafetyPercentage(itemId: string, itemType: "FG" | "RM", percentage: number): Promise<void> {
        await prisma.rawMaterialForecastParam.create({
            data: { item_id: itemId, item_type: itemType, safety_percentage: new Prisma.Decimal(percentage) },
        });
    }

    async function setSafety(itemId: string, month: number, year: number, row: SafetyRowInput): Promise<void> {
        await prisma.fGSafetyStock.create({
            data: {
                item_id: itemId,
                item_type: "FG",
                month,
                year,
                mean_absolute_error: new Prisma.Decimal(0),
                safety_stock_quantity: new Prisma.Decimal(row.quantity),
                safety_stock_ratio: new Prisma.Decimal(row.ratio ?? 0),
                additional_ratio: new Prisma.Decimal(row.additional ?? 0),
                avg_forecast: row.avg === undefined ? null : new Prisma.Decimal(row.avg),
                z_value_used: new Prisma.Decimal(1.65),
            },
        });
    }

    /** A preferred supplier of an item (BR10); the supplier code carries the prefix, so cleanup is scoped. */
    async function addSupplier(itemId: string, suffix: string, kind: { fragrance?: boolean; source: "LOCAL" | "IMPORT"; leadTime?: number }): Promise<void> {
        const supplier = await prisma.supplier.create({
            data: {
                code: `${upper}S${suffix}`,
                name: `${upper}S ${suffix}`,
                slug: slugOf(`supplier-${suffix}`),
                is_fragrance: kind.fragrance ?? false,
                source: kind.source,
            },
            select: { id: true },
        });
        await prisma.itemSupplier.create({
            data: { item_id: itemId, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true, lead_time: kind.leadTime ?? null },
        });
    }

    /** Live GOOD stock of an item in one STANDARD Warehouse (BR8). The Warehouse is looked up each call (#890). */
    async function setStock(itemId: string, itemType: "FG" | "RM", qty: number, condition: StockCondition = "GOOD"): Promise<void> {
        const slug = slugOf("wh");
        const warehouseId = (await prisma.warehouse.findUnique({ where: { slug }, select: { id: true } }))?.id
            ?? (await prisma.warehouse.create({
                data: { slug, name: `${upper} WH`, type: itemType === "RM" ? ["RAW_MATERIAL"] : ["FINISH_GOODS"], stock_role: "STANDARD" },
                select: { id: true },
            })).id;
        await prisma.itemStockBalance.create({ data: { item_id: itemId, item_type: itemType, warehouse_id: warehouseId, stock_condition: condition, qty } });
    }

    /**
     * Pin the forecast settings row for one test: FG Forecast active (or not), Gudang safety off. The previous row comes
     * back with `restoreSetting`.
     */
    async function pinSetting(values: { fgForecastActive?: boolean; top6Percentage?: number; othersPercentage?: number } = {}): Promise<void> {
        const columns = {
            fg_forecast_active: values.fgForecastActive ?? true,
            safety_window_months: 4,
            warehouse_safety_top6_percentage: values.top6Percentage ?? 0,
            warehouse_safety_top6_sales_window_months: 1,
            warehouse_safety_top6_application_months: 12,
            warehouse_safety_others_percentage: values.othersPercentage ?? 0,
            warehouse_safety_others_sales_window_months: 1,
            warehouse_safety_others_application_months: 12,
        };
        if (!settingSaved) {
            previousSetting = await prisma.forecastSetting.findUnique({
                where: { id: 1 },
                select: Object.fromEntries(Object.keys(columns).map((key) => [key, true])),
            }) as PinnedSetting | null;
            settingSaved = true;
        }
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...columns }, update: columns });
    }

    async function restoreSetting(): Promise<void> {
        if (!settingSaved) return;
        // No row before the test: delete the row the fixture created instead of leaving the pinned values.
        if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
        else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        previousSetting = null;
        settingSaved = false;
    }

    async function cleanup(): Promise<void> {
        const itemWhere = { sku: { startsWith: prefix } };
        const where = { item: itemWhere };
        // S3b-1 planning rows of the items (Restrict FKs go before the items; configuration rows cascade).
        await prisma.rMWorkOrderChange.deleteMany({ where });
        await prisma.rMRecommendationCorrection.deleteMany({ where });
        await prisma.rMWorkOrder.deleteMany({ where });
        await prisma.rmPlanningNoteRevision.deleteMany({ where });
        await prisma.rmPlanningNote.deleteMany({ where });
        await prisma.rMNeedOverride.deleteMany({ where });
        await prisma.rMPlanningVisibility.deleteMany({ where });
        await prisma.rawMaterialForecastParam.deleteMany({ where });
        await prisma.rMForecast.deleteMany({ where });
        await prisma.rMSafetyStock.deleteMany({ where });
        await prisma.rmForecastModelDecision.deleteMany({ where });
        await prisma.itemSupplier.deleteMany({ where });
        await prisma.supplier.deleteMany({ where: { code: { startsWith: `${upper}S` } } });
        await prisma.forecast.deleteMany({ where });
        await prisma.fGSafetyStock.deleteMany({ where });
        await prisma.finishGoodForecastParam.deleteMany({ where });
        await prisma.productionRecipe.deleteMany({ where });
        await prisma.itemStockBalance.deleteMany({ where });
        await prisma.itemIssuance.deleteMany({ where });
        await prisma.item.deleteMany({ where: itemWhere });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: slugOf("wh") } } });
        await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: `${upper.replace(/[^A-Z0-9]/g, "_")}CH_` } } });
        await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: slugOf("group") } } });
        await prisma.unitConversion.deleteMany({ where: { name: { startsWith: upper } } });
        await prisma.unit.deleteMany({ where: { slug: { startsWith: slugOf("unit-") } } });
        await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: slugOf("kategori-") } } });
    }

    return { cleanup, pinSetting, restoreSetting, createConversion, createRm, createFg, createGroup, addIssuance, addSupplier, setRecipe, setForecast, setRmForecast, setSafetyPercentage, setSafety, setStock };
}
