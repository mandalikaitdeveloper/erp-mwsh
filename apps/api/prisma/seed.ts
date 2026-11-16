import prisma from "../src/config/prisma.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../src/lib/get-or-create.js";
import { normalizeSlug } from "../src/lib/utils/normalize-slug.js";
import { hashPassword } from "../src/lib/password.js";
import { assertSeedTarget } from "../src/lib/seed-guard.js";
import type { ItemStatus, WarehouseType } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { seedPurchaseChargeCategories } from "./seed-data/purchase-charge-categories.js";
import { seedRbac } from "./seed-data/rbac.js";
import { registryOwnerOfMissingItem } from "./seed-data/item-sku-registry.js";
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
// access. Forecast, FGSafetyStock and RMIssuance are intentionally not seeded:
// the application's forecast run derives them from the issuance/stock history.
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

const seedMonthDate = (year: number, month: number): Date =>
    new Date(Date.UTC(year, month - 1, 1));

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
        PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead, PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead,
        // PO lines accept general items (IM25, IM26): the line picker reads them.
        PERMISSIONS.inventory.itemRead,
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

    // ─── Items (item master, IM1: one item per SKU, FG and RM are roles) ───
    // The old finish_goods and raw_materials tables are frozen (IM16): the seed writes items only.
    // An FG code equal to an RM barcode is one item with both roles (IM12).
    console.log("Seeding Items (%d FG, %d RM)...", FINISH_GOODS.length, RAW_MATERIALS.length);
    const rmBySku = new Map<string, (typeof RAW_MATERIALS)[number]>();
    for (const rm of RAW_MATERIALS) {
        if (!rm.barcode) throw new Error(`RM ${rm.slug} tidak punya barcode, SKU item wajib ada`);
        rmBySku.set(rm.barcode, rm);
    }
    const fgIdByCode = new Map<string, string>();
    const rmIdBySlug = new Map<string, string>();
    await prisma.$transaction(async (tx) => {
        const upsertItem = async (input: {
            sku: string; slug: string; name: string; status: ItemStatus; is_others: boolean;
            category: string | null; unit: string | null;
        }): Promise<string | null> => {
            const category = input.category ? await getOrCreateCategory(tx, input.category) : null;
            const unit = input.unit ? await getOrCreateUnit(tx, input.unit) : null;
            const data = {
                name: input.name, status: input.status, is_others: input.is_others,
                category_id: category?.id ?? null, unit_id: unit?.id ?? null, updated_by: SYSTEM_ACTOR,
            };
            const existing = await tx.item.findUnique({
                where: { sku: input.sku },
                select: { id: true, name: true, status: true, is_others: true, category_id: true, unit_id: true, updated_by: true },
            });
            if (existing) {
                // A second run changes nothing: skip the write (and the updated_at bump) when the row already matches.
                const same = existing.name === data.name && existing.status === data.status && existing.is_others === data.is_others
                    && existing.category_id === data.category_id && existing.unit_id === data.unit_id && existing.updated_by === data.updated_by;
                if (!same) await tx.item.update({ where: { id: existing.id }, data });
                return existing.id;
            }
            // IM1: the registry is permanent. A SKU registered to an item that no longer exists is not reused.
            const owner = await registryOwnerOfMissingItem(tx, input.sku);
            if (owner) {
                console.warn("Seed: SKU %s sudah terdaftar di item_sku_registry untuk item %s, item dilewati", input.sku, owner);
                return null;
            }
            const id = crypto.randomUUID();
            // IM1: every SKU ever used is registered with its item.
            await tx.itemSkuRegistry.create({ data: { sku: input.sku, item_id: id } });
            await tx.item.create({ data: { id, sku: input.sku, slug: input.slug, ...data } });
            return id;
        };
        const upsertRmRole = async (itemId: string, rm: (typeof RAW_MATERIALS)[number]): Promise<void> => {
            await tx.rawMaterialDetail.upsert({
                where: { item_id: itemId },
                update: { min_stock: rm.min_stock },
                create: { item_id: itemId, min_stock: rm.min_stock },
            });
            rmIdBySlug.set(rm.slug, itemId);
        };
        for (const fg of FINISH_GOODS) {
            const rm = rmBySku.get(fg.code);
            const itemId = await upsertItem({
                sku: fg.code, slug: fg.slug, name: fg.name, status: fg.status,
                is_others: rm?.is_others ?? false, category: fg.category, unit: fg.unit,
            });
            if (itemId === null) continue;
            const size = fg.size === null ? null : await getOrCreateSize(tx, fg.size);
            const fgData = { gender: fg.gender, size_id: size?.id ?? null, description: fg.description };
            await tx.finishGoodDetail.upsert({
                where: { item_id: itemId },
                update: fgData,
                create: { item_id: itemId, ...fgData },
            });
            fgIdByCode.set(fg.code, itemId);
            if (rm) await upsertRmRole(itemId, rm);
        }
        for (const rm of RAW_MATERIALS) {
            if (rmIdBySlug.has(rm.slug)) continue;
            const itemId = await upsertItem({
                sku: rm.barcode!, slug: rm.slug, name: rm.name, status: "ACTIVE", is_others: rm.is_others,
                category: rm.category, unit: rm.unit,
            });
            if (itemId === null) continue;
            await upsertRmRole(itemId, rm);
        }
    }, { timeout: 120_000 });

    // ─── Supplier → Material links ───
    console.log("Seeding Supplier-Material links (%d)...", SUPPLIER_MATERIALS.length);
    const dbSuppliers = await prisma.supplier.findMany({
        where: { code: { in: SUPPLIERS.map((s) => s.code) } },
        select: { id: true, code: true, currency: true },
    });
    const supplierByCode = new Map(dbSuppliers.map((r) => [r.code, r]));

    for (const sm of SUPPLIER_MATERIALS) {
        const supplier = supplierByCode.get(sm.supplier_code);
        const raw_material_id = rmIdBySlug.get(sm.rm_slug);
        if (!supplier || !raw_material_id) continue;
        const data = {
            unit_price: sm.unit_price, min_buy: sm.min_buy,
            lead_time: sm.lead_time, is_preferred: sm.is_preferred,
        };
        await prisma.supplierMaterial.upsert({
            where: { supplier_id_raw_material_id: { supplier_id: supplier.id, raw_material_id } },
            update: data,
            create: { supplier_id: supplier.id, raw_material_id, currency: supplier.currency, ...data },
        });
    }

    // Guarantee every seeded RM has a preferred supplier — the forecast run
    // requires one with a lead time, so a missing link would silently skip the
    // RM. Promote the fastest (lowest lead_time) existing link if none is set.
    console.log("Ensuring every RM has a preferred supplier...");
    for (const rm_id of rmIdBySlug.values()) {
        const links = await prisma.supplierMaterial.findMany({
            where: { raw_material_id: rm_id },
            orderBy: { lead_time: "asc" },
        });
        if (links.length === 0) {
            console.warn("  [skip] RM %s has no supplier link", rm_id);
            continue;
        }
        if (!links.some((l) => l.is_preferred)) {
            await prisma.supplierMaterial.update({
                where: { id: links[0]!.id },
                data: { is_preferred: true },
            });
        }
    }

    // ─── FG forecast parameters ───
    console.log("Seeding FG forecast parameters (%d)...", FINISH_GOODS.length);
    await prisma.$transaction(async (tx) => {
        for (const item of FINISH_GOODS) {
            const fgId = fgIdByCode.get(item.code);
            if (!fgId) continue; // skipped above: its SKU belongs to a cleaned item (IM1)
            const fg = { id: fgId };
            const param = item.forecast_param;
            // fg.json uses legacy fractions; store percentage points and zero
            // EDAR for non-eligible FGs.
            const distribution_percentage = resolveSeedEdar(param.distribution_percentage, item.status);
            const safety_percentage = toPercentagePoints(param.safety_percentage);
            const reference_distribution_percentage = toNullablePercentagePoints(
                param.reference_distribution_percentage,
            );
            await tx.finishGoodForecastParam.upsert({
                where: { fg_id: fg.id },
                update: {
                    z_value: param.z_value, lead_time: param.lead_time,
                    distribution_percentage,
                    safety_percentage,
                    reference_distribution_percentage,
                },
                create: {
                    fg_id: fg.id,
                    z_value: param.z_value, lead_time: param.lead_time,
                    distribution_percentage,
                    safety_percentage,
                    reference_distribution_percentage,
                },
            });
        }
    }, { timeout: 120_000 });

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

    // ─── FG Recipes (BOM: FG → RM per unit) ───
    console.log("Seeding FG Recipes (BOM) (%d)...", FG_RECIPES.length);

    const fgItemIds = [...fgIdByCode.values()];
    await prisma.fGRecipeItem.deleteMany({ where: { fg_id: { in: fgItemIds } } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: fgItemIds } } });

    for (const recipe of FG_RECIPES) {
        const fgId = fgIdByCode.get(recipe.fg_code);
        if (!fgId) throw new Error(`Missing recipe FG: ${recipe.fg_code}`);
        const items = recipe.items
            .map((item) => {
                const rm_id = rmIdBySlug.get(item.rm_slug);
                if (!rm_id) throw new Error(`Missing recipe RM: ${recipe.fg_code}/${item.rm_slug}`);
                return { rm_id, quantity: item.quantity, use_size_calc: item.use_size_calc };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);
        if (items.length === 0) continue;

        await prisma.fGRecipe.create({
            data: {
                fg_id: fgId,
                description: recipe.description,
                updated_by: SYSTEM_ACTOR,
                items: { create: items },
            },
        });
    }
    const recipeRowCount = await prisma.fGRecipeItem.count({ where: { fg_id: { in: fgItemIds } } });
    console.log("  FG RecipeItems: %d", recipeRowCount);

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

    // ─── FG Stock snapshots ───
    console.log("Seeding FG Stock (%d)...", FG_STOCKS.length);
    const fgStockRows = FG_STOCKS.flatMap((stock) => {
        const fg_id = fgIdByCode.get(stock.fg_code);
        const location_id = warehouseIdBySlug.get(stock.warehouse_slug);
        if (!fg_id || !location_id) throw new Error(`Missing FG stock target: ${stock.fg_code}/${stock.warehouse_slug}`);
        return [{
            item_id: fg_id, location_id, stock_condition: "GOOD" as const,
            period_month: seedMonthDate(stock.year, stock.month),
            qty: stock.qty, qty_before: stock.qty_before,
            updated_by: SYSTEM_ACTOR,
        }];
    });
    // item_stocks (IM8) holds FG and RM balances; a seeded balance is GOOD stock of its period.
    const fgStockResult = await prisma.itemStock.createMany({ data: fgStockRows, skipDuplicates: true });
    console.log("  FG Stock rows: %d", fgStockResult.count);

    // ─── RM Stock snapshots ───
    console.log("Seeding RM Stock (%d)...", RM_STOCKS.length);
    const rmStockRows = RM_STOCKS.flatMap((stock) => {
        const rm_id = rmIdBySlug.get(stock.rm_slug);
        const location_id = warehouseIdBySlug.get(stock.warehouse_slug);
        if (!rm_id || !location_id) throw new Error(`Missing RM stock target: ${stock.rm_slug}/${stock.warehouse_slug}`);
        return [{
            item_id: rm_id, location_id, stock_condition: "GOOD" as const,
            period_month: seedMonthDate(stock.year, stock.month),
            qty: stock.qty, qty_before: stock.qty_before,
            updated_by: SYSTEM_ACTOR,
        }];
    });
    const rmStockResult = await prisma.itemStock.createMany({ data: rmStockRows, skipDuplicates: true });
    console.log("  RM Stock rows: %d", rmStockResult.count);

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

    // ─── FG Issuance history ───
    // The fixture excludes the ALL channel: the forecast run sums every channel
    // per period, so an ALL row would double-count the per-channel history.
    console.log("Seeding FG Issuance (%d)...", FG_ISSUANCES.length);
    const dbChannels = await prisma.issuanceChannel.findMany({ select: { id: true, code: true } });
    const channelIdByCode = new Map(dbChannels.map((c) => [c.code, c.id]));
    const fgIssuanceRows = FG_ISSUANCES.flatMap((issuance) => {
        const fg_id = fgIdByCode.get(issuance.fg_code);
        const channel_id = channelIdByCode.get(issuance.channel);
        if (!fg_id || !channel_id) throw new Error(`Missing issuance target: ${issuance.fg_code}/${issuance.channel}`);
        return [{
            item_id: fg_id, channel_id,
            year: issuance.year, month: issuance.month, qty: issuance.qty,
            created_by: SYSTEM_ACTOR,
            updated_by: SYSTEM_ACTOR,
        }];
    });
    const fgIssuanceResult = await prisma.itemIssuance.createMany({ data: fgIssuanceRows, skipDuplicates: true });
    console.log("  FG Issuance rows: %d", fgIssuanceResult.count);

    console.log("Seed complete.");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
