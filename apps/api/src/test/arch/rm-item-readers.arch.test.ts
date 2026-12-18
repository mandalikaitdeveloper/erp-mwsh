import { expect, test } from "bun:test";
import { Glob } from "bun";

// S3b-1 AB1 (plan T14, rule A02): a reader that moved to RM items never imports a legacy RM or FG helper and never reads
// `rm_stocks`, `fg_recipe_items`, or `supplier_materials`. The list is docs/modules/forecast/rm-items/flow.md → "Readers and
// writers that move in S3b". Old rows have no item_id (BR2), so a legacy read inflates totals.
// Left out on purpose: the RM_ENGINE files not yet on items (`rm-forecast.{mutation,reset}.shared.ts`, `run/*`,
// `model-history/*`, `history/*`) and the files that keep a legacy helper beside its item version (`rm-forecast.{bom,issuance}.shared.ts`,
// `rm-usage.shared.ts`, N2). `rm-forecast.run.shared.ts` moved in S3b-2 T9 (BR22) and reads item rows only.
const RM_DIR = "src/modules/application/forecast/rm";
const READERS = [
    `${RM_DIR}/rm-forecast.{service,controller,route,schema}.ts`,
    `${RM_DIR}/internal/rm-planning.{scope,item-scope,source,read,mutation,report,snapshot}.shared.ts`,
    `${RM_DIR}/internal/rm-planning.utils.ts`,
    `${RM_DIR}/internal/rm-forecast.{read,db,types,run}.shared.ts`,
    `${RM_DIR}/internal/rm-forecast.mapper.utils.ts`,
    `${RM_DIR}/internal/rm-note.read.shared.ts`,
    `${RM_DIR}/internal/rm-open-po.shared.ts`,
    `${RM_DIR}/internal/rm-work-order*.shared.ts`,
    `${RM_DIR}/internal/rm-write-eligibility.shared.ts`,
    `${RM_DIR}/internal/rm-recommendation-settings.shared.ts`,
    `${RM_DIR}/note/*.ts`,
    `${RM_DIR}/sign-off/*.ts`,
    "src/modules/application/forecast/internal/sign-off/{sign-off-content,recommendation-stage,recommendation-gate}.shared.ts",
    "src/modules/application/forecast/recipe/recipe-bom.item.shared.ts",
    "src/modules/application/forecast/internal/forecast.stock.shared.ts",
    "src/lib/planning/recipe-bom.utils.ts",
    "src/modules/application/item/item-trash.service.ts",
];

// S12b T15 removed the legacy hosts (`forecast.stock.shared.ts` no longer declares `loadOperationalRmStock` or `loadQcRmStock`)
// and the allowed legacy import of `recommendation-stage.shared.ts`. No reader may use a legacy helper name now.
// The frozen-table arch test (`frozen-legacy-tables.arch.test.ts`) owns every legacy table name and delegate.
const LEGACY_HOSTS: Readonly<Record<string, string>> = {};

// A reader that keeps one legacy import for old rows, with the reason. The scan allows only the named export.
const ALLOWED_LEGACY: Readonly<Record<string, { names: readonly string[]; reason: string }>> = {};

const LEGACY_NAMES = ["loadBomProjection", "fetchPlanningGroupMap", "EXCLUDED_FORECAST_RM_BARCODES", "loadOperationalRmStock", "loadQcRmStock"] as const;
const LEGACY_NAME = new RegExp(`\\b(?:${LEGACY_NAMES.join("|")})\\b`, "g");

/** Remove block and line comments, so a doc comment that names an old helper is not a use. */
const stripComments = (source: string): string =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

const findViolations = (path: string, source: string): string[] => {
    const code = stripComments(source);
    const found: string[] = [];
    const host = path in LEGACY_HOSTS;
    const allowed = ALLOWED_LEGACY[path]?.names ?? [];
    const named = [...new Set(code.match(LEGACY_NAME) ?? [])];
    if (host) {
        // A host never imports a legacy name from another file.
        if (new RegExp(`import[^;]*\\b(?:${LEGACY_NAMES.join("|")})\\b[^;]*from`).test(code)) found.push(`${path}: imports a legacy helper`);
        return found;
    }
    for (const name of named) if (!allowed.includes(name)) found.push(`${path}: uses the legacy helper ${name}`);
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
    for (const host of Object.keys(LEGACY_HOSTS)) expect(files.has(host), `legacy host is not in the reader list: ${host}`).toBe(true);
    for (const path of Object.keys(ALLOWED_LEGACY)) expect(files.has(path), `allowed file is not in the reader list: ${path}`).toBe(true);
    return [...files].sort();
}

test("AB1: the scanner catches a legacy helper import in a reader", () => {
    const path = "src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts";
    for (const name of LEGACY_NAMES) {
        expect(findViolations(path, `import { ${name} } from "../x.js";`), name).toHaveLength(1);
    }
});

test("AB1: item tables and comments are not a legacy helper use", () => {
    const path = "src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts";
    expect(findViolations(path, "await db.$queryRaw`SELECT 1 FROM item_stock_balances JOIN item_suppliers ON true`")).toEqual([]);
    expect(findViolations(path, "// the old loadBomProjection is never read\nconst a = 1;")).toEqual([]);
    expect(findViolations(path, "/** Not fetchPlanningGroupMap. */\nconst b = 2;")).toEqual([]);
});

test("AB1: no S3b reader imports a legacy helper", async () => {
    const files = await listReaders();
    expect(files.length).toBeGreaterThan(25);
    const violations: string[] = [];
    for (const path of files) violations.push(...findViolations(path, await Bun.file(path).text()));
    expect(violations).toEqual([]);
});
