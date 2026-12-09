import { Prisma } from "@prisma/client";
import type {
    RequestProductionRecipeReportDTO,
    ResponseProductionRecipeReportDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import { PRODUCTION_RECIPE_REPORT_COLUMN_KEYS } from "@erp/shared/production/recipe/recipe.schema";
import { quantityInItemUnit, ratioToText, unitValuesInTreeOrder } from "@erp/shared/lib/unit-ratio";
import type { ReportCellDTO } from "@erp/shared/report/report.schema";
import { formatRatio, type Ratio } from "../../../../lib/unit-ratio.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import { chunk } from "../../../../lib/utils/chunk.js";
import { limitTableReports } from "../../../../middleware/report-rate-limit.js";
import { listConditions } from "./recipe-read.shared.js";

// The table report of the recipe (docs/modules/production/recipe/README.md BR15, BR13; flow.md → Reads).
// One row is one recipe line of an FG item that the list filter returns. The rows follow the list order.

type Tx = Prisma.TransactionClient;
export type RecipeReportRequest = RequestProductionRecipeReportDTO;
type RecipeReportQuery = NonNullable<RecipeReportRequest["query"]>;
type ReportKey = (typeof PRODUCTION_RECIPE_REPORT_COLUMN_KEYS)[number];

export const RECIPE_REPORT_TITLE = "Resep (BOM)";
const ID_BATCH = 1000;

// The labels are the import headers (BR21): an export file imports again.
const LABELS: Record<ReportKey, string> = {
    fg_sku: "FG SKU",
    fg_name: "FG NAME",
    fg_unit: "FG UNIT",
    rm_sku: "RM SKU",
    rm_name: "RM NAME",
    rm_unit: "RM UNIT",
    quantity: "QUANTITY",
    unit: "UNIT",
    quantity_item_unit: "QUANTITY RM UNIT",
    use_size_calc: "USE SIZE CALC",
};

// The list filter (BR5, BR13) and the selection (BR15, AC23): the conditions of the row count and of the item read.
function reportConditions(query: RecipeReportQuery, selected: readonly string[] | undefined): Prisma.Sql[] {
    const conditions = listConditions(query);
    if (selected) conditions.push(Prisma.sql`i.id = ANY(${[...selected]}::text[])`);
    return conditions;
}

// A report row is one recipe line, so an item without lines emits nothing. The row count joins the lines and
// needs no probe of its own; the item read has no join, so it keeps this probe (one probe per item, AB7).
const HAS_LINES = Prisma.sql`EXISTS (SELECT 1 FROM production_recipe_lines l0 WHERE l0.recipe_item_id = i.id)`;

// The sort of the list (BR13): the last update is the recipe's update, or the item's when it has no recipe.
function sortExpression(sortBy: RecipeReportQuery["sortBy"]): Prisma.Sql {
    if (sortBy === "sku") return Prisma.sql`i.sku`;
    if (sortBy === "name") return Prisma.sql`i.name`;
    return Prisma.sql`COALESCE(r.updated_at, i.updated_at)`;
}

// Row count of the report: one row per emitted recipe line. Counted before any row is read (S18).
async function countEmittedRows(tx: Tx, where: Prisma.Sql): Promise<number> {
    const [row] = await tx.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total
        FROM items i
        LEFT JOIN production_recipes r ON r.item_id = i.id
        JOIN production_recipe_lines l ON l.recipe_item_id = i.id
        WHERE ${where}`;
    return row?.total ?? 0;
}

// The FG items of the report in list order. The tie-break is the item id, as the list does.
async function readOrderedItemIds(tx: Tx, query: RecipeReportQuery, where: Prisma.Sql): Promise<string[]> {
    const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT i.id
        FROM items i
        LEFT JOIN production_recipes r ON r.item_id = i.id
        WHERE ${where}
        ORDER BY ${sortExpression(query.sortBy)} ${direction}, i.id ASC`;
    return rows.map((row) => row.id);
}

// One report line with the names of its FG item and its component (the report columns only).
type LineRow = {
    recipe_item_id: string;
    fg_sku: string;
    fg_name: string;
    fg_unit: string;
    rm_sku: string;
    rm_name: string;
    rm_unit: string;
    quantity: Prisma.Decimal;
    use_size_calc: boolean;
    // The line unit (BR37): null is the item unit. The conversion of the component gives the ratio (BR39).
    unit_id: number | null;
    line_unit: string | null;
    rm_unit_id: number;
    rm_conversion_id: number | null;
};

// One level of a conversion, with the unit names (the names are not used by the walk, only the ids).
type LevelRow = {
    conversion_id: number;
    parent_unit_id: number;
    parent_unit: string;
    parent_quantity: Prisma.Decimal;
    child_unit_id: number;
    child_unit: string;
    child_quantity: Prisma.Decimal;
};

// Only a line with its own unit needs its conversion; the item unit has the ratio 1.
const needsConversion = (line: LineRow): boolean =>
    line.unit_id !== null && line.unit_id !== line.rm_unit_id && line.rm_conversion_id !== null;

const ONE: Ratio = { n: 1n, d: 1n };

// Units of a conversion → exact value in the base unit (the item unit), for the conversions of one batch (BR39).
type ConversionValues = Map<number, Map<number, Ratio>>;

function conversionValues(lines: readonly LineRow[], levels: readonly LevelRow[]): ConversionValues {
    const levelsOf = new Map<number, LevelRow[]>();
    for (const level of levels) levelsOf.set(level.conversion_id, [...(levelsOf.get(level.conversion_id) ?? []), level]);

    const result: ConversionValues = new Map();
    for (const line of lines.filter(needsConversion)) {
        const id = line.rm_conversion_id;
        if (id === null || result.has(id)) continue;
        // The item unit is the base unit of its conversion (unit-conversion BR7, composite FK).
        const values = unitValuesInTreeOrder({
            base_unit: { id: line.rm_unit_id, name: "" },
            levels: (levelsOf.get(id) ?? []).map((level) => ({
                parent_unit: { id: level.parent_unit_id, name: level.parent_unit },
                parent_quantity: level.parent_quantity.toFixed(),
                child_unit: { id: level.child_unit_id, name: level.child_unit },
                child_quantity: level.child_quantity.toFixed(),
            })),
        });
        result.set(id, new Map(values.map(({ unit, value }) => [unit.id, value])));
    }
    return result;
}

// BR39: quantity × the ratio of the line unit to the item unit, exact (the shared `quantityInItemUnit`, N5); only the
// shown text rounds (6 decimals). With BR46 and BR47 a stored unit is always in its conversion (flow F1 → Reads). A miss is
// an internal error, as in the detail and lookup reads (`lineUnitFields`): the report fails and the handler logs it.
function lineQuantityInItemUnit(line: LineRow, values: ConversionValues): string {
    const quantity = line.quantity.toFixed();
    if (line.unit_id === null || line.unit_id === line.rm_unit_id) return formatRatio(quantityInItemUnit(quantity, ratioToText(ONE)));
    const ratio = line.rm_conversion_id === null ? undefined : values.get(line.rm_conversion_id)?.get(line.unit_id);
    if (!ratio) throw new Error(`Recipe line unit ${line.unit_id} is not a unit of its component`);
    return formatRatio(quantityInItemUnit(quantity, ratioToText(ratio)));
}

function toRow(line: LineRow, values: ConversionValues, keys: readonly ReportKey[]): Record<string, ReportCellDTO> {
    const cells: Record<ReportKey, ReportCellDTO> = {
        fg_sku: line.fg_sku,
        fg_name: line.fg_name,
        fg_unit: line.fg_unit,
        rm_sku: line.rm_sku,
        rm_name: line.rm_name,
        rm_unit: line.rm_unit,
        quantity: Number(line.quantity),
        // BR44: the line unit name (the item unit name when the line has no unit), then the BR39 value.
        unit: line.line_unit ?? line.rm_unit,
        quantity_item_unit: lineQuantityInItemUnit(line, values),
        use_size_calc: line.use_size_calc,
    };
    return Object.fromEntries(keys.map((key) => [key, cells[key]]));
}

// One read per id batch: the lines of the batch, joined to their FG item and component (with their units).
// Ordered by the line id; the caller keeps the item order (D04, one statement per batch).
const readLineBatch = (tx: Tx, batch: string[]): Promise<LineRow[]> => tx.$queryRaw<LineRow[]>`
    SELECT l.recipe_item_id,
           fg.sku AS fg_sku, fg.name AS fg_name, fg_unit.name AS fg_unit,
           rm.sku AS rm_sku, rm.name AS rm_name, rm_unit.name AS rm_unit,
           l.quantity, l.use_size_calc,
           l.unit_id, line_unit.name AS line_unit, rm.unit_id AS rm_unit_id, rm.unit_conversion_id AS rm_conversion_id
    FROM production_recipe_lines l
    JOIN items fg ON fg.id = l.recipe_item_id
    JOIN units fg_unit ON fg_unit.id = fg.unit_id
    JOIN items rm ON rm.id = l.component_item_id
    JOIN units rm_unit ON rm_unit.id = rm.unit_id
    LEFT JOIN units line_unit ON line_unit.id = l.unit_id
    WHERE l.recipe_item_id = ANY(${batch}::text[])
    ORDER BY l.id ASC`;

// The levels of every conversion that a batch line needs, in one statement per batch (D09, no query per row).
const readLevels = (tx: Tx, conversionIds: number[]): Promise<LevelRow[]> => tx.$queryRaw<LevelRow[]>`
    SELECT cl.conversion_id,
           cl.parent_unit_id, parent_unit.name AS parent_unit, cl.parent_quantity,
           cl.child_unit_id, child_unit.name AS child_unit, cl.child_quantity
    FROM unit_conversion_levels cl
    JOIN units parent_unit ON parent_unit.id = cl.parent_unit_id
    JOIN units child_unit ON child_unit.id = cl.child_unit_id
    WHERE cl.conversion_id = ANY(${conversionIds}::int[])
    ORDER BY cl.conversion_id ASC, cl.id ASC`;

/**
 * The report rows of one request, in one read-only snapshot. The cap and the selection are checked before
 * the rows are read (S18): 400 over 50,000 rows, 409 when a selected recipe left the filter (BR15, AC23).
 */
export async function readRecipeReport(tx: Tx, request: RecipeReportRequest): Promise<ResponseProductionRecipeReportDTO> {
    const query: RecipeReportQuery = request.query ?? {};
    const selected = request.scope === "SELECTED" ? request.selected_ids : undefined;
    const conditions = reportConditions(query, selected);

    assertReportSize(await countEmittedRows(tx, Prisma.join(conditions, " AND ")));
    const ids = await readOrderedItemIds(tx, query, Prisma.join([...conditions, HAS_LINES], " AND "));
    if (selected) assertSelectedMembership(selected, ids);

    const keys: readonly ReportKey[] = request.columns ?? PRODUCTION_RECIPE_REPORT_COLUMN_KEYS;
    // F3: the batches run one after another, one read per batch (a batch holds whole items, so its lines group by item).
    // The rows are built per batch, so the ratio maps of a batch are dropped with it.
    const rowsById = new Map<string, Array<Record<string, ReportCellDTO>>>();
    for (const batch of chunk(ids, ID_BATCH)) {
        const lines = await readLineBatch(tx, batch);
        const conversionIds = [...new Set(lines.flatMap((line) => (needsConversion(line) && line.rm_conversion_id !== null ? [line.rm_conversion_id] : [])))];
        const values = conversionValues(lines, conversionIds.length > 0 ? await readLevels(tx, conversionIds) : []);
        for (const line of lines) {
            const list = rowsById.get(line.recipe_item_id) ?? [];
            list.push(toRow(line, values, keys));
            rowsById.set(line.recipe_item_id, list);
        }
    }
    const rows = ids.flatMap((id) => rowsById.get(id) ?? []);
    return {
        title: RECIPE_REPORT_TITLE,
        columns: keys.map((key) => ({ key, label: LABELS[key] })),
        rows,
        total: rows.length,
    };
}

// The activity line names the scope and the column count, never the row data (S02, print-report).
export const describeRecipeReport = (purpose: "csv" | "print", request: RecipeReportRequest): string =>
    `${purpose === "csv" ? "Unduh CSV" : "Cetak"} resep (${request.scope}, ${request.columns?.length ?? PRODUCTION_RECIPE_REPORT_COLUMN_KEYS.length} kolom)`;

// S15: the report takes 30 requests per minute per account and per client IP (namespace production-recipe-report).
export const limitReports = limitTableReports("production-recipe-report");
