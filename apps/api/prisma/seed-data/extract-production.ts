/**
 * Extracts a reviewable slice of the legacy production database into the JSON
 * fixtures that `prisma/seed.ts` consumes.
 *
 * READ-ONLY. Run manually; it is never part of `prisma db seed`:
 *   PROD_DATABASE_URL="postgres://..." bun prisma/seed-data/extract-production.ts
 *
 * The legacy schema differs from this repo's ERP schema (products/recipes/
 * product_issuances vs finish_goods/fg_recipes/fg_issuances), so every query
 * below maps legacy shapes onto the target ones. Columns the legacy schema has
 * no source for (supplier code/currency, RM slug, warehouse address) are
 * derived here and documented at their call site.
 */
import { Client, type QueryResultRow } from "pg";
import { publishSeedFixtures } from "./publish-fixtures.js";
import supplierFixture from "./suppliers.json" with { type: "json" };
import { validateSeedFixtures } from "./validate-fixtures.js";
import { normalizeSlug } from "../../src/lib/utils/normalize-slug.js";

/** Exact user-requested product-code suffixes, across all categories. */
const FG_CODE_PATTERN = "-(GOR|HOL)$";

const OUT_DIR = new URL(".", import.meta.url).pathname;
const stagedFixtures: Record<string, unknown[]> = {};

const url = process.env.PROD_DATABASE_URL;
if (!url) {
    console.error("PROD_DATABASE_URL is required (read-only production connection string).");
    process.exit(1);
}

if (new URL(url).searchParams.get("sslmode") !== "verify-full") {
    throw new Error("Production extraction requires sslmode=verify-full");
}
const client = new Client({ connectionString: url, connectionTimeoutMillis: 15000 });

const query = async <T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> => {
    const result = await client.query<T>(sql, params);
    return result.rows;
};

const num = (value: string | number | null): number => {
    const result = Number(value ?? 0);
    if (!Number.isFinite(result) || (typeof value === "string" && !value.trim())) {
        throw new Error("Source contains an invalid numeric value");
    }
    return result;
};

/** Snapshots carry only a closing quantity; qty_before is the prior month. */
const withQtyBefore = <T extends { year: number; month: number; qty: number }>(
    rows: T[],
    keyOf: (row: T) => string,
): (T & { qty_before: number })[] => {
    const byKey = new Map<string, T[]>();
    for (const row of rows) {
        const key = keyOf(row);
        const bucket = byKey.get(key);
        if (bucket) bucket.push(row);
        else byKey.set(key, [row]);
    }
    return [...byKey.values()].flatMap((bucket) => {
        bucket.sort((a, b) => a.year - b.year || a.month - b.month);
        return bucket.map((row, index) => ({
            ...row,
            qty_before: index === 0 ? row.qty : bucket[index - 1]!.qty,
        }));
    });
};

const write = async (name: string, rows: unknown[]): Promise<void> => {
    stagedFixtures[name] = rows;
};

async function main(): Promise<void> {
    await client.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = 30000");
    console.log("Extracting FG suffixes -GOR / -HOL (read-only)...");

    // ─── Finish Goods (+ forecast params) ───
    const finishGoods = await query<{
        id: number; code: string; name: string; gender: string; status: string; description: string | null;
        category: string; size: number | null; unit: string | null;
        z_value: string | null; lead_time: number | null;
        distribution_percentage: string | null; safety_percentage: string | null;
        reference_distribution_percentage: string | null;
    }>(
        `SELECT p.id, p.code, p.name, p.gender::text AS gender, p.status::text AS status, p.description,
                pt.name AS category, ps.size, u.name AS unit,
                p.z_value, p.lead_time, p.distribution_percentage, p.safety_percentage,
                p.reference_distribution_percentage
         FROM products p
         JOIN product_types pt ON pt.id = p.type_id
         LEFT JOIN product_size ps ON ps.id = p.size_id
         LEFT JOIN unit_of_materials u ON u.id = p.unit_id
         WHERE p.deleted_at IS NULL AND p.code ~ $1
         ORDER BY p.code`,
        [FG_CODE_PATTERN],
    );
    const productIds = finishGoods.map((fg) => fg.id);
    if (productIds.length === 0) throw new Error("No FG match the requested suffixes");
    await write("fg.json", finishGoods.map((fg) => ({
        code: fg.code,
        slug: normalizeSlug(fg.code),
        name: fg.name,
        gender: fg.gender,
        // Incompatible source statuses fail fixture validation rather than being remapped.
        status: fg.status,
        description: fg.description,
        category: fg.category,
        size: fg.size,
        unit: fg.unit,
        forecast_param: {
            z_value: fg.z_value === null ? null : num(fg.z_value),
            lead_time: fg.lead_time,
            distribution_percentage: num(fg.distribution_percentage),
            safety_percentage: num(fg.safety_percentage),
            reference_distribution_percentage:
                fg.reference_distribution_percentage === null ? null : num(fg.reference_distribution_percentage),
        },
    })));

    // ─── Raw Materials reachable from those FG via the BOM ───
    const rawMaterials = await query<{
        id: number; barcode: string | null; name: string; min_stock: string | null;
        category: string | null; unit: string | null;
    }>(
        `SELECT rm.id, rm.barcode, rm.name, rm.min_stock,
                rc.name AS category, ur.name AS unit
         FROM raw_materials rm
         LEFT JOIN raw_mat_categories rc ON rc.id = rm.raw_mat_categories_id
         LEFT JOIN unit_raw_materials ur ON ur.id = rm.unit_id
         WHERE rm.deleted_at IS NULL
           AND rm.id IN (
               SELECT r.raw_mat_id FROM recipes r
               JOIN products p ON p.id = r.product_id
               WHERE p.deleted_at IS NULL AND p.id = ANY($1::int[]) AND r.is_active
           )
         ORDER BY rm.id`,
        [productIds],
    );
    // Legacy raw_materials has no slug column; name is unique across this set.
    const rmSlugById = new Map(rawMaterials.map((rm) => [rm.id, normalizeSlug(rm.name)]));
    const rmSlugs = new Set(rmSlugById.values());
    if (rmSlugs.size !== rawMaterials.length) throw new Error("RM name slugs are not unique — fix the derivation before seeding");
    await write("rm.json", rawMaterials.map((rm) => ({
        slug: rmSlugById.get(rm.id)!,
        barcode: rm.barcode,
        name: rm.name,
        min_stock: rm.min_stock === null ? null : num(rm.min_stock),
        category: rm.category,
        unit: rm.unit && rm.unit.trim() ? rm.unit : null,
        // raw_materials.type is NULL for every legacy row, so there is no
        // "others" signal to carry over.
        is_others: false,
    })));

    // ─── Suppliers linked to those RM ───
    const suppliers = await query<{
        id: number; name: string; addresses: string | null; country: string | null;
        source: string | null; is_fragrance: boolean;
    }>(
        `SELECT s.id, s.name, s.addresses, s.country, s.source::text AS source,
                EXISTS (
                    SELECT 1 FROM supplier_materials sm2
                    JOIN raw_materials rm2 ON rm2.id = sm2.raw_material_id
                    WHERE sm2.supplier_id = s.id AND rm2.raw_mat_categories_id = 1
                ) AS is_fragrance
         FROM suppliers s
         WHERE s.id IN (
             SELECT sm.supplier_id FROM supplier_materials sm WHERE sm.raw_material_id = ANY($1::int[])
         )
         ORDER BY s.id`,
        [[...rmSlugById.keys()]],
    );
    // Preserve codes when narrowing the dataset; filtered row order is unstable.
    const existingCodes = new Map(supplierFixture.map((supplier) => [supplier.name, supplier.code]));
    if (existingCodes.size !== supplierFixture.length) throw new Error("Existing supplier names are ambiguous");
    const reservedCodes = new Set(supplierFixture.map((supplier) => supplier.code));
    const supplierCodeById = new Map<number, string>();
    for (const supplier of suppliers) {
        const retained = existingCodes.get(supplier.name);
        const code = retained ?? `SUP-LEGACY-${supplier.id}`;
        if (!retained && reservedCodes.has(code)) throw new Error(`Supplier code collision: ${code}`);
        reservedCodes.add(code);
        supplierCodeById.set(supplier.id, code);
    }
    await write("suppliers.json", suppliers.map((supplier) => ({
        code: supplierCodeById.get(supplier.id)!,
        slug: normalizeSlug(supplierCodeById.get(supplier.id)!),
        name: supplier.name,
        addresses: supplier.addresses,
        // Legacy `country` holds the sentinel values LOCAL/IMPORT rather than a
        // country for 24 of 25 rows; keep only real-looking values.
        country: supplier.country && !["LOCAL", "IMPORT"].includes(supplier.country) ? supplier.country : null,
        source: supplier.source === "IMPORT" ? "IMPORT" : "LOCAL",
        // No legacy currency column; every price in supplier_materials is IDR.
        currency: "IDR",
        is_fragrance: supplier.is_fragrance,
        // phone is @unique in the new schema and NULL for 24/25 legacy rows, so
        // it is deliberately not carried over rather than fabricated.
    })));

    // ─── Supplier → Material links ───
    const supplierMaterials = await query<{
        supplier_id: number; raw_material_id: number; unit_price: string;
        min_buy: string | null; lead_time: number | null; is_preferred: boolean;
    }>(
        `SELECT sm.supplier_id, sm.raw_material_id, sm.unit_price, sm.min_buy, sm.lead_time, sm.is_preferred
         FROM supplier_materials sm
         WHERE sm.raw_material_id = ANY($1::int[])
           AND sm.supplier_id = ANY($2::int[])
         ORDER BY sm.supplier_id, sm.raw_material_id`,
        [[...rmSlugById.keys()], [...supplierCodeById.keys()]],
    );
    await write("supplier-materials.json", supplierMaterials.map((link) => ({
        supplier_code: supplierCodeById.get(link.supplier_id)!,
        rm_slug: rmSlugById.get(link.raw_material_id)!,
        unit_price: num(link.unit_price),
        min_buy: link.min_buy === null ? null : num(link.min_buy),
        lead_time: link.lead_time,
        is_preferred: link.is_preferred,
    })));

    // ─── BOM: legacy `recipes` is one row per (product, rm); the new FGRecipe
    //     is one row per FG with many FGRecipeItem. ───
    const recipeRows = await query<{
        fg_code: string; raw_mat_id: number; quantity: string;
        use_size_calc: boolean; description: string | null;
    }>(
        `SELECT p.code AS fg_code, r.raw_mat_id, r.quantity, r.use_size_calc, r.description
         FROM recipes r
         JOIN products p ON p.id = r.product_id
         WHERE p.deleted_at IS NULL AND p.id = ANY($1::int[]) AND r.is_active
         ORDER BY p.code, r.raw_mat_id`,
        [productIds],
    );
    const recipeByFg = new Map<string, { fg_code: string; description: string | null; items: { rm_slug: string; quantity: number; use_size_calc: boolean }[] }>();
    for (const row of recipeRows) {
        let recipe = recipeByFg.get(row.fg_code);
        if (!recipe) {
            recipe = { fg_code: row.fg_code, description: row.description, items: [] };
            recipeByFg.set(row.fg_code, recipe);
        }
        recipe.items.push({
            rm_slug: rmSlugById.get(row.raw_mat_id) ?? (() => { throw new Error(`Missing recipe RM for ${row.fg_code}`); })(),
            quantity: num(row.quantity),
            use_size_calc: row.use_size_calc,
        });
    }
    await write("fg-recipes.json", [...recipeByFg.values()]);

    // ─── Warehouses & Outlets ───
    const warehouses = await query<{ code: string; name: string; type: string }>(
        `SELECT code, name, type::text AS type FROM warehouses WHERE deleted_at IS NULL ORDER BY id`,
    );
    await write("warehouses.json", warehouses.map((warehouse) => ({
        slug: normalizeSlug(warehouse.code),
        code: warehouse.code,
        name: warehouse.name,
        // Legacy type is a single enum; the new column is an array.
        type: [warehouse.type],
        // Legacy has no address/coordinates for warehouses.
        address: null,
        latitude: null,
        longitude: null,
    })));

    const outlets = await query<{ code: string; name: string; type: string; phone: string | null }>(
        `SELECT code, name, type::text AS type, phone FROM outlets WHERE deleted_at IS NULL ORDER BY id`,
    );
    await write("outlets.json", outlets.map((outlet) => ({
        slug: normalizeSlug(outlet.code),
        code: outlet.code,
        name: outlet.name,
        // Legacy OutletType is RETAIL|MARKETPLACE; the new enum uses ONLINE.
        type: outlet.type === "MARKETPLACE" ? "ONLINE" : "RETAIL",
        phone: outlet.phone,
        address: null,
        latitude: null,
        longitude: null,
    })));

    const outletWarehouses = await query<{ outlet_code: string; warehouse_code: string; priority: number }>(
        `SELECT o.code AS outlet_code, w.code AS warehouse_code, ow.priority
         FROM outlet_warehouses ow
         JOIN outlets o ON o.id = ow.outlet_id
         JOIN warehouses w ON w.id = ow.warehouse_id
         WHERE o.deleted_at IS NULL AND w.deleted_at IS NULL
         ORDER BY o.code, ow.priority, w.code`,
    );
    await write("outlet-warehouses.json", outletWarehouses.map((row) => ({
        outlet_code: row.outlet_code, warehouse_slug: normalizeSlug(row.warehouse_code), priority: row.priority,
    })));

    const warehouseSlugByCode = new Map(warehouses.map((warehouse) => [warehouse.code, normalizeSlug(warehouse.code)]));

    // ─── FG stock snapshots (one snapshot date per month) ───
    const fgStock = await query<{ fg_code: string; warehouse_code: string; year: number; month: number; qty: string }>(
        `SELECT p.code AS fg_code, w.code AS warehouse_code, pi.year, pi.month, pi.quantity AS qty
         FROM product_inventories pi
         JOIN products p ON p.id = pi.product_id
         JOIN warehouses w ON w.id = pi.warehouse_id
         WHERE p.deleted_at IS NULL AND p.id = ANY($1::int[]) AND w.deleted_at IS NULL
         ORDER BY p.code, w.code, pi.year, pi.month`,
        [productIds],
    );
    await write("fg-stocks.json", withQtyBefore(
        fgStock.map((row) => ({
            fg_code: row.fg_code,
            warehouse_slug: warehouseSlugByCode.get(row.warehouse_code)!,
            year: row.year,
            month: row.month,
            qty: Math.round(num(row.qty)),
        })),
        (row) => `${row.fg_code}|${row.warehouse_slug}`,
    ));

    // ─── RM stock snapshots — legacy keeps up to 3 rows per month across
    //     different `date` values, while RMStock is unique per period. ───
    const rmStock = await query<{ raw_material_id: number; warehouse_code: string; year: number; month: number; qty: string }>(
        `SELECT DISTINCT ON (ri.raw_material_id, ri.warehouse_id, ri.year, ri.month)
                ri.raw_material_id, w.code AS warehouse_code, ri.year, ri.month, ri.quantity AS qty
         FROM raw_material_inventories ri
         JOIN warehouses w ON w.id = ri.warehouse_id
         WHERE ri.raw_material_id = ANY($1::int[]) AND w.deleted_at IS NULL
         ORDER BY ri.raw_material_id, ri.warehouse_id, ri.year, ri.month, ri.date DESC, ri.id DESC`,
        [[...rmSlugById.keys()]],
    );
    await write("rm-stocks.json", withQtyBefore(
        rmStock.map((row) => ({
            rm_slug: rmSlugById.get(row.raw_material_id)!,
            warehouse_slug: warehouseSlugByCode.get(row.warehouse_code)!,
            year: row.year,
            month: row.month,
            qty: num(row.qty),
        })),
        (row) => `${row.rm_slug}|${row.warehouse_slug}`,
    ));

    // ─── FG issuance history. The `ALL` channel overlaps the per-channel rows
    //     and the forecast run sums every channel, so it is excluded to avoid
    //     double-counting history. ───
    const fgIssuance = await query<{ fg_code: string; channel: string; year: number; month: number; qty: string }>(
        `SELECT p.code AS fg_code, pi.type::text AS channel, pi.year, pi.month, pi.quantity AS qty
         FROM product_issuances pi
         JOIN products p ON p.id = pi.product_id
         WHERE p.deleted_at IS NULL AND p.id = ANY($1::int[]) AND pi.type <> 'ALL'
         ORDER BY p.code, pi.year, pi.month, pi.type`,
        [productIds],
    );
    await write("fg-issuances.json", fgIssuance.map((row) => ({
        fg_code: row.fg_code,
        channel: row.channel,
        year: row.year,
        month: row.month,
        qty: Math.round(num(row.qty)),
    })));

    const growth = await query<{ year: number; month: number; value: string }>(
        "SELECT year, month, value FROM forecasts_percentages ORDER BY year, month",
    );
    await write("forecast-growth.json", growth.map((row) => ({ ...row, value: num(row.value) })));
    const validated = validateSeedFixtures(stagedFixtures);
    await client.query("COMMIT");

    await publishSeedFixtures(OUT_DIR, validated);
    for (const [name, rows] of Object.entries(validated)) console.log("  %s: %d rows", name, rows.length);
    console.log("Extraction complete.");
}

main()
    .catch(async (error) => {
        // Do not print driver errors that could expose the supplied connection URL.
        console.error(error instanceof Error ? error.message.replace(/postgres(?:ql)?:\/\/\S+/g, "[redacted]") : "Extraction failed");
        await client.query("ROLLBACK").catch(() => undefined);
        process.exitCode = 1;
    })
    .finally(() => client.end());
