import { randomUUID } from "node:crypto";
import prisma from "../src/config/prisma.js";
import { getOrCreateSize, getOrCreateUnit } from "../src/lib/get-or-create.js";
import {
    lockItemStockItems,
    lockItemStockWarehouse,
    postItemStockEntries,
    readItemStockBalances,
    type ItemStockEntry,
} from "../src/lib/item-stock-ledger.js";
import { normalizeSlug } from "../src/lib/utils/normalize-slug.js";
import { hashPassword } from "../src/lib/password.js";
import { assertSeedTarget } from "../src/lib/seed-guard.js";
import { Prisma, type WarehouseType } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { buildIdentityMap } from "../scripts/item-migration/identity-map.js";
import { seedPurchaseChargeCategories } from "./seed-data/purchase-charge-categories.js";
import { seedQcSamplingStandard } from "./seed-data/qc-sampling-standard.js";
import { seedRbac } from "./seed-data/rbac.js";
import fgFixture from "./seed-data/fg.json" with { type: "json" };
import rmFixture from "./seed-data/rm.json" with { type: "json" };
import supplierFixture from "./seed-data/suppliers.json" with { type: "json" };
import supplierMaterialFixture from "./seed-data/supplier-materials.json" with { type: "json" };
import fgRecipeFixture from "./seed-data/fg-recipes.json" with { type: "json" };
import warehouseFixture from "./seed-data/warehouses.json" with { type: "json" };
import outletFixture from "./seed-data/outlets.json" with { type: "json" };
import fgStockFixture from "./seed-data/fg-stocks.json" with { type: "json" };
import rmStockFixture from "./seed-data/rm-stocks.json" with { type: "json" };
import fgIssuanceFixture from "./seed-data/fg-issuances.json" with { type: "json" };
import forecastGrowthFixture from "./seed-data/forecast-growth.json" with { type: "json" };
import outletWarehouseFixture from "./seed-data/outlet-warehouses.json" with { type: "json" };
import { validateSeedFixtures } from "./seed-data/validate-fixtures.js";
import {
    applyForecastGroupSeedPlans,
    buildForecastGroupSeedPlans,
} from "./seed-data/forecast-groups.js";
import {
    resolveSeedEdar,
    toNullablePercentagePoints,
    toPercentagePoints,
} from "./seed-data/forecast-percentages.js";

// Master data comes from real production records extracted by
// `prisma/seed-data/extract-production.ts` (read-only) into the committed JSON
// fixtures imported above, so the seed is reproducible without production
// access. BR16: the FG and RM fixtures fill items (one item per FG and per RM, the FG code or the RM
// barcode is the SKU), item suppliers, production recipes, item issuance, and item stock. The seed
// writes nothing into the legacy tables. Forecast, FGSafetyStock and RMIssuance are intentionally
// not seeded: the application's forecast run derives them from the issuance/stock history.
// Refuse to run unless SEED_TARGET_DB names the database DATABASE_URL points at.
const SEED_TARGET = assertSeedTarget(process.env.DATABASE_URL, process.env.SEED_TARGET_DB);

const SYSTEM_ACTOR = "system@flamboyan.local";

// Validate shape, suffix scope and every reference before the first database write.
const fixtures = validateSeedFixtures({
    "fg.json": fgFixture, "rm.json": rmFixture,
    "suppliers.json": supplierFixture, "supplier-materials.json": supplierMaterialFixture,
    "fg-recipes.json": fgRecipeFixture, "warehouses.json": warehouseFixture,
    "outlets.json": outletFixture, "outlet-warehouses.json": outletWarehouseFixture,
    "fg-stocks.json": fgStockFixture, "rm-stocks.json": rmStockFixture,
    "fg-issuances.json": fgIssuanceFixture, "forecast-growth.json": forecastGrowthFixture,
});
const FINISH_GOODS = fixtures["fg.json"];
const RAW_MATERIALS = fixtures["rm.json"];
const SUPPLIERS = fixtures["suppliers.json"];
const SUPPLIER_MATERIALS = fixtures["supplier-materials.json"];
const FG_RECIPES = fixtures["fg-recipes.json"];
const WAREHOUSES = fixtures["warehouses.json"];
const OUTLETS = fixtures["outlets.json"];
const FG_STOCKS = fixtures["fg-stocks.json"];
const RM_STOCKS = fixtures["rm-stocks.json"];
const FG_ISSUANCES = fixtures["fg-issuances.json"];
const FORECAST_GROWTH = fixtures["forecast-growth.json"];
const OUTLET_WAREHOUSES = fixtures["outlet-warehouses.json"];

// The SKU of an RM item is its barcode, and a SKU is unique across FG and RM items (item BR2). 8 fixture RM
// barcodes equal an FG code (tester paper, atomizer): as in production (D4), those RM are paired with the FG
// of that code. The identity map of the S12a migration script builds the items the same way it does on
// production: a paired RM gets no item and every row of it lands on the item of its FG (release BR1, BR2).
const FG_CODE_BY_LOWER = new Map(FINISH_GOODS.map((fg) => [fg.code.toLowerCase(), fg.code]));
const IDENTITY = buildIdentityMap(
    {
        fgs: FINISH_GOODS.map((fg) => ({ id: fg.code, code: fg.code, name: fg.name, status: fg.status, deleted_at: null })),
        rms: RAW_MATERIALS.map((rm) => ({
            id: rm.slug, barcode: rm.barcode, name: rm.name, paired_fg_id: FG_CODE_BY_LOWER.get(rm.barcode.toLowerCase()) ?? null, deleted_at: null,
        })),
    },
    { sku: new Map(), status: new Map() },
);
const PAIRED_FG_CODES = new Set(RAW_MATERIALS.flatMap((rm) => FG_CODE_BY_LOWER.get(rm.barcode.toLowerCase()) ?? []));
// The item of an RM fixture row: its own item, or the item of its FG when it is paired.
const itemOfRmSlug = (slug: string) => IDENTITY.itemOfRm(slug);

// ItemCategory has a unique slug and no unique name. A FG and an RM category with the same name share one row (item BR5).
const getOrCreateItemCategory = async (tx: Prisma.TransactionClient, name: string): Promise<{ id: number }> => {
    const slug = normalizeSlug(name);
    return tx.itemCategory.upsert({ where: { slug }, create: { slug, name }, update: {}, select: { id: true } });
};

// The opening quantity of one (item, Warehouse) is the closing quantity of its latest fixture period.
const latestStockRows = <T extends { year: number; month: number }>(rows: T[], keyOf: (row: T) => string): T[] => {
    const latest = new Map<string, T>();
    for (const row of rows) {
        const key = keyOf(row);
        const current = latest.get(key);
        if (!current || row.year * 12 + row.month > current.year * 12 + current.month) latest.set(key, row);
    }
    return [...latest.values()];
};

async function main() {
    console.log("Seeding database %s...", SEED_TARGET);
    // Legacy Growth uses fractions (0.25 = 25%); the ERP engine uses points.
    // Upsert only the fixture periods; other years remain user-owned.
    console.log("Seeding Forecast Growth (%d)...", FORECAST_GROWTH.length);
    for (const row of FORECAST_GROWTH) {
        const data = { value: toPercentagePoints(row.value), updated_by: SYSTEM_ACTOR };
        await prisma.forecastPercentage.upsert({
            where: { year_month: { year: row.year, month: row.month } },
            update: data,
            create: { year: row.year, month: row.month, ...data },
        });
    }

    console.log("Seeding RBAC base...");
    await seedRbac(prisma);

    console.log("Seeding RBAC dev fixtures...");
    const purchasingDivision = await prisma.division.upsert({
        where: { slug: "purchasing" },
        update: {},
        create: { name: "Purchasing", slug: "purchasing" },
    });
    // seedRbac skips a Position when its name exists under another slug, so look up by name.
    const findPositionByName = (name: string) =>
        prisma.position.findFirstOrThrow({
            where: { name: { equals: name, mode: "insensitive" } },
            select: { id: true },
        });
    const staffPosition = await findPositionByName("Staff");
    const managerPosition = await findPositionByName("Manager");
    const purchaseStaffPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.fragranceOrder,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.importOrder,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localOrder,
        // BR16: roles with order also hold amend and publish (same grant as migration wo_single_approval).
        PERMISSIONS.purchase.fragranceAmend, PERMISSIONS.purchase.fragrancePublish,
        PERMISSIONS.purchase.importAmend, PERMISSIONS.purchase.importPublish,
        PERMISSIONS.purchase.localAmend, PERMISSIONS.purchase.localPublish,
        PERMISSIONS.purchase.fragranceCandidateCorrection, PERMISSIONS.purchase.importCandidateCorrection, PERMISSIONS.purchase.localCandidateCorrection,
        // Draft editor lookups hit the master endpoints, which require these keys.
        PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead, PERMISSIONS.warehouse.read, PERMISSIONS.item.rmRead,
        // Charge category picker in the draft editor and amend drawer.
        PERMISSIONS.master.chargeCategoryRead,
    ];
    const kepalaPurchasingPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceApprove,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importApprove,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localApprove,
        PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.localCandidateApprove,
    ];
    // Purchasing · Staff and Purchasing · Manager keep the legacy slugs: the
    // charge-category seed and existing dev sessions use them.
    const devRoles = [
        { slug: "staff-purchasing", position_id: staffPosition.id, permissions: purchaseStaffPermissions },
        { slug: "kepala-purchasing", position_id: managerPosition.id, permissions: kepalaPurchasingPermissions },
    ];
    for (const devRole of devRoles) {
        const data = { division_id: purchasingDivision.id, position_id: devRole.position_id, permissions: devRole.permissions };
        await prisma.role.upsert({
            where: { slug: devRole.slug },
            update: data,
            create: { slug: devRole.slug, ...data },
        });
    }

    console.log("Seeding purchase charge categories...");
    await seedPurchaseChargeCategories(prisma);

    console.log("Seeding QC sampling standard...");
    await seedQcSamplingStandard(prisma, SYSTEM_ACTOR);

    console.log("Seeding Developer account...");
    const developerRole = await prisma.role.findUniqueOrThrow({ where: { slug: "developer" } });
    const devEmail = "mikaeladityan.99@gmail.com";
    const seededPassword = await hashPassword("@Laborare11");
    await prisma.account.upsert({
        where: { email: devEmail },
        update: { password: seededPassword, status: "ACTIVE", role_id: developerRole.id },
        create: {
            email: devEmail,
            password: seededPassword,
            status: "ACTIVE",
            role_id: developerRole.id,
            user: { create: { first_name: "Developer" } },
        },
    });

    const purchasingAccountSeeds = [
        { email: "staff-purchasing@flamboyan.local", roleSlug: "staff-purchasing", firstName: "Staff Purchasing" },
        { email: "kepala-purchasing@flamboyan.local", roleSlug: "kepala-purchasing", firstName: "Kepala Purchasing" },
    ] as const;
    console.log("Seeding purchasing accounts (%d)...", purchasingAccountSeeds.length);
    for (const accountSeed of purchasingAccountSeeds) {
        const role = await prisma.role.findUniqueOrThrow({ where: { slug: accountSeed.roleSlug } });
        await prisma.account.upsert({
            where: { email: accountSeed.email },
            update: { password: seededPassword, status: "ACTIVE", role_id: role.id },
            create: {
                email: accountSeed.email,
                password: seededPassword,
                status: "ACTIVE",
                role_id: role.id,
                user: { create: { first_name: accountSeed.firstName } },
            },
        });
    }

    // ─── Suppliers ───
    console.log("Seeding Suppliers (%d)...", SUPPLIERS.length);
    for (const sp of SUPPLIERS) {
        const data = {
            name: sp.name, addresses: sp.addresses, country: sp.country,
            source: sp.source, currency: sp.currency,
            is_fragrance: sp.is_fragrance, updated_by: SYSTEM_ACTOR,
        };
        await prisma.supplier.upsert({
            where: { code: sp.code },
            update: data,
            create: { code: sp.code, slug: sp.slug, ...data },
        });
    }

    // ─── Items: Raw Materials (SKU = barcode) and Finish Goods (SKU = code) ───
    const rmBySlug = new Map(RAW_MATERIALS.map((rm) => [rm.slug, rm]));
    console.log("Seeding Items (%d RM, %d FG)...", IDENTITY.items.filter((item) => item.type === "RM").length, FINISH_GOODS.length);
    const itemIdBySku = new Map<string, string>();
    await prisma.$transaction(async (tx) => {
        for (const planned of IDENTITY.items.filter((item) => item.type === "RM")) {
            const rm = rmBySlug.get(planned.source_id)!;
            const sku = planned.sku!;
            const category = rm.category ? await getOrCreateItemCategory(tx, rm.category) : null;
            const unit = rm.unit ? await getOrCreateUnit(tx, rm.unit) : null;
            if (!category || !unit) throw new Error(`RM ${rm.barcode}: an item needs a category and a unit`);
            const data = {
                name: rm.name, category_id: category.id, unit_id: unit.id, status: "ACTIVE" as const,
                min_stock: rm.min_stock, is_others: rm.is_others, updated_by: SYSTEM_ACTOR,
            };
            const item = await tx.item.upsert({
                where: { sku },
                update: data,
                create: { sku, type: "RM", ...data },
                select: { id: true },
            });
            itemIdBySku.set(sku, item.id);
        }

        for (const fg of FINISH_GOODS) {
            if (fg.size === null) throw new Error(`FG ${fg.code}: an item needs a size`);
            const size = await getOrCreateSize(tx, fg.size);
            const category = await getOrCreateItemCategory(tx, fg.category);
            const unit = fg.unit ? await getOrCreateUnit(tx, fg.unit) : null;
            if (!unit) throw new Error(`FG ${fg.code}: an item needs a unit`);
            const status = IDENTITY.itemOfFg(fg.code).status;
            if (!status) throw new Error(`FG ${fg.code}: an item needs a status`);
            const data = {
                name: fg.name, gender: fg.gender, status, size_id: size.id, category_id: category.id,
                unit_id: unit.id, description: fg.description, updated_by: SYSTEM_ACTOR,
                // BR6: an FG with a paired RM plans purchase (the paired RM stock and supplier rows live on this item).
                plan_purchase: PAIRED_FG_CODES.has(fg.code),
            };
            const item = await tx.item.upsert({
                where: { sku: fg.code },
                update: data,
                create: { sku: fg.code, type: "FG", ...data },
                select: { id: true },
            });
            itemIdBySku.set(fg.code, item.id);

            const param = fg.forecast_param;
            // fg.json uses legacy fractions; store percentage points and zero
            // EDAR for non-eligible FGs.
            const paramData = {
                z_value: param.z_value, lead_time: param.lead_time,
                distribution_percentage: resolveSeedEdar(param.distribution_percentage, fg.status),
                safety_percentage: toPercentagePoints(param.safety_percentage),
                reference_distribution_percentage: toNullablePercentagePoints(param.reference_distribution_percentage),
            };
            await tx.finishGoodForecastParam.upsert({
                where: { item_id: item.id },
                update: paramData,
                create: { item_id: item.id, item_type: "FG", ...paramData },
            });
        }
    }, { timeout: 120_000 });
    const rmItemIdBySlug = new Map(RAW_MATERIALS.map((rm) => [rm.slug, itemIdBySku.get(itemOfRmSlug(rm.slug).sku!)!]));

    // ─── Item suppliers (item → supplier purchase data) ───
    console.log("Seeding Item Suppliers (%d)...", SUPPLIER_MATERIALS.length);
    const dbSuppliers = await prisma.supplier.findMany({
        where: { code: { in: SUPPLIERS.map((s) => s.code) } },
        select: { id: true, code: true, currency: true },
    });
    const supplierByCode = new Map(dbSuppliers.map((r) => [r.code, r]));
    // The forecast run needs a preferred supplier with a lead time, and the database refuses an item with
    // supplier rows and no preferred row (trigger item_suppliers_one_preferred_check). Promote the fastest
    // link of an RM that has none. CHECK lead_time >= 1: a fixture lead time of 0 means "unknown", stored as null.
    const supplierLinks = SUPPLIER_MATERIALS.flatMap((link) => {
        const supplier = supplierByCode.get(link.supplier_code);
        const item_id = rmItemIdBySlug.get(link.rm_slug);
        if (!supplier || !item_id) return [];
        return [{
            item_id, supplier_id: supplier.id, currency: supplier.currency, unit_price: link.unit_price,
            min_buy: link.min_buy, lead_time: link.lead_time && link.lead_time >= 1 ? link.lead_time : null,
            is_preferred: link.is_preferred,
        }];
    });
    const linksByItem = new Map<string, typeof supplierLinks>();
    for (const link of supplierLinks) linksByItem.set(link.item_id, [...(linksByItem.get(link.item_id) ?? []), link]);
    for (const links of linksByItem.values()) {
        if (links.some((link) => link.is_preferred)) continue;
        const fastest = links.reduce((best, link) => ((link.lead_time ?? Infinity) < (best.lead_time ?? Infinity) ? link : best));
        fastest.is_preferred = true;
    }
    await prisma.$transaction(async (tx) => {
        for (const { item_id, supplier_id, ...data } of supplierLinks) {
            await tx.itemSupplier.upsert({
                where: { item_id_supplier_id: { item_id, supplier_id } },
                update: data,
                create: { item_id, supplier_id, ...data },
            });
        }
    }, { timeout: 120_000 });
    for (const planned of IDENTITY.items.filter((item) => item.type === "RM")) {
        if (!linksByItem.has(itemIdBySku.get(planned.sku!)!)) console.warn("  [skip] RM %s has no supplier link", planned.sku);
    }

    const forecastGroupPlans = buildForecastGroupSeedPlans(
        FINISH_GOODS.map((item) => ({
            code: item.code,
            slug: item.slug,
            name: item.name,
            category_slug: normalizeSlug(item.category),
            category_name: item.category,
            size: item.size ?? 0,
            distribution_percentage: resolveSeedEdar(
                item.forecast_param.distribution_percentage,
                item.status,
            ),
            reference_distribution_percentage: toNullablePercentagePoints(
                item.forecast_param.reference_distribution_percentage,
            ),
            safety_percentage: toPercentagePoints(
                item.forecast_param.safety_percentage,
            ),
        })),
    );
    console.log("Seeding Forecast Groups (%d)...", forecastGroupPlans.length);
    await prisma.$transaction(
        (tx) =>
            applyForecastGroupSeedPlans(
                tx,
                forecastGroupPlans,
                FINISH_GOODS.map((item) => item.code),
                SYSTEM_ACTOR,
            ),
        { timeout: 120_000 },
    );

    // ─── Production recipes (BOM: FG item → RM items per unit) ───
    console.log("Seeding Production Recipes (%d)...", FG_RECIPES.length);
    const fgItemIds = FINISH_GOODS.map((fg) => itemIdBySku.get(fg.code)!);
    await prisma.$transaction(async (tx) => {
        // The lines go with their recipe (onDelete: Cascade). The fixture replaces the recipe of each seeded FG.
        await tx.productionRecipe.deleteMany({ where: { item_id: { in: fgItemIds } } });
        for (const recipe of FG_RECIPES) {
            const item_id = itemIdBySku.get(recipe.fg_code);
            if (!item_id) throw new Error(`Missing recipe FG: ${recipe.fg_code}`);
            // BR8, Q19: a line whose component is the paired RM of the recipe's own FG maps to the recipe's own
            // item (CHECK production_recipe_lines_not_self_check). It is dropped; an empty recipe is not created.
            const lines = recipe.items.flatMap((line) => {
                const component_item_id = rmItemIdBySlug.get(line.rm_slug);
                if (!component_item_id) throw new Error(`Missing recipe RM: ${recipe.fg_code}/${line.rm_slug}`);
                return component_item_id === item_id ? [] : [{ component_item_id, quantity: line.quantity, use_size_calc: line.use_size_calc }];
            });
            if (lines.length === 0) continue;
            await tx.productionRecipe.create({
                data: {
                    item_id, item_type: "FG", description: recipe.description,
                    created_by: SYSTEM_ACTOR, updated_by: SYSTEM_ACTOR, lines: { create: lines },
                },
            });
        }
    }, { timeout: 120_000 });
    console.log("  Recipe lines: %d", await prisma.productionRecipeLine.count({ where: { recipe_item_id: { in: fgItemIds } } }));

    // ─── Warehouses ───
    console.log("Seeding Warehouses (%d)...", WAREHOUSES.length);
    const createdWhs: { id: string; slug: string; type: WarehouseType[] }[] = [];
    for (const wh of WAREHOUSES) {
        const data = {
            name: wh.name, type: wh.type, address: wh.address,
            latitude: wh.latitude, longitude: wh.longitude,
            updated_by: SYSTEM_ACTOR,
        };
        const rec = await prisma.warehouse.upsert({
            where: { slug: wh.slug },
            update: data,
            create: { slug: wh.slug, ...data },
        });
        createdWhs.push(rec);
    }
    const warehouseIdBySlug = new Map(createdWhs.map((wh) => [wh.slug, wh.id]));

    // ─── Item stock: one GOOD opening entry per (item, Warehouse) through the item stock ledger ───
    // The fixture holds monthly snapshots; the latest one is the opening quantity. A key that already has a
    // balance row keeps it, so a second run posts nothing (and refreshes no quantity). A zero quantity posts nothing.
    console.log("Seeding Item Stock (%d FG rows, %d RM rows)...", FG_STOCKS.length, RM_STOCKS.length);
    // BR2, D4: the stock of a paired RM lands on the item of its FG, next to the FG stock of the same Warehouse.
    const latestRows = [
        ...latestStockRows(FG_STOCKS, (row) => `${row.fg_code}|${row.warehouse_slug}`)
            .map((row) => ({ item_type: "FG" as const, sku: row.fg_code, warehouse_slug: row.warehouse_slug, qty: new Prisma.Decimal(row.qty) })),
        ...latestStockRows(RM_STOCKS, (row) => `${row.rm_slug}|${row.warehouse_slug}`)
            .map((row) => ({
                item_type: itemOfRmSlug(row.rm_slug).type, sku: itemOfRmSlug(row.rm_slug).sku!,
                warehouse_slug: row.warehouse_slug, qty: new Prisma.Decimal(row.qty).toDecimalPlaces(2),
            })),
    ];
    const openingByKey = new Map<string, (typeof latestRows)[number]>();
    for (const row of latestRows) {
        const key = `${row.sku}|${row.warehouse_slug}`;
        const held = openingByKey.get(key);
        openingByKey.set(key, held ? { ...held, qty: held.qty.plus(row.qty) } : row);
    }
    const openingRows = [...openingByKey.values()].filter((row) => row.qty.gt(0));
    const openingEntries: ItemStockEntry[] = openingRows.map((row) => {
        const item_id = itemIdBySku.get(row.sku);
        const warehouse_id = warehouseIdBySlug.get(row.warehouse_slug);
        if (!item_id || !warehouse_id) throw new Error(`Missing item stock target: ${row.sku}/${row.warehouse_slug}`);
        return { item_id, item_type: row.item_type, warehouse_id, stock_condition: "GOOD", delta: row.qty };
    });
    await prisma.$transaction(async (tx) => {
        // Lock order of the ledger: the Warehouses FOR SHARE, then the items FOR UPDATE.
        for (const warehouse_id of [...new Set(openingEntries.map((entry) => entry.warehouse_id!))].sort()) {
            await lockItemStockWarehouse(tx, warehouse_id);
        }
        await lockItemStockItems(tx, openingEntries.map((entry) => entry.item_id));
        const existing = await readItemStockBalances(tx, openingEntries.map((entry) => ({
            item_id: entry.item_id, warehouse_id: entry.warehouse_id, stock_condition: entry.stock_condition,
        })));
        const held = new Set(existing.map((row) => `${row.item_id}|${row.warehouse_id}|${row.stock_condition}`));
        const fresh = openingEntries.filter((entry) => !held.has(`${entry.item_id}|${entry.warehouse_id}|${entry.stock_condition}`));
        if (fresh.length === 0) return;
        await postItemStockEntries(tx, fresh, { posting_group_id: randomUUID(), actor: SYSTEM_ACTOR, reason: "Seed: opening stock" });
    }, { timeout: 120_000 });
    console.log("  Item Stock balances: %d", await prisma.itemStockBalance.count());

    // ─── Outlets ───
    console.log("Seeding Outlets (%d)...", OUTLETS.length);
    const createdOuts: { id: string; code: string }[] = [];
    for (const out of OUTLETS) {
        const data = {
            name: out.name, type: out.type, phone: out.phone,
            address: out.address, latitude: out.latitude, longitude: out.longitude,
            updated_by: SYSTEM_ACTOR,
        };
        const rec = await prisma.outlet.upsert({
            where: { code: out.code },
            update: data,
            create: { slug: out.slug, code: out.code, ...data },
        });
        createdOuts.push(rec);
    }

    // ─── Outlet ↔ Warehouse junction ───
    console.log("Seeding Outlet-Warehouse links...");
    const outletIdByCode = new Map(createdOuts.map((outlet) => [outlet.code, outlet.id]));
    const outletWarehouseRows = OUTLET_WAREHOUSES.map((link) => {
        const outlet_id = outletIdByCode.get(link.outlet_code);
        const warehouse_id = warehouseIdBySlug.get(link.warehouse_slug);
        if (!outlet_id || !warehouse_id) throw new Error(`Missing outlet-warehouse target: ${link.outlet_code}/${link.warehouse_slug}`);
        return prisma.outletWarehouse.upsert({
            where: { outlet_id_warehouse_id: { outlet_id, warehouse_id } },
            update: { priority: link.priority },
            create: { outlet_id, warehouse_id, priority: link.priority },
        });
    });
    await prisma.$transaction(outletWarehouseRows);

    // ─── Issuance Channels ───
    console.log("Seeding Issuance Channels...");
    const CHANNELS = [
        { code: "ALL", name: "Semua Channel" },
        { code: "OFFLINE", name: "Offline" },
        { code: "ONLINE", name: "Online" },
        { code: "SPIN_WHEEL", name: "Spin Wheel" },
        { code: "GARANSI_OUT", name: "Garansi Out" },
        { code: "B2B", name: "B2B" },
        { code: "LAIN_LAIN", name: "Lain-lain" },
        { code: "BAGI_VIAL", name: "Bagi Vial" },
    ];
    for (const ch of CHANNELS) {
        await prisma.issuanceChannel.upsert({
            where: { code: ch.code },
            update: {},
            create: {
                code: ch.code,
                name: ch.name,
                created_by: SYSTEM_ACTOR,
                updated_by: SYSTEM_ACTOR,
            },
        });
    }

    // ─── Item issuance history (FG items) ───
    // The fixture excludes the ALL channel: the forecast run sums every channel
    // per period, so an ALL row would double-count the per-channel history.
    console.log("Seeding Item Issuance (%d)...", FG_ISSUANCES.length);
    const dbChannels = await prisma.issuanceChannel.findMany({ select: { id: true, code: true } });
    const channelIdByCode = new Map(dbChannels.map((c) => [c.code, c.id]));
    const itemIssuanceRows = FG_ISSUANCES.map((issuance) => {
        const item_id = itemIdBySku.get(issuance.fg_code);
        const channel_id = channelIdByCode.get(issuance.channel);
        if (!item_id || !channel_id) throw new Error(`Missing issuance target: ${issuance.fg_code}/${issuance.channel}`);
        return {
            item_id, item_type: "FG" as const, channel_id,
            year: issuance.year, month: issuance.month, qty: issuance.qty,
            created_by: SYSTEM_ACTOR,
            updated_by: SYSTEM_ACTOR,
        };
    });
    await prisma.itemIssuance.createMany({ data: itemIssuanceRows, skipDuplicates: true });
    console.log("  Item Issuance rows: %d", itemIssuanceRows.length);

    console.log("Seed complete.");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
