import { expect, test } from "bun:test";
import { Glob } from "bun";

// S8 AB3 (plan T17): a reader that moved to FG items never reads the old FG tables or imports the legacy FG helpers.
// The list is flow.md → "Readers and writers that move in S8". Old FG rows have no item_id (BR5), so a legacy read inflates totals.
const READERS = [
    "src/modules/application/forecast/forecast.{service,controller,route,schema}.ts",
    "src/modules/application/forecast/forecast.percentage.engine.ts",
    "src/modules/application/forecast/run/**/*.ts",
    "src/modules/application/forecast/internal/forecast.{run,read,mutation,reset,period-lock,safety-scope,outlet-safety-stock,stock,db,types,mapper}.{shared,utils}.ts",
    "src/modules/application/forecast/settings/*.ts",
    "src/modules/application/forecast/sales-analytics/*.ts",
    "src/lib/planning/settings.bootstrap.engine.ts",
    "src/modules/integration/forecast-group/*.ts",
    "src/modules/application/item/fg/**/*.ts",
    "src/modules/application/item/import/**/*.ts",
];

// Legacy hosts (plan N3): these files keep the FG-only helpers for recipe-bom.shared.ts and RM planning until S3b.
// A host may declare or read its own legacy table. No other reader may.
const LEGACY_HOSTS: Readonly<Record<string, string>> = {
    "src/modules/application/forecast/internal/forecast.stock.shared.ts": "loadOpeningFgStock reads fg_stocks",
    "src/modules/application/forecast/internal/forecast.types.shared.ts": "declares FG_SELECT and FORECAST_ELIGIBLE_FG_STATUSES",
    "src/modules/application/forecast/internal/forecast.safety-scope.shared.ts": "groupSalesJoin reads fg_issuances for the legacy BOM caller",
};
// The host is a reader as well (T9 changes it), so it is scanned for the import rule and for the table it does not own.
const HOST_FILES = Object.keys(LEGACY_HOSTS);

const LEGACY_NAME = /\b(?:loadOpeningFgStock|FG_SELECT|FORECAST_ELIGIBLE_FG_STATUSES)\b/;
// Table names in raw SQL, with optional schema and quotes.
const LEGACY_TABLE = /(?:"?public"?\s*\.\s*)?"?\bfg_(?:issuances|stocks)\b/;
// Prisma delegates and relation fields of the two models.
const LEGACY_DELEGATE = /\b(?:fGIssuance|fGStock|fg_issuances|fg_stocks)\s*[.:]/;

/** Remove block and line comments, so a doc comment that names an old table is not a read. */
const stripComments = (source: string): string =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

const findViolations = (path: string, source: string): string[] => {
    const code = stripComments(source);
    const found: string[] = [];
    const host = path in LEGACY_HOSTS;
    // A host declares its own legacy names; every other reader must not mention them (import or use).
    if (!host && LEGACY_NAME.test(code)) found.push(`${path}: uses a legacy FG helper`);
    if (!host && (LEGACY_TABLE.test(code) || LEGACY_DELEGATE.test(code))) found.push(`${path}: reads fg_issuances or fg_stocks`);
    // A host never imports a legacy helper from another file.
    if (host && /import[^;]*\b(?:loadOpeningFgStock|FG_SELECT|FORECAST_ELIGIBLE_FG_STATUSES)\b[^;]*from/.test(code)) {
        found.push(`${path}: imports a legacy FG helper`);
    }
    return found;
};

async function listReaders(): Promise<string[]> {
    const files = new Set<string>();
    for (const pattern of READERS) {
        let matched = 0;
        for await (const path of new Glob(pattern).scan(".")) {
            if (path.endsWith(".test.ts")) continue;
            files.add(path);
            matched += 1;
        }
        // A wrong glob or cwd must fail, not pass with zero files.
        expect(matched, `pattern matches no file: ${pattern}`).toBeGreaterThan(0);
    }
    for (const host of HOST_FILES) expect(files.has(host), `legacy host is not in the reader list: ${host}`).toBe(true);
    return [...files].sort();
}

test("AB3: the scanner catches a legacy helper import in a reader", () => {
    const path = "src/modules/application/forecast/internal/forecast.run.shared.ts";
    expect(findViolations(path, 'import { loadOpeningFgStock } from "./forecast.stock.shared.js";')).toHaveLength(1);
    expect(findViolations(path, 'import { FG_SELECT } from "./forecast.types.shared.js";')).toHaveLength(1);
    expect(findViolations(path, "const ok = FORECAST_ELIGIBLE_FG_STATUSES.includes(status);")).toHaveLength(1);
});

test("AB3: the scanner catches a read of fg_issuances or fg_stocks in raw SQL, a delegate, or a relation", () => {
    const path = "src/modules/application/forecast/sales-analytics/sales-analytics.service.ts";
    expect(findViolations(path, "await db.$queryRaw`SELECT 1 FROM fg_issuances`")).toHaveLength(1);
    expect(findViolations(path, 'await db.$queryRaw`SELECT 1 FROM "public"."fg_stocks" AS s`')).toHaveLength(1);
    expect(findViolations(path, "await db.fGIssuance.findMany({ where })")).toHaveLength(1);
    expect(findViolations(path, "select: { fg_stocks: { select: { qty: true } } }")).toHaveLength(1);
});

test("AB3: item tables and comments are not a legacy read", () => {
    const path = "src/modules/application/forecast/sales-analytics/sales-analytics.service.ts";
    expect(findViolations(path, "await db.$queryRaw`SELECT 1 FROM item_issuances WHERE item_id IS NOT NULL`")).toEqual([]);
    expect(findViolations(path, "// the old fg_issuances table is never read\nconst a = 1;")).toEqual([]);
    expect(findViolations(path, "/** Not loadOpeningFgStock. */\nconst b = 2;")).toEqual([]);
});

test("AB3: a legacy host may declare its helper but never imports one", () => {
    const host = "src/modules/application/forecast/internal/forecast.stock.shared.ts";
    expect(findViolations(host, "export const loadOpeningFgStock = async () => db.$queryRaw`SELECT 1 FROM fg_stocks`")).toEqual([]);
    expect(findViolations(host, 'import { FG_SELECT } from "./forecast.types.shared.js";')).toHaveLength(1);
});

test("AB3: no S8 reader imports a legacy FG helper or reads fg_issuances or fg_stocks", async () => {
    const files = await listReaders();
    expect(files.length).toBeGreaterThan(30);
    const violations: string[] = [];
    for (const path of files) violations.push(...findViolations(path, await Bun.file(path).text()));
    expect(violations).toEqual([]);
});
