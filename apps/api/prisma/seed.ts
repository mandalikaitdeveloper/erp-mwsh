import prisma from "../src/config/prisma.js";
import { getAllPermissions } from "../src/lib/permissions.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
    getOrCreateRMCategory,
} from "../src/lib/get-or-create.js";
import { normalizeSlug } from "../src/lib/utils/normalize-slug.js";
import { hashPassword } from "../src/lib/password.js";
import type { WarehouseType } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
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
const ALL_PERM_KEYS = getAllPermissions().map((p) => p.key);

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

    console.log("Seeding divisions...");
    const systemDiv = await prisma.division.upsert({
        where: { slug: "system" },
        update: {},
        create: { name: "System", slug: "system" },
    });

    console.log("Seeding positions...");
    await prisma.position.upsert({
        where: { slug: "superadmin" },
        update: { permissions: ALL_PERM_KEYS, is_system: true },
        create: {
            division_id: systemDiv.id,
            name: "Super Admin",
            slug: "superadmin",
            permissions: ALL_PERM_KEYS,
            is_system: true,
        },
    });
    await prisma.position.upsert({
        where: { slug: "developer" },
        update: { permissions: ALL_PERM_KEYS, is_system: true },
        create: {
            division_id: systemDiv.id,
            name: "Developer",
            slug: "developer",
            permissions: ALL_PERM_KEYS,
            is_system: true,
        },
    });
    await prisma.position.upsert({
        where: { slug: "staff" },
        update: { permissions: [] },
        create: {
            division_id: systemDiv.id,
            name: "Staff",
            slug: "staff",
            permissions: [],
            is_system: false,
        },
    });
    const purchaseStaffPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.fragranceOrder,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.importOrder,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localOrder,
        PERMISSIONS.purchase.fragranceCandidateCorrection, PERMISSIONS.purchase.importCandidateCorrection, PERMISSIONS.purchase.localCandidateCorrection,
        // Draft editor lookups hit the master endpoints, which require these keys.
        PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead, PERMISSIONS.warehouse.read, PERMISSIONS.inventory.rmRead,
        // Charge category picker in the draft editor and amend drawer.
        PERMISSIONS.master.chargeCategoryRead,
    ];
    await prisma.position.upsert({
        where: { slug: "staff-purchasing" },
        update: { permissions: purchaseStaffPermissions, is_system: false },
        create: { division_id: systemDiv.id, name: "Staff Purchasing", slug: "staff-purchasing", permissions: purchaseStaffPermissions, is_system: false },
    });
    const kepalaPurchasingPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceApprove,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importApprove,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localApprove,
        PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.localCandidateApprove,
    ];
    await prisma.position.upsert({
        where: { slug: "kepala-purchasing" },
        update: { permissions: kepalaPurchasingPermissions, is_system: false },
        create: { division_id: systemDiv.id, name: "Kepala Purchasing", slug: "kepala-purchasing", permissions: kepalaPurchasingPermissions, is_system: false },
    });

    console.log("Seeding purchase charge categories...");
    const chargeCategorySeeds = [
        { slug: "freight", name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
        { slug: "bea-masuk", name: "Bea Masuk", treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
        { slug: "ppn-impor", name: "PPN Impor", treatment: "INPUT_VAT", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
        { slug: "pph-22-impor", name: "PPh 22 Impor", treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY", default_charge_type: "FIXED", default_percent_value: null },
        { slug: "ppn-lokal-11", name: "PPN Lokal 11%", treatment: "INPUT_VAT", billed_by: "SUPPLIER", default_charge_type: "PERCENT", default_percent_value: 11 },
    ] as const;
    for (const seed of chargeCategorySeeds) {
        await prisma.purchaseChargeCategory.upsert({ where: { slug: seed.slug }, update: {}, create: { ...seed } });
    }
    await prisma.purchaseChargeCategory.upsert({
        where: { slug: "legacy-other" }, update: {},
        create: { slug: "legacy-other", name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", is_system: true },
    });

    console.log("Seeding Developer account...");
    const devPosition = await prisma.position.findUniqueOrThrow({
        where: { slug: "developer" },
    });
    const devEmail = "mikaeladityan.99@gmail.com";
    const seededPassword = await hashPassword("@Laborare11");
    await prisma.account.upsert({
        where: { email: devEmail },
        update: { password: seededPassword, status: "ACTIVE", position_id: devPosition.id },
        create: {
            email: devEmail,
            password: seededPassword,
            status: "ACTIVE",
            position_id: devPosition.id,
            user: { create: { first_name: "Developer" } },
        },
    });

    const purchasingAccountSeeds = [
        { email: "staff-purchasing@flamboyan.local", positionSlug: "staff-purchasing", firstName: "Staff Purchasing" },
        { email: "kepala-purchasing@flamboyan.local", positionSlug: "kepala-purchasing", firstName: "Kepala Purchasing" },
    ] as const;
    console.log("Seeding purchasing accounts (%d)...", purchasingAccountSeeds.length);
    for (const accountSeed of purchasingAccountSeeds) {
        const position = await prisma.position.findUniqueOrThrow({
            where: { slug: accountSeed.positionSlug },
        });
        await prisma.account.upsert({
            where: { email: accountSeed.email },
            update: {
                password: seededPassword,
                status: "ACTIVE",
                position_id: position.id,
            },
            create: {
                email: accountSeed.email,
                password: seededPassword,
                status: "ACTIVE",
                position_id: position.id,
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

    // ─── Raw Materials ───
    console.log("Seeding Raw Materials (%d)...", RAW_MATERIALS.length);
    await prisma.$transaction(async (tx) => {
        for (const item of RAW_MATERIALS) {
            const catRec = item.category ? await getOrCreateRMCategory(tx, item.category) : null;
            const unitRec = item.unit ? await getOrCreateUnit(tx, item.unit) : null;
            const data = {
                barcode: item.barcode, name: item.name, min_stock: item.min_stock,
                raw_mat_categories_id: catRec?.id ?? null, unit_id: unitRec?.id ?? null,
                is_others: item.is_others, updated_by: SYSTEM_ACTOR,
            };
            await tx.rawMaterial.upsert({
                where: { slug: item.slug },
                update: data,
                create: { slug: item.slug, ...data },
            });
        }
    }, { timeout: 120_000 });

    // ─── Supplier → Material links ───
    console.log("Seeding Supplier-Material links (%d)...", SUPPLIER_MATERIALS.length);
    const rmSlugs = RAW_MATERIALS.map((r) => r.slug);
    const dbSuppliers = await prisma.supplier.findMany({
        where: { code: { in: SUPPLIERS.map((s) => s.code) } },
        select: { id: true, code: true },
    });
    const dbMaterials = await prisma.rawMaterial.findMany({
        where: { slug: { in: rmSlugs } },
        select: { id: true, slug: true },
    });
    const supplierIdByCode = new Map(dbSuppliers.map((r) => [r.code, r.id]));
    const rmIdBySlug = new Map(dbMaterials.map((r) => [r.slug, r.id]));

    for (const sm of SUPPLIER_MATERIALS) {
        const supplier_id = supplierIdByCode.get(sm.supplier_code);
        const raw_material_id = rmIdBySlug.get(sm.rm_slug);
        if (!supplier_id || !raw_material_id) continue;
        const data = {
            unit_price: sm.unit_price, min_buy: sm.min_buy,
            lead_time: sm.lead_time, is_preferred: sm.is_preferred,
        };
        await prisma.supplierMaterial.upsert({
            where: { supplier_id_raw_material_id: { supplier_id, raw_material_id } },
            update: data,
            create: { supplier_id, raw_material_id, ...data },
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

    // ─── Finish Goods ───
    console.log("Seeding Finish Goods (%d)...", FINISH_GOODS.length);
    await prisma.$transaction(async (tx) => {
        for (const item of FINISH_GOODS) {
            const sizeRec = item.size === null ? null : await getOrCreateSize(tx, item.size);
            const catRec = await getOrCreateCategory(tx, item.category);
            const unitRec = item.unit ? await getOrCreateUnit(tx, item.unit) : null;

            const fg = await tx.finishGood.upsert({
                where: { code: item.code },
                update: {
                    name: item.name, gender: item.gender, status: item.status,
                    size_id: sizeRec?.id ?? null, category_id: catRec.id,
                    unit_id: unitRec?.id ?? null, description: item.description,
                    updated_by: SYSTEM_ACTOR,
                },
                create: {
                    code: item.code, slug: item.slug, name: item.name,
                    gender: item.gender, status: item.status,
                    size_id: sizeRec?.id ?? null, category_id: catRec.id,
                    unit_id: unitRec?.id ?? null, description: item.description,
                    updated_by: SYSTEM_ACTOR,
                },
            });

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

    const fgCodes = FINISH_GOODS.map((f) => f.code);
    await prisma.fGRecipeItem.deleteMany({
        where: { recipe: { fg: { code: { in: fgCodes } } } },
    });
    await prisma.fGRecipe.deleteMany({
        where: { fg: { code: { in: fgCodes } } },
    });

    const dbFgs = await prisma.finishGood.findMany({
        where: { code: { in: fgCodes } },
        select: { id: true, code: true },
        orderBy: { code: "asc" },
    });
    const fgIdByCode = new Map(dbFgs.map((f) => [f.code, f.id]));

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
    const recipeRowCount = await prisma.fGRecipeItem.count({
        where: { recipe: { fg: { code: { in: fgCodes } } } },
    });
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
            fg_id, location_id,
            period_month: seedMonthDate(stock.year, stock.month),
            qty: stock.qty, qty_before: stock.qty_before,
            updated_by: SYSTEM_ACTOR,
        }];
    });
    await prisma.fGStock.createMany({ data: fgStockRows, skipDuplicates: true });
    console.log("  FG Stock rows: %d", fgStockRows.length);

    // ─── RM Stock snapshots ───
    console.log("Seeding RM Stock (%d)...", RM_STOCKS.length);
    const rmStockRows = RM_STOCKS.flatMap((stock) => {
        const rm_id = rmIdBySlug.get(stock.rm_slug);
        const location_id = warehouseIdBySlug.get(stock.warehouse_slug);
        if (!rm_id || !location_id) throw new Error(`Missing RM stock target: ${stock.rm_slug}/${stock.warehouse_slug}`);
        return [{
            rm_id, location_id,
            period_month: seedMonthDate(stock.year, stock.month),
            qty: stock.qty, qty_before: stock.qty_before,
            updated_by: SYSTEM_ACTOR,
        }];
    });
    await prisma.rMStock.createMany({ data: rmStockRows, skipDuplicates: true });
    console.log("  RM Stock rows: %d", rmStockRows.length);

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
            fg_id, channel_id,
            year: issuance.year, month: issuance.month, qty: issuance.qty,
            created_by: SYSTEM_ACTOR,
            updated_by: SYSTEM_ACTOR,
        }];
    });
    await prisma.fGIssuance.createMany({ data: fgIssuanceRows, skipDuplicates: true });
    console.log("  FG Issuance rows: %d", fgIssuanceRows.length);

    console.log("Seed complete.");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
