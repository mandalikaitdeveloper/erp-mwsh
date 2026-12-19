import { z } from "zod";
import { GENDER, ItemStatus, OutletType, SupplierCurrency, SupplierSource, WarehouseType } from "@prisma/client";

const text = z.string().min(1);
const numeric = z.number().finite();
const period = { year: z.number().int().min(1).max(32767), month: z.number().int().min(1).max(12) };
const address = { address: z.string().nullable(), latitude: z.string().nullable(), longitude: z.string().nullable() };
const channel = z.enum(["OFFLINE", "ONLINE", "SPIN_WHEEL", "GARANSI_OUT", "B2B", "LAIN_LAIN", "BAGI_VIAL"]);

export const seedFixturesSchema = z.object({
    "fg.json": z.array(z.object({
        code: text.regex(/-(GOR|HOL)$/, "FG code must end in -GOR or -HOL"), slug: text,
        name: text, gender: z.enum(GENDER), status: z.enum(ItemStatus), description: z.string().nullable(),
        category: text, size: numeric.nullable(), unit: z.string().nullable(),
        forecast_param: z.object({
            z_value: numeric.nullable(), lead_time: z.number().int().nullable(),
            distribution_percentage: numeric, safety_percentage: numeric,
            reference_distribution_percentage: numeric.nullable(),
        }).strict(),
    }).strict()).min(1),
    "rm.json": z.array(z.object({
        // The barcode is the item SKU (BR16), so every RM needs one.
        slug: text, barcode: text, name: text, min_stock: numeric.nullable(),
        category: z.string().nullable(), unit: z.string().nullable(), is_others: z.boolean(),
    }).strict()),
    "suppliers.json": z.array(z.object({
        code: text, slug: text, name: text, addresses: z.string().nullable(), country: z.string().nullable(),
        source: z.enum(SupplierSource), currency: z.enum(SupplierCurrency), is_fragrance: z.boolean(),
    }).strict()),
    "supplier-materials.json": z.array(z.object({
        supplier_code: text, rm_slug: text, unit_price: numeric, min_buy: numeric.nullable(),
        lead_time: z.number().int().nullable(), is_preferred: z.boolean(),
    }).strict()),
    "fg-recipes.json": z.array(z.object({
        fg_code: text, description: z.string().nullable(),
        items: z.array(z.object({ rm_slug: text, quantity: numeric, use_size_calc: z.boolean() }).strict()).min(1),
    }).strict()),
    "warehouses.json": z.array(z.object({
        slug: text, code: text, name: text, type: z.array(z.enum(WarehouseType)).min(1), ...address,
    }).strict()),
    "outlets.json": z.array(z.object({
        slug: text, code: text, name: text, type: z.enum(OutletType), phone: z.string().nullable().transform((value) => value?.trim() || null), ...address,
    }).strict()),
    "outlet-warehouses.json": z.array(z.object({
        outlet_code: text, warehouse_slug: text, priority: z.number().int().positive(),
    }).strict()),
    "fg-stocks.json": z.array(z.object({
        fg_code: text, warehouse_slug: text, ...period, qty: z.number().int(), qty_before: z.number().int(),
    }).strict()),
    "rm-stocks.json": z.array(z.object({
        rm_slug: text, warehouse_slug: text, ...period, qty: numeric, qty_before: numeric,
    }).strict()),
    "fg-issuances.json": z.array(z.object({ fg_code: text, channel, ...period, qty: z.number().int() }).strict()),
    "forecast-growth.json": z.array(z.object({ ...period, value: numeric }).strict()),
}).strict();

export type SeedFixtures = z.infer<typeof seedFixturesSchema>;

function unique<T>(name: string, rows: T[], key: (row: T) => string): Set<string> {
    const keys = new Set<string>();
    for (const row of rows) {
        const value = key(row);
        if (keys.has(value)) throw new Error(`${name}: duplicate key ${value}`);
        keys.add(value);
    }
    return keys;
}

function reference(name: string, keys: Set<string>, value: string): void {
    if (!keys.has(value)) throw new Error(`${name}: missing reference ${value}`);
}

/** Validate every fixture before publishing an extraction or mutating the DB. */
export function validateSeedFixtures(input: unknown): SeedFixtures {
    const data = seedFixturesSchema.parse(input);
    const fg = unique("fg.json", data["fg.json"], (row) => row.code);
    unique("fg.json slug", data["fg.json"], (row) => row.slug);
    const rm = unique("rm.json", data["rm.json"], (row) => row.slug);
    unique("rm.json barcode", data["rm.json"].filter((row) => row.barcode !== null), (row) => row.barcode ?? "");
    const supplier = unique("suppliers.json", data["suppliers.json"], (row) => row.code);
    unique("suppliers.json slug", data["suppliers.json"], (row) => row.slug);
    unique("suppliers.json name", data["suppliers.json"], (row) => row.name);
    const warehouse = unique("warehouses.json", data["warehouses.json"], (row) => row.slug);
    unique("warehouses.json code", data["warehouses.json"], (row) => row.code);
    const outlet = unique("outlets.json", data["outlets.json"], (row) => row.code);
    unique("outlets.json slug", data["outlets.json"], (row) => row.slug);
    const recipeCodes = unique("fg-recipes.json", data["fg-recipes.json"], (row) => row.fg_code);
    const usedRm = new Set<string>();
    for (const recipe of data["fg-recipes.json"]) {
        reference("fg-recipes.json FG", fg, recipe.fg_code);
        for (const item of recipe.items) {
            reference("fg-recipes.json RM", rm, item.rm_slug);
            usedRm.add(item.rm_slug);
        }
    }
    for (const code of fg) reference("fg.json recipe", recipeCodes, code);
    for (const slug of rm) reference("rm.json active recipe", usedRm, slug);
    unique("supplier-materials.json", data["supplier-materials.json"], (row) => `${row.supplier_code}|${row.rm_slug}`);
    unique("supplier-materials.json preferred", data["supplier-materials.json"].filter((row) => row.is_preferred), (row) => row.rm_slug);
    for (const row of data["supplier-materials.json"]) {
        reference("supplier-materials.json supplier", supplier, row.supplier_code);
        reference("supplier-materials.json RM", rm, row.rm_slug);
    }
    unique("outlet-warehouses.json", data["outlet-warehouses.json"], (row) => `${row.outlet_code}|${row.warehouse_slug}`);
    unique("outlet-warehouses.json priority", data["outlet-warehouses.json"], (row) => `${row.outlet_code}|${row.priority}`);
    const fgWarehouses = new Set(data["warehouses.json"].filter((row) => row.type.includes("FINISH_GOODS")).map((row) => row.slug));
    for (const row of data["outlet-warehouses.json"]) {
        reference("outlet-warehouses.json outlet", outlet, row.outlet_code);
        reference("outlet-warehouses.json FG warehouse", fgWarehouses, row.warehouse_slug);
    }
    unique("fg-stocks.json", data["fg-stocks.json"], (row) => `${row.fg_code}|${row.warehouse_slug}|${row.year}|${row.month}`);
    for (const row of data["fg-stocks.json"]) {
        reference("fg-stocks.json FG", fg, row.fg_code);
        reference("fg-stocks.json warehouse", warehouse, row.warehouse_slug);
    }
    unique("rm-stocks.json", data["rm-stocks.json"], (row) => `${row.rm_slug}|${row.warehouse_slug}|${row.year}|${row.month}`);
    for (const row of data["rm-stocks.json"]) {
        reference("rm-stocks.json RM", rm, row.rm_slug);
        reference("rm-stocks.json warehouse", warehouse, row.warehouse_slug);
    }
    unique("fg-issuances.json", data["fg-issuances.json"], (row) => `${row.fg_code}|${row.channel}|${row.year}|${row.month}`);
    for (const row of data["fg-issuances.json"]) reference("fg-issuances.json FG", fg, row.fg_code);
    unique("forecast-growth.json", data["forecast-growth.json"], (row) => `${row.year}|${row.month}`);
    return data;
}
