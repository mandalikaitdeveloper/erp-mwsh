import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { fetchItemOpenPoQuantityMap, fetchOpenPoQuantityMap } from "../../src/modules/application/forecast/rm/internal/rm-open-po.shared.js";
import { conversionRatios, lineRatio, readLevels, type RatioLine } from "../../src/modules/application/forecast/recipe/recipe-bom.item.shared.js";
import { carriedFgStock, carriedOnlyFgStock, carriedOnlyRmStock, carriedRmStock, rmItemIsLive } from "../item-migration/carried-stock.js";
import { assertAllowedDatabase } from "./allow-list.js";
import type { GateSide } from "./args.js";

/**
 * Data part of the release gate (BR20, AB6, N5). Side A reads the legacy tables (the `main` schema); side B reads the
 * item tables (the `staging` schema after the script). Both clones hold every table. Every query is a plain read in one
 * READ ONLY transaction. A paired RM row joins its FG SKU on side A (data.md §1), so both sides name a row by the SKU
 * that the item will have. A renamed SKU of the mapping file is joined later, in the compare step.
 */
export const DATA_GROUPS = ["master", "stock", "issuance", "recipe_lines", "suppliers", "open_po_lines", "work_orders"] as const;
export type DataGroup = (typeof DATA_GROUPS)[number];
export type DataRow = Record<string, string | number | boolean | null>;
/** `paired_fg_skus`: FG SKUs of the live paired RM rows (side A only; side B has no pair). The intended differences ID1 and ID6 use them. */
export type DataExport = {
    side: GateSide; groups: Record<DataGroup, DataRow[]>; paired_fg_skus: string[]; count_fg_stock_skus: string[]; paired_rms: PairedRm[]; anchor_members: AnchorMember[];
    open_po_outstanding: OpenPoOutstanding[];
    /** Side A only (S12c-2 CODE review F1): the GOOD carried balance of keys with no row in the cutover month, per SKU. Side B has none. */
    carried_only_stock: CarriedOnlyStock[];
    recipe_line_ratios: RecipeLineRatio[];
};
/**
 * Side B only (d1-F2): the line unit to item unit ratio `n / d` of a recipe line with a converted unit. A line with no unit has ratio 1 and is not listed.
 * `line_id` is the id of the recipe line, the same text as the `line_id` of its `recipe_lines` row: one recipe and component pair can hold several lines.
 */
export type RecipeLineRatio = { line_id: string; sku: string; component_sku: string; n: string; d: string };
/**
 * Side A only: per SKU, the sum of the GOOD carried balances whose latest row is before the cutover month (no row in the cutover month). It is the stock that
 * items count and `main` does not, so rule C needs it to explain a stock gain exactly. `src_type` and `src_id` follow the side A `stock` group. Exact decimal text.
 */
export type CarriedOnlyStock = { sku: string; src_type: "FG" | "RM"; src_id: string | null; qty: string };
/**
 * Outstanding open PO of a SKU in the item unit (T8h, Q31), as the forecast of that side counts it: side A the anchor group members, side B the FG items
 * flagged for purchase. Exact decimal text. An export made before T8h has none.
 */
/** `src_type` and `src_id` name the side A source as the data groups do (the mapping key); side B rows carry neither. */
export type OpenPoOutstanding = { sku: string; quantity: string; src_type?: "FG" | "RM"; src_id?: string | null };
/**
 * A member of a frozen anchor group (side A only; Q30, S12c-1 T8g): the member SKU, its yield in pieces per sheet, and the anchor (KA) SKU with
 * its KG per sheet. The value relations of the KT recipe line and of the KA need read them. `anchor_src_id` is the id of the anchor RM (the mapping key).
 * Numbers are exact decimal text.
 */
export type AnchorMember = { sku: string; anchor_sku: string; anchor_src_id?: string | null; yield: string; kg_per_sheet: string };
/**
 * A paired RM by its source identity (side A only): the compare step resolves a mapping row of the RM (by barcode or by
 * `id:<uuid>`) to its FG item, because side A reports the rows of a paired RM as rows of the FG SKU (ID7).
 */
export type PairedRm = { rm_id: string; barcode: string | null; fg_sku: string };

type Reader = Pick<Prisma.TransactionClient, "$queryRaw">;

/** One READ ONLY, repeatable-read transaction: all groups read one snapshot, and a write fails (AB6). */
export async function withExportTransaction<T>(db: Pick<PrismaClient, "$transaction">, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return db.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return run(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 600_000 });
}

/** Rows sort by their values in code-unit order, so both sides give one order whatever the database collation. */
function sortRows(rows: DataRow[]): DataRow[] {
    const key = (row: DataRow): string => JSON.stringify(Object.values(row));
    return rows.sort((left, right) => {
        const a = key(left);
        const b = key(right);
        return a < b ? -1 : a > b ? 1 : 0;
    });
}

// Cutover month as the script reads it (data.md A2): the month of now() in Asia/Jakarta. now() is fixed inside a transaction.
const MONTH_START = Prisma.sql`(date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta'))::date`;
const OPEN_PO = Prisma.sql`po.status::text IN ('ORDERED', 'PARTIALLY_RECEIVED')`;

const sideA: Record<DataGroup, (db: Reader) => Promise<DataRow[]>> = {
    master: (db) => db.$queryRaw<DataRow[]>`
        SELECT fg.code AS sku, 'FG' AS type, fg.name, c.name AS category, u.name AS unit, fg.status::text AS status,
               fg.gender::text AS gender, s.size AS size, NULL::text AS min_stock, fg.is_others, (fg.deleted_at IS NOT NULL) AS deleted,
               'FG' AS src_type, NULL::text AS src_id
        FROM finish_goods fg
        LEFT JOIN finish_good_categories c ON c.id = fg.category_id
        LEFT JOIN units u ON u.id = fg.unit_id
        LEFT JOIN finish_good_sizes s ON s.id = fg.size_id
        UNION ALL
        SELECT COALESCE(rm.barcode, ''), 'RM', rm.name, c.name, u.name, 'ACTIVE', NULL::text, NULL::int, rm.min_stock::numeric(18,2)::text,
               rm.is_others, (rm.deleted_at IS NOT NULL), 'RM', rm.id::text
        FROM raw_materials rm
        LEFT JOIN raw_mat_categories c ON c.id = rm.raw_mat_categories_id
        LEFT JOIN units u ON u.id = rm.unit_id
        WHERE rm.paired_fg_id IS NULL`,
    stock: (db) => db.$queryRaw<DataRow[]>`
        SELECT sku, location_id, condition, SUM(qty)::numeric(18,2)::text AS qty, src_type, src_id FROM (
            SELECT fg.code AS sku, s.location_id, s.stock_condition::text AS condition, s.qty::numeric AS qty,
                   'FG' AS src_type, NULL::text AS src_id
            FROM ${carriedFgStock(MONTH_START)} s JOIN finish_goods fg ON fg.id = s.fg_id
            WHERE fg.deleted_at IS NULL
            UNION ALL
            SELECT COALESCE(pfg.code, rm.barcode, ''), s.location_id, s.stock_condition::text, s.qty,
                   CASE WHEN pfg.id IS NULL THEN 'RM' ELSE 'FG' END, CASE WHEN pfg.id IS NULL THEN rm.id::text END
            FROM ${carriedRmStock(MONTH_START)} s JOIN raw_materials rm ON rm.id = s.rm_id LEFT JOIN finish_goods pfg ON pfg.id = rm.paired_fg_id
            WHERE ${rmItemIsLive}
        ) legacy
        GROUP BY sku, location_id, condition, src_type, src_id
        HAVING SUM(qty) <> 0`,
    issuance: (db) => db.$queryRaw<DataRow[]>`
        SELECT sku, channel, year, month, SUM(qty)::numeric(18,2)::text AS qty, src_type, src_id FROM (
            SELECT fg.code AS sku, ic.code AS channel, f.year::int AS year, f.month::int AS month, f.qty::numeric AS qty,
                   'FG' AS src_type, NULL::text AS src_id
            FROM fg_issuances f JOIN finish_goods fg ON fg.id = f.fg_id JOIN issuance_channels ic ON ic.id = f.channel_id
            UNION ALL
            SELECT COALESCE(pfg.code, rm.barcode, ''), ic.code, r.year::int, r.month::int, r.qty,
                   CASE WHEN pfg.id IS NULL THEN 'RM' ELSE 'FG' END, CASE WHEN pfg.id IS NULL THEN rm.id::text END
            FROM rm_issuances r JOIN raw_materials rm ON rm.id = r.rm_id LEFT JOIN finish_goods pfg ON pfg.id = rm.paired_fg_id
            JOIN issuance_channels ic ON ic.id = r.channel_id
        ) legacy
        GROUP BY sku, channel, year, month, src_type, src_id`,
    recipe_lines: (db) => db.$queryRaw<DataRow[]>`
        SELECT fg.code AS sku, COALESCE(cpfg.code, crm.barcode, '') AS component_sku, ri.quantity::numeric(18,6)::text AS quantity,
               ri.use_size_calc, 'FG' AS src_type, NULL::text AS src_id,
               CASE WHEN cpfg.id IS NULL THEN 'RM' ELSE 'FG' END AS component_src_type, CASE WHEN cpfg.id IS NULL THEN crm.id::text END AS component_src_id
        FROM fg_recipe_items ri
        JOIN finish_goods fg ON fg.id = ri.fg_id
        JOIN raw_materials crm ON crm.id = ri.rm_id
        LEFT JOIN finish_goods cpfg ON cpfg.id = crm.paired_fg_id`,
    suppliers: (db) => db.$queryRaw<DataRow[]>`
        SELECT COALESCE(pfg.code, rm.barcode, '') AS sku, s.code AS supplier_code, sm.unit_price::numeric(20,4)::text AS unit_price,
               sm.currency::text AS currency, sm.min_buy::numeric(18,2)::text AS min_buy, sm.lead_time, sm.is_preferred,
               CASE WHEN pfg.id IS NULL THEN 'RM' ELSE 'FG' END AS src_type, CASE WHEN pfg.id IS NULL THEN rm.id::text END AS src_id
        FROM supplier_materials sm
        JOIN suppliers s ON s.id = sm.supplier_id
        JOIN raw_materials rm ON rm.id = sm.raw_material_id
        LEFT JOIN finish_goods pfg ON pfg.id = rm.paired_fg_id`,
    open_po_lines: (db) => db.$queryRaw<DataRow[]>`
        SELECT COALESCE(pfg.code, rm.barcode, '') AS sku, po.po_number, poi.ordered_qty::numeric(18,2)::text AS ordered_qty,
               poi.cancelled_qty::numeric(18,2)::text AS cancelled_qty, poi.unit_price::numeric(20,4)::text AS unit_price,
               CASE WHEN pfg.id IS NULL THEN 'RM' ELSE 'FG' END AS src_type, CASE WHEN pfg.id IS NULL THEN rm.id::text END AS src_id
        FROM purchase_order_items poi
        JOIN purchase_orders po ON po.id = poi.po_id
        JOIN raw_materials rm ON rm.id = poi.rm_id
        LEFT JOIN finish_goods pfg ON pfg.id = rm.paired_fg_id
        WHERE ${OPEN_PO}`,
    work_orders: (db) => db.$queryRaw<DataRow[]>`
        SELECT COALESCE(pfg.code, rm.barcode, '') AS sku, w.year::int AS year, w.month::int AS month, w.quantity::numeric(18,2)::text AS quantity,
               w.status::text AS status, w.source::text AS source,
               CASE WHEN pfg.id IS NULL THEN 'RM' ELSE 'FG' END AS src_type, CASE WHEN pfg.id IS NULL THEN rm.id::text END AS src_id
        FROM rm_work_orders w
        JOIN raw_materials rm ON rm.id = w.rm_id
        LEFT JOIN finish_goods pfg ON pfg.id = rm.paired_fg_id`,
};

const sideB: Record<DataGroup, (db: Reader) => Promise<DataRow[]>> = {
    master: (db) => db.$queryRaw<DataRow[]>`
        SELECT i.sku, i.type::text AS type, i.name, c.name AS category, u.name AS unit, i.status::text AS status,
               i.gender::text AS gender, s.size AS size, i.min_stock::numeric(18,2)::text AS min_stock, i.is_others,
               (i.deleted_at IS NOT NULL) AS deleted
        FROM items i
        JOIN item_categories c ON c.id = i.category_id
        JOIN units u ON u.id = i.unit_id
        LEFT JOIN finish_good_sizes s ON s.id = i.size_id`,
    stock: (db) => db.$queryRaw<DataRow[]>`
        SELECT i.sku, COALESCE(b.warehouse_id, b.outlet_id) AS location_id, b.stock_condition::text AS condition,
               b.qty::numeric(18,2)::text AS qty
        FROM item_stock_balances b JOIN items i ON i.id = b.item_id
        WHERE b.qty <> 0`,
    issuance: (db) => db.$queryRaw<DataRow[]>`
        SELECT i.sku, ic.code AS channel, n.year::int AS year, n.month::int AS month, n.qty::numeric(18,2)::text AS qty
        FROM item_issuances n JOIN items i ON i.id = n.item_id JOIN issuance_channels ic ON ic.id = n.channel_id`,
    recipe_lines: (db) => db.$queryRaw<DataRow[]>`
        SELECT r.sku, c.sku AS component_sku, l.quantity::numeric(18,6)::text AS quantity, l.use_size_calc, l.id::text AS line_id
        FROM production_recipe_lines l
        JOIN items r ON r.id = l.recipe_item_id
        JOIN items c ON c.id = l.component_item_id`,
    suppliers: (db) => db.$queryRaw<DataRow[]>`
        SELECT i.sku, s.code AS supplier_code, x.unit_price::numeric(20,4)::text AS unit_price, x.currency::text AS currency,
               x.min_buy::numeric(18,2)::text AS min_buy, x.lead_time, x.is_preferred
        FROM item_suppliers x JOIN items i ON i.id = x.item_id JOIN suppliers s ON s.id = x.supplier_id`,
    open_po_lines: (db) => db.$queryRaw<DataRow[]>`
        SELECT i.sku, po.po_number, poi.ordered_qty::numeric(18,2)::text AS ordered_qty,
               poi.cancelled_qty::numeric(18,2)::text AS cancelled_qty, poi.unit_price::numeric(20,4)::text AS unit_price
        FROM purchase_order_items poi
        JOIN purchase_orders po ON po.id = poi.po_id
        JOIN items i ON i.id = poi.item_id
        WHERE ${OPEN_PO}`,
    work_orders: (db) => db.$queryRaw<DataRow[]>`
        SELECT i.sku, w.year::int AS year, w.month::int AS month, w.quantity::numeric(18,2)::text AS quantity,
               w.status::text AS status, w.source::text AS source
        FROM rm_work_orders w JOIN items i ON i.id = w.item_id`,
};

/** Reads all seven data groups of BR20 for one side. Writes nothing; call it inside `withExportTransaction`. */
export async function exportData(db: Prisma.TransactionClient, side: GateSide): Promise<DataExport> {
    const readers = side === "A" ? sideA : sideB;
    const groups = {} as Record<DataGroup, DataRow[]>;
    for (const group of DATA_GROUPS) groups[group] = sortRows(await readers[group](db));
    return {
        side, groups,
        paired_fg_skus: side === "A" ? await readPairedFgSkus(db) : [],
        count_fg_stock_skus: side === "A" ? await readCountFgStockSkus(db) : [],
        paired_rms: side === "A" ? await readPairedRms(db) : [],
        anchor_members: side === "A" ? await readAnchorMembers(db) : [],
        open_po_outstanding: await readOpenPoOutstanding(db, side),
        carried_only_stock: side === "A" ? await readCarriedOnlyStock(db) : [],
        recipe_line_ratios: side === "B" ? await readRecipeLineRatios(db) : [],
    };
}

/**
 * The GOOD carried balance per side A SKU that comes from keys with no row in the cutover month (S12c-2 CODE review F1). Same SKU, source, and Trash rules
 * as the side A `stock` group: a paired RM lands on its FG code, an item in Trash is skipped (Q40). One set-based query in the same READ ONLY transaction (D09).
 */
async function readCarriedOnlyStock(db: Reader): Promise<CarriedOnlyStock[]> {
    const rows = await db.$queryRaw<CarriedOnlyStock[]>`
        SELECT sku, src_type, src_id, SUM(qty)::numeric(18,2)::text AS qty FROM (
            SELECT fg.code AS sku, s.qty::numeric AS qty, 'FG' AS src_type, NULL::text AS src_id
            FROM ${carriedOnlyFgStock(MONTH_START)} s JOIN finish_goods fg ON fg.id = s.fg_id
            WHERE fg.deleted_at IS NULL AND s.stock_condition::text = 'GOOD'
            UNION ALL
            SELECT COALESCE(pfg.code, rm.barcode, ''), s.qty,
                   CASE WHEN pfg.id IS NULL THEN 'RM' ELSE 'FG' END, CASE WHEN pfg.id IS NULL THEN rm.id::text END
            FROM ${carriedOnlyRmStock(MONTH_START)} s JOIN raw_materials rm ON rm.id = s.rm_id LEFT JOIN finish_goods pfg ON pfg.id = rm.paired_fg_id
            WHERE ${rmItemIsLive} AND s.stock_condition::text = 'GOOD'
        ) legacy
        GROUP BY sku, src_type, src_id
        HAVING SUM(qty) <> 0`;
    return rows.sort((left, right) => byCodeUnit(left.sku, right.sku) || byCodeUnit(left.src_id ?? "", right.src_id ?? ""));
}

/**
 * The line unit ratio to the item unit of each side B recipe line that holds a unit other than the item unit of its component (d1-F2). It is the real
 * `conversionRatios` and `lineRatio` of the item BOM, so the gate does not restate them. A line with no unit has ratio 1 and is not listed; side A
 * lines have no unit. Same READ ONLY transaction as the data groups.
 */
async function readRecipeLineRatios(db: Reader): Promise<RecipeLineRatio[]> {
    const lines = await db.$queryRaw<(RatioLine & { line_id: string; sku: string; component_sku: string })[]>`
        SELECT l.id::text AS line_id, r.sku, c.sku AS component_sku, l.unit_id, c.unit_id AS component_unit_id, c.unit_conversion_id AS component_conversion_id
        FROM production_recipe_lines l
        JOIN items r ON r.id = l.recipe_item_id
        JOIN items c ON c.id = l.component_item_id
        WHERE l.unit_id IS NOT NULL AND l.unit_id <> c.unit_id`;
    if (lines.length === 0) return [];
    const conversionIds = [...new Set(lines.flatMap((line) => (line.component_conversion_id === null ? [] : [line.component_conversion_id])))];
    const ratios = conversionRatios(lines, conversionIds.length > 0 ? await readLevels(db, conversionIds) : []);
    return lines
        .map((line) => ({ line_id: line.line_id, sku: line.sku, component_sku: line.component_sku, ...lineRatio(line, ratios) }))
        .sort((left, right) => byCodeUnit(left.sku, right.sku) || byCodeUnit(left.component_sku, right.component_sku) || byCodeUnit(left.line_id, right.line_id));
}

/** Every MEMBER of a frozen anchor group that holds a yield, with its anchor SKU and the KG per sheet of the group, in code-unit order of the member SKU. */
async function readAnchorMembers(db: Reader): Promise<AnchorMember[]> {
    const rows = await db.$queryRaw<{ sku: string; anchor_sku: string; anchor_src_id: string; yield: string; kg_per_sheet: string }[]>`
        SELECT COALESCE(mfg.code, mrm.barcode, '') AS sku, COALESCE(afg.code, arm.barcode, '') AS anchor_sku, arm.id::text AS anchor_src_id,
               mi.yield_per_anchor_unit::text AS yield, g.stock_per_anchor_unit::text AS kg_per_sheet
        FROM rm_anchor_group_items mi
        JOIN rm_anchor_groups g ON g.id = mi.group_id
        JOIN rm_anchor_group_items ai ON ai.group_id = g.id AND ai.role::text = 'ANCHOR'
        JOIN raw_materials mrm ON mrm.id = mi.rm_id
        LEFT JOIN finish_goods mfg ON mfg.id = mrm.paired_fg_id
        JOIN raw_materials arm ON arm.id = ai.rm_id
        LEFT JOIN finish_goods afg ON afg.id = arm.paired_fg_id
        WHERE mi.role::text = 'MEMBER' AND mi.yield_per_anchor_unit IS NOT NULL`;
    return rows.map((row) => ({ sku: row.sku, anchor_sku: row.anchor_sku, anchor_src_id: row.anchor_src_id, yield: row.yield, kg_per_sheet: row.kg_per_sheet })).sort((left, right) => byCodeUnit(left.sku, right.sku));
}

/**
 * The outstanding open PO per SKU, as the forecast of each build counts it (T8h, Q31): the real `fetchOpenPoQuantityMap` (side A, every RM) and
 * `fetchItemOpenPoQuantityMap` (side B, every item), so the gate does not restate the coverage rules. A SKU with nothing outstanding is not listed. Same READ ONLY transaction as the data groups.
 */
async function readOpenPoOutstanding(db: Prisma.TransactionClient, side: GateSide): Promise<OpenPoOutstanding[]> {
    const rows: OpenPoOutstanding[] = [];
    if (side === "A") {
        // Every live RM (the X1 recommendation nets the open PO of any RM). A paired RM is named by its FG, an RM with no FG by its id, as the data groups do.
        const rms = await db.$queryRaw<{ id: string; sku: string; paired: boolean }[]>`
            SELECT rm.id::text AS id, COALESCE(fg.code, rm.barcode, '') AS sku, (fg.id IS NOT NULL) AS paired
            FROM raw_materials rm
            LEFT JOIN finish_goods fg ON fg.id = rm.paired_fg_id
            WHERE rm.deleted_at IS NULL`;
        const outstanding = await fetchOpenPoQuantityMap(db, rms.map((rm) => rm.id));
        for (const rm of rms) {
            const quantity = outstanding.get(rm.id) ?? 0;
            if (quantity > 0) rows.push({ sku: rm.sku, quantity: String(quantity), src_type: rm.paired ? "FG" : "RM", src_id: rm.paired ? null : rm.id });
        }
    } else {
        // Every live item: the item forecast nets the open PO of any item that a recipe line or a recommendation reads.
        const items = await db.$queryRaw<{ id: string; sku: string }[]>`SELECT id::text AS id, sku FROM items WHERE deleted_at IS NULL`;
        const outstanding = await fetchItemOpenPoQuantityMap(db, items.map((item) => item.id));
        for (const item of items) {
            const quantity = outstanding.get(item.id) ?? 0;
            if (quantity > 0) rows.push({ sku: item.sku, quantity: String(quantity) });
        }
    }
    return rows.sort((left, right) => byCodeUnit(left.sku, right.sku));
}

/** Every RM that points to an FG (`raw_materials.paired_fg_id`), by id, in id order. */
async function readPairedRms(db: Reader): Promise<PairedRm[]> {
    const rows = await db.$queryRaw<{ rm_id: string; barcode: string | null; fg_sku: string }[]>`
        SELECT rm.id::text AS rm_id, rm.barcode, fg.code AS fg_sku
        FROM raw_materials rm JOIN finish_goods fg ON fg.id = rm.paired_fg_id
        ORDER BY rm.id::text`;
    return rows.map((row) => ({ rm_id: row.rm_id, barcode: row.barcode, fg_sku: row.fg_sku }));
}

/** The RM id of each slug that exists (side A result rows name an RM by slug). A slug with no RM has no entry. */
export async function readRmIdsBySlug(db: Reader, slugs: readonly string[]): Promise<Map<string, string>> {
    if (slugs.length === 0) return new Map();
    const rows = await db.$queryRaw<{ slug: string; id: string }[]>`SELECT slug, id::text AS id FROM raw_materials WHERE slug = ANY(${[...slugs]}::text[])`;
    return new Map(rows.map((row) => [row.slug, row.id]));
}

const byCodeUnit = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

/**
 * SKUs of live FGs with `count_fg_stock_in_rm_planning` on that have a live paired RM (ID1): side A adds the FG stock to
 * the RM planning of these FGs. Only these SKUs may lose a `recommendation_quantity` difference.
 */
async function readCountFgStockSkus(db: Reader): Promise<string[]> {
    const rows = await db.$queryRaw<{ sku: string }[]>`
        SELECT DISTINCT fg.code AS sku
        FROM finish_goods fg JOIN raw_materials rm ON rm.paired_fg_id = fg.id
        WHERE fg.count_fg_stock_in_rm_planning AND fg.deleted_at IS NULL AND rm.deleted_at IS NULL`;
    return rows.map((row) => row.sku).sort(byCodeUnit);
}

/** FG SKUs that a live paired RM points to (`raw_materials.paired_fg_id`), in code-unit order. */
async function readPairedFgSkus(db: Reader): Promise<string[]> {
    const rows = await db.$queryRaw<{ sku: string }[]>`
        SELECT DISTINCT fg.code AS sku
        FROM raw_materials rm JOIN finish_goods fg ON fg.id = rm.paired_fg_id
        WHERE rm.paired_fg_id IS NOT NULL AND rm.deleted_at IS NULL`;
    return rows.map((row) => row.sku).sort(byCodeUnit);
}

/** Refuses a database that is not on the allow list, opens its own connection, runs in one READ ONLY transaction, and closes it (N5). */
async function withReadOnlyConnection<T>(databaseUrl: string, allowedDatabases: readonly string[] | undefined, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    assertAllowedDatabase(databaseUrl, allowedDatabases);
    const pool = new Pool({ connectionString: databaseUrl, max: 2 });
    const client = new PrismaClient({ adapter: new PrismaPg(pool) });
    try {
        return await withExportTransaction(client, run);
    } finally {
        await client.$disconnect();
        await pool.end();
    }
}

/** The command path of the data export. The forecast runs never use this connection. */
export function runDataExport(databaseUrl: string, side: GateSide, allowedDatabases?: readonly string[]): Promise<DataExport> {
    return withReadOnlyConnection(databaseUrl, allowedDatabases, (tx) => exportData(tx, side));
}

/** The command path of the slug lookup: side A result rows get their RM id after the forecast read (q2-F1). */
export function runRmSlugLookup(databaseUrl: string, slugs: readonly string[], allowedDatabases?: readonly string[]): Promise<Map<string, string>> {
    return withReadOnlyConnection(databaseUrl, allowedDatabases, (tx) => readRmIdsBySlug(tx, slugs));
}
