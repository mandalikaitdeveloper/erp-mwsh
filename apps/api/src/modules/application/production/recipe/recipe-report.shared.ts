import { Prisma } from "@prisma/client";
import type { Context, MiddlewareHandler } from "hono";
import { getConnInfo } from "hono/bun";
import type {
    RequestProductionRecipeReportDTO,
    ResponseProductionRecipeReportDTO,
} from "@erp/shared/production/recipe/recipe.schema";
import { PRODUCTION_RECIPE_REPORT_COLUMN_KEYS } from "@erp/shared/production/recipe/recipe.schema";
import type { ReportCellDTO } from "@erp/shared/report/report.schema";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import { chunk } from "../../../../lib/utils/chunk.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";
import { containsPattern } from "./recipe-read.shared.js";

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
    use_size_calc: "USE SIZE CALC",
};

// The same filter as `listConditions` in recipe-read.shared.ts (BR5, BR13). The list filter is not exported,
// so this copy stays in step with it. recipe.report.test.ts compares the report rows with the list rows.
function reportConditions(query: RecipeReportQuery): Prisma.Sql[] {
    const conditions: Prisma.Sql[] = [
        Prisma.sql`i.type = 'FG'`,
        Prisma.sql`i.deleted_at IS NULL`,
        Prisma.sql`i.status::text IN ('ACTIVE', 'DISCONTINUE')`,
        Prisma.sql`EXISTS (SELECT 1 FROM production_recipe_lines l0 WHERE l0.recipe_item_id = i.id)`,
    ];
    if (query.status) conditions.push(Prisma.sql`i.status::text = ${query.status}`);
    if (query.recipe_state === "with_recipe") conditions.push(Prisma.sql`r.item_id IS NOT NULL`);
    if (query.recipe_state === "without_recipe") conditions.push(Prisma.sql`r.item_id IS NULL`);
    if (query.category_id !== undefined) conditions.push(Prisma.sql`i.category_id = ${query.category_id}`);
    if (query.size !== undefined) {
        conditions.push(Prisma.sql`i.size_id IN (SELECT fs.id FROM finish_good_sizes fs WHERE fs.size = ${query.size})`);
    }
    if (query.search) {
        const pattern = containsPattern(query.search);
        conditions.push(Prisma.sql`(
            i.sku ILIKE ${pattern} OR i.name ILIKE ${pattern}
            OR EXISTS (
                SELECT 1 FROM production_recipe_lines l
                JOIN items c ON c.id = l.component_item_id
                WHERE l.recipe_item_id = i.id AND (c.sku ILIKE ${pattern} OR c.name ILIKE ${pattern})
            )
        )`);
    }
    return conditions;
}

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

function toRow(fg: { sku: string; name: string; unit: { name: string } }, line: LineRow, keys: readonly ReportKey[]): Record<string, ReportCellDTO> {
    const cells: Record<ReportKey, ReportCellDTO> = {
        fg_sku: fg.sku,
        fg_name: fg.name,
        fg_unit: fg.unit.name,
        rm_sku: line.component.sku,
        rm_name: line.component.name,
        rm_unit: line.component.unit.name,
        quantity: Number(line.quantity),
        use_size_calc: line.use_size_calc,
    };
    return Object.fromEntries(keys.map((key) => [key, cells[key]]));
}

type LineRow = {
    quantity: Prisma.Decimal;
    use_size_calc: boolean;
    component: { sku: string; name: string; unit: { name: string } };
};

/**
 * The report rows of one request, in one read-only snapshot. The cap and the selection are checked before
 * the rows are read (S18): 400 over 50,000 rows, 409 when a selected recipe left the filter (BR15, AC23).
 */
export async function readRecipeReport(tx: Tx, request: RecipeReportRequest): Promise<ResponseProductionRecipeReportDTO> {
    const query: RecipeReportQuery = request.query ?? {};
    const selected = request.scope === "SELECTED" ? request.selected_ids : undefined;
    const conditions = reportConditions(query);
    if (selected) conditions.push(Prisma.sql`i.id = ANY(${[...selected]}::text[])`);
    const where = Prisma.join(conditions, " AND ");

    assertReportSize(await countEmittedRows(tx, where));
    const ids = await readOrderedItemIds(tx, query, where);
    if (selected) assertSelectedMembership(selected, ids);

    const keys: readonly ReportKey[] = request.columns ?? PRODUCTION_RECIPE_REPORT_COLUMN_KEYS;
    const batches = await Promise.all(chunk(ids, ID_BATCH).map(async (batch) => {
        const [items, lines] = await Promise.all([
            tx.item.findMany({ where: { id: { in: batch } }, include: { unit: true } }),
            tx.productionRecipeLine.findMany({
                where: { recipe_item_id: { in: batch } },
                orderBy: { id: "asc" },
                include: { component: { include: { unit: true } } },
            }),
        ]);
        return { items, lines };
    }));
    const itemById = new Map(batches.flatMap((batch) => batch.items).map((item) => [item.id, item]));
    const linesById = new Map<string, LineRow[]>();
    for (const line of batches.flatMap((batch) => batch.lines)) {
        const list = linesById.get(line.recipe_item_id) ?? [];
        list.push(line);
        linesById.set(line.recipe_item_id, list);
    }
    const rows = ids.flatMap((id) => {
        const fg = itemById.get(id);
        return fg ? (linesById.get(id) ?? []).map((line) => toRow(fg, line, keys)) : [];
    });
    return {
        title: RECIPE_REPORT_TITLE,
        columns: keys.map((key) => ({ key, label: LABELS[key] })),
        rows,
        total: rows.length,
    };
}

// Formula-safe cells: a text cell that starts with a formula character gets an apostrophe (AB2, S18).
const FORMULA_START = /^[=+\-@＝＋－＠\t\r\n]/;
const escapeCell = (value: ReportCellDTO): string => {
    if (value === null) return "";
    if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
    const text = String(value);
    const safe = typeof value === "string" && FORMULA_START.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// UTF-8 BOM, CRLF line ends, formula-safe cells (S18). The BOM is the `﻿` escape (L187).
export function serializeReportCsv(report: ResponseProductionRecipeReportDTO): Buffer {
    const lines = [
        report.columns.map((column) => escapeCell(column.label)).join(","),
        ...report.rows.map((row) => report.columns.map((column) => escapeCell(row[column.key] ?? null)).join(",")),
    ];
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
}

// The activity line names the scope and the column count, never the row data (S02, print-report).
export const describeRecipeReport = (purpose: "csv" | "print", request: RecipeReportRequest): string =>
    `${purpose === "csv" ? "Unduh CSV" : "Cetak"} resep (${request.scope}, ${request.columns?.length ?? PRODUCTION_RECIPE_REPORT_COLUMN_KEYS.length} kolom)`;

// S15: the report takes 30 requests per minute per account and per client IP (namespace production-recipe-report).
// The identity is the trusted connection address; a forwarded header can be spoofed, so it is never read.
const clientIpIdentity = (c: Context): string => {
    let ip = "127.0.0.1";
    try {
        const address = getConnInfo(c).remote.address;
        if (address) ip = address;
    } catch { /* No connection info (for example in a unit test): use the shared fallback bucket. */ }
    return `ip:${ip}`;
};
const limitReportsPerAccount = rateLimiter({ namespace: "production-recipe-report", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false });
const limitReportsPerIp = rateLimiter({ namespace: "production-recipe-report-ip", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false, identify: clientIpIdentity });
export const limitReports: MiddlewareHandler = async (c, next) => {
    await limitReportsPerAccount(c, async () => { await limitReportsPerIp(c, next); });
};
