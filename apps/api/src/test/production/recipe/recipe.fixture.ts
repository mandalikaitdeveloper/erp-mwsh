import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { TEST_STAFF_ID } from "../../setup.js";

// Shared fixtures of the recipe route and race tests (docs/modules/production/recipe). Real
// Postgres and real routes (T02). The fixture writes setup rows directly; the routes under test
// write the recipe.

export const RECIPE_URL = "/api/app/production/recipe";
export const PREFIX = "PRD-";
const UNIT = `${PREFIX}UNIT`;
const CATEGORY = `${PREFIX}Parfum`;
const SIZE = 9961;
const SEED_EMAIL = "prd-seed@test.local";
export const WRITER_EMAIL = "prd-recipe-writer@test.local";
export const READ_PERMS = ["production:recipe:read"];
export const WRITE_PERMS = ["production:recipe:read", "production:recipe:write"];

export type Fixture = { id: string; version: number };

export const mint = (perms: string[], email = WRITER_EMAIL): Promise<string> =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const jsonHeaders = (token: string) => ({ ...bearer(token), "Content-Type": "application/json" });

export async function seedFg(sku: string): Promise<Fixture> {
    const created = await createItem({
        type: "FG",
        data: { sku, name: `${sku} uji`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "WOMEN" },
    }, SEED_EMAIL);
    return { id: created.id, version: created.version };
}

export async function seedRm(sku: string): Promise<Fixture> {
    const created = await createItem({
        type: "RM",
        data: { sku, name: `${sku} uji`, category: `${PREFIX}Botol`, unit: UNIT },
    }, SEED_EMAIL);
    return { id: created.id, version: created.version };
}

// The fixture sets the flags and the status directly; the item write paths are not under test here.
export const setItem = (id: string, data: { status?: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING"; plan_purchase?: boolean; is_others?: boolean; deleted_at?: Date | null }) =>
    prisma.item.update({ where: { id }, data });

export async function seedRecipe(itemId: string, lines: Array<{ component_item_id: string; quantity: number; use_size_calc?: boolean; unit_id?: number | null }>): Promise<void> {
    await prisma.productionRecipe.create({
        data: {
            item_id: itemId,
            item_type: "FG",
            created_by: SEED_EMAIL,
            lines: { create: lines.map((line) => ({ ...line, use_size_calc: line.use_size_calc ?? false })) },
        },
    });
}

// The conversion of the AC4 example (Absorb 0.6MM): KG is the base unit; 5000 KG = 150 PACK, 1 PACK = 100 PCS KTL,
// 1 PCS KTL = 232 PCS KTP. So 1 PCS KTP = 5000 / 150 / 100 / 232 KG = 0.001437 KG (rounded). (unit-conversion BR5)
// The PCS KTP name can start with "=" to test the formula escaping (AB23); cleanup() removes that prefix too.
export const FORMULA_UNIT_PREFIX = "=PRD-";
export type ConversionFixture = { conversion_id: number; kg: number; pack: number; ktl: number; ktp: number; ktp_name: string };

export async function seedUnitConversion(ktpName = `${PREFIX}PCS KTP`): Promise<ConversionFixture> {
    // The slug is the one that createItem looks up by name, so the item unit finds the KG row.
    const make = (name: string) => prisma.unit.create({ data: { name, slug: normalizeSlug(name) }, select: { id: true } });
    const kg = await make(`${PREFIX}KG`);
    const pack = await make(`${PREFIX}PACK`);
    const ktl = await make(`${PREFIX}PCS KTL`);
    const ktp = await make(ktpName);
    const conversion = await prisma.unitConversion.create({
        data: {
            name: `${PREFIX}Absorb 0.6MM`,
            base_unit_id: kg.id,
            levels: {
                create: [
                    { parent_unit_id: kg.id, child_unit_id: pack.id, parent_quantity: 5000, child_quantity: 150 },
                    { parent_unit_id: pack.id, child_unit_id: ktl.id, parent_quantity: 1, child_quantity: 100 },
                    { parent_unit_id: ktl.id, child_unit_id: ktp.id, parent_quantity: 1, child_quantity: 232 },
                ],
            },
        },
        select: { id: true },
    });
    return { conversion_id: conversion.id, kg: kg.id, pack: pack.id, ktl: ktl.id, ktp: ktp.id, ktp_name: ktpName };
}

// An RM whose item unit is the base unit KG of the conversion (unit-conversion BR7).
export async function seedConvertedRm(sku: string, conversion: ConversionFixture): Promise<Fixture> {
    const created = await createItem({
        type: "RM",
        data: { sku, name: `${sku} uji`, category: `${PREFIX}Botol`, unit: `${PREFIX}KG`, unit_conversion_id: conversion.conversion_id },
    }, SEED_EMAIL);
    return { id: created.id, version: created.version };
}

// A conversion built from level specs `[parent, parent quantity, child, child quantity]` (unit-conversion BR2).
// Unit names get the test prefix and are reused by name, so two conversions can share the base unit KG.
export type LevelSpec = readonly [parent: string, parentQuantity: number, child: string, childQuantity: number];

export async function unitByName(name: string): Promise<number> {
    const full = `${PREFIX}${name}`;
    const found = await prisma.unit.findFirst({ where: { name: full }, select: { id: true } });
    if (found) return found.id;
    return (await prisma.unit.create({ data: { name: full, slug: normalizeSlug(full) }, select: { id: true } })).id;
}

export async function seedConversionTree(
    name: string,
    base: string,
    levels: readonly LevelSpec[],
): Promise<{ conversion_id: number; base_unit_id: number; unit_ids: Record<string, number> }> {
    const names = [...new Set([base, ...levels.flatMap(([parent, , child]) => [parent, child])])];
    const unit_ids: Record<string, number> = {};
    for (const unitName of names) unit_ids[unitName] = await unitByName(unitName);
    const idOf = (unitName: string): number => unit_ids[unitName] ?? 0;
    const conversion = await prisma.unitConversion.create({
        data: {
            name: `${PREFIX}${name}`,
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
    return { conversion_id: conversion.id, base_unit_id: idOf(base), unit_ids };
}

// An RM item with a named unit (prefixed) and an optional conversion whose base unit is that unit (unit-conversion BR7).
export async function seedRmWithUnit(sku: string, unitName: string, conversionId?: number): Promise<Fixture> {
    const created = await createItem({
        type: "RM",
        data: {
            sku,
            name: `${sku} uji`,
            category: `${PREFIX}Botol`,
            unit: `${PREFIX}${unitName}`,
            ...(conversionId === undefined ? {} : { unit_conversion_id: conversionId }),
        },
    }, SEED_EMAIL);
    return { id: created.id, version: created.version };
}

// The name of the unit of the other RM fixtures (seedRm, seedFg).
export const ITEM_UNIT_NAME = UNIT;

// Two recipes: GOR-30 with 2 lines (one with the size flag), LAV-50 with 3 lines (BR15 example, AC21).
export async function seedTwoRecipes(): Promise<{ gor: Fixture; lav: Fixture; foA: Fixture; btl: Fixture; foB: Fixture; cap: Fixture; lbl: Fixture }> {
    const gor = await seedFg(`${PREFIX}GOR-30`);
    const lav = await seedFg(`${PREFIX}LAV-50`);
    const foA = await seedRm(`${PREFIX}FO-AAA`);
    const btl = await seedRm(`${PREFIX}BTL-100`);
    const foB = await seedRm(`${PREFIX}FO-BBB`);
    const cap = await seedRm(`${PREFIX}CAP-200`);
    const lbl = await seedRm(`${PREFIX}LBL-300`);
    await seedRecipe(gor.id, [
        { component_item_id: foA.id, quantity: 0.9, use_size_calc: true },
        { component_item_id: btl.id, quantity: 1 },
    ]);
    await seedRecipe(lav.id, [
        { component_item_id: foB.id, quantity: 2 },
        { component_item_id: cap.id, quantity: 1 },
        { component_item_id: lbl.id, quantity: 1, use_size_calc: true },
    ]);
    return { gor, lav, foA, btl, foB, cap, lbl };
}

export const lineOf = (component_item_id: string, quantity: number, use_size_calc?: boolean) => ({
    component_item_id,
    quantity,
    ...(use_size_calc === undefined ? {} : { use_size_calc }),
});

// A save line with a unit id; null is the item unit (BR37).
export const lineWithUnit = (component_item_id: string, quantity: number, unit_id: number | null) => ({
    component_item_id,
    quantity,
    unit_id,
});

export const saveBody =(version: number, items: unknown[], description?: string) => ({
    version,
    ...(description === undefined ? {} : { description }),
    items,
});

export const saveRecipe = (token: string, itemId: string, body: unknown) =>
    app.request(`${RECIPE_URL}/${itemId}`, { method: "PUT", headers: jsonHeaders(token), body: JSON.stringify(body) });

export const deleteRecipe = (token: string, itemId: string) =>
    app.request(`${RECIPE_URL}/${itemId}`, { method: "DELETE", headers: bearer(token) });

export const storedLines = (itemId: string) =>
    prisma.productionRecipeLine.findMany({ where: { recipe_item_id: itemId }, orderBy: { id: "asc" } });

export const storedRecipeCount = (itemId: string) =>
    prisma.productionRecipe.count({ where: { item_id: itemId } });

export const writerActivity = (activity: "CREATE" | "UPDATE" | "DELETE") =>
    prisma.loggingActivity.findMany({ where: { email: WRITER_EMAIL, activity } });

// Read tests (T9): channels and issuance rows give the "Sales" history; suppliers give the commercial block.
export async function seedChannels(): Promise<void> {
    await prisma.issuanceChannel.createMany({
        data: [
            { code: `${PREFIX}SHOPEE`, name: "Shopee", created_by: SEED_EMAIL },
            { code: `${PREFIX}TOKO`, name: "Tokopedia", created_by: SEED_EMAIL },
        ],
    });
}

export async function seedIssuance(itemId: string, channelCode: string, year: number, month: number, qty: number): Promise<void> {
    const channel = await prisma.issuanceChannel.findUniqueOrThrow({ where: { code: `${PREFIX}${channelCode}` } });
    await prisma.itemIssuance.create({
        data: { item_id: itemId, item_type: "FG", channel_id: channel.id, year, month, qty, created_by: SEED_EMAIL },
    });
}

export async function seedPreferredSupplier(
    itemId: string,
    options: { code: string; name: string; price: number; is_fragrance?: boolean },
): Promise<void> {
    const supplier = await prisma.supplier.create({
        data: {
            code: `${PREFIX}${options.code}`,
            name: options.name,
            slug: `${PREFIX}${options.code}`.toLowerCase(),
            is_fragrance: options.is_fragrance ?? false,
            updated_by: SEED_EMAIL,
        },
    });
    await prisma.itemSupplier.create({
        data: { item_id: itemId, supplier_id: supplier.id, unit_price: options.price, currency: "IDR", is_preferred: true },
    });
}

// Legacy tables (fg_recipes, finish_goods, forecast) are the current data that the new module must not touch (BR23).
export async function seedLegacyFg(code: string): Promise<string> {
    const fg = await prisma.finishGood.create({
        data: { code: `${PREFIX}${code}`, slug: `${PREFIX}${code}`.toLowerCase(), name: `${code} lama`, updated_by: SEED_EMAIL },
    });
    return fg.id;
}

export async function seedLegacyRecipe(legacyFgId: string, legacyRmSlug: string): Promise<void> {
    const rm = await prisma.rawMaterial.create({ data: { name: `${PREFIX} lama`, slug: `prd-leg-${legacyRmSlug}` } });
    await prisma.fGRecipe.create({
        data: {
            fg_id: legacyFgId,
            description: "Lama",
            updated_by: SEED_EMAIL,
            items: { create: [{ rm_id: rm.id, quantity: 0.5, use_size_calc: true }] },
        },
    });
}

export async function cleanup(): Promise<void> {
    // Issuance rows and the supplier rows go before the items they point to (Restrict FKs).
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
    // Lines go before the recipes and the recipes before the items (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: PREFIX } } });
    // Conversions go after their items (Restrict) and before their units; the levels die with the conversion.
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: PREFIX } } });
    // Legacy rows: the recipe items go before their raw materials (Restrict), forecasts before finish goods.
    const legacyFg = await prisma.finishGood.findMany({ where: { code: { startsWith: PREFIX } }, select: { id: true } });
    const legacyIds = legacyFg.map((row) => row.id);
    await prisma.fGRecipeItem.deleteMany({ where: { fg_id: { in: legacyIds } } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: legacyIds } } });
    await prisma.forecast.deleteMany({ where: { fg_id: { in: legacyIds } } });
    await prisma.finishGood.deleteMany({ where: { id: { in: legacyIds } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "prd-leg-" } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.unit.deleteMany({ where: { OR: [{ name: { startsWith: PREFIX } }, { name: { startsWith: FORMULA_UNIT_PREFIX } }] } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: { startsWith: "prd-" } } });
}
