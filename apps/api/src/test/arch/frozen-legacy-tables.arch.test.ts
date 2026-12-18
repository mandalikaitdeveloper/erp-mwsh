import { expect, test } from "bun:test";
import { Glob } from "bun";
import { join, sep } from "node:path";

// S12b T17 (BR14, AC24, plan N5 and N7): after S12b no source file reads or writes a frozen legacy table.
// The legacy tables keep their rows and their Prisma models (data.md §5); only the allowlist below may name them.
const REPO_ROOT = join(import.meta.dir, "..", "..", "..", "..", "..");
const SCAN_ROOTS = ["apps/api/src", "apps/api/scripts", "packages/shared/src", "apps/web/src"] as const;

/** Frozen tables of data.md §5 with their Prisma delegates. `forecast_config_histories` and `purchase_approval_corrections` are live. */
const FROZEN_TABLES: readonly { table: string; delegate: string }[] = [
    { table: "finish_goods", delegate: "finishGood" },
    { table: "raw_materials", delegate: "rawMaterial" },
    { table: "finish_good_categories", delegate: "finishGoodCategory" },
    { table: "raw_mat_categories", delegate: "rawMatCategories" },
    { table: "fg_stocks", delegate: "fGStock" },
    { table: "rm_stocks", delegate: "rMStock" },
    { table: "stock_movements", delegate: "stockMovement" },
    { table: "stock_condition_documents", delegate: "stockConditionDocument" },
    { table: "stock_document_attachments", delegate: "stockDocumentAttachment" },
    { table: "fg_issuances", delegate: "fGIssuance" },
    { table: "rm_issuances", delegate: "rMIssuance" },
    { table: "fg_recipes", delegate: "fGRecipe" },
    { table: "fg_recipe_items", delegate: "fGRecipeItem" },
    { table: "supplier_materials", delegate: "supplierMaterial" },
    { table: "fg_sheet_sync_failures", delegate: "fGSheetSyncFailure" },
    { table: "raw_material_sheet_sync_failures", delegate: "rawMaterialSheetSyncFailure" },
    { table: "rm_anchor_group_items", delegate: "rmAnchorGroupItem" },
    { table: "qc_handover_items", delegate: "qCHandoverItem" },
];
/** Relation of `purchase_approval_corrections` to the legacy RM. The column `anchor_rm_id` stays (old rows). */
const BANNED_RELATION = "anchor_rm";

/** Exact paths or folders (trailing slash) that may name a frozen table (plan N5). */
const ALLOWLIST: readonly string[] = [
    "apps/api/prisma/",
    "apps/api/scripts/item-migration/",
    "apps/api/scripts/item-gate/",
    "apps/api/src/test/scripts/item-migration/",
    "apps/api/src/test/scripts/item-gate/",
    "apps/api/src/test/setup.ts",
    "apps/api/src/test/migration/",
    // Migration test, needs finish_goods; remove when the frozen tables are dropped.
    "apps/api/src/test/forecast/settings/settings.migration.test.ts",
    // Warehouse type enum case test, not a table reference.
    "packages/shared/src/integration/warehouse/warehouse.schema.test.ts",
    // Remove with the old-row filters in S12d; FK guards stay until the frozen tables are dropped (plan N8).
    "apps/api/src/test/fixtures/legacy-rows.ts",
    // Q23 history readers.
    "apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts",
    "apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts",
    "apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts",
    // role-change guard keeps legacy history; S12d decides
    "apps/api/src/modules/application/warehouse/warehouse.service.ts",
    // Integration stock document id check: no reuse of a pre-cutover movement id.
    "apps/api/src/modules/integration/stock-document/stock-document.service.ts",
    // This file holds the name list.
    "apps/api/src/test/arch/frozen-legacy-tables.arch.test.ts",
];

const isAllowed = (path: string): boolean => ALLOWLIST.some((entry) => (entry.endsWith("/") ? path.startsWith(entry) : path === entry));

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The relation, in a `select`, an `include`, a `where`, or a property access. `anchor_rm_id` does not match (`_` is a word character).
const RELATION_PATTERN = new RegExp(`\\b${BANNED_RELATION}\\b`);

/** Remove block and line comments, so a doc comment that names an old table is not a read. */
const stripComments = (source: string): string =>
    source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

/**
 * Names of the frozen tables, delegates, and the relation that the source mentions.
 * `\b` keeps `item_stock_movements` and `item_issuances` clear (the `_` is a word character).
 * A delegate needs a leading `.`, so a local variable such as `stockMovement` is not a hit.
 */
const findReferences = (source: string): string[] => {
    const code = stripComments(source);
    const found: string[] = [];
    for (const { table, delegate } of FROZEN_TABLES) {
        if (new RegExp(`\\b${escape(table)}\\b`).test(code)) found.push(table);
        if (new RegExp(`\\.\\s*${escape(delegate)}\\b`).test(code)) found.push(delegate);
    }
    if (RELATION_PATTERN.test(code)) found.push(BANNED_RELATION);
    return found;
};

async function listFiles(): Promise<string[]> {
    const files: string[] = [];
    for (const root of SCAN_ROOTS) {
        let matched = 0;
        for await (const path of new Glob("**/*.{ts,tsx}").scan({ cwd: join(REPO_ROOT, root), onlyFiles: true })) {
            if (path.split(sep).includes("node_modules")) continue;
            files.push(`${root}/${path}`);
            matched += 1;
        }
        // A wrong root must fail, not pass with zero files.
        expect(matched, `scan root matches no file: ${root}`).toBeGreaterThan(0);
    }
    return files.sort();
}

test("BR14: the scanner finds each frozen table name", () => {
    for (const { table } of FROZEN_TABLES) {
        expect(findReferences(`await db.$queryRaw\`SELECT 1 FROM ${table} AS t\``), table).toContain(table);
        expect(findReferences(`await db.$queryRaw\`SELECT 1 FROM "public"."${table}"\``), `quoted ${table}`).toContain(table);
    }
});

test("AC24: the scanner finds each frozen Prisma delegate", () => {
    for (const { delegate } of FROZEN_TABLES) {
        expect(findReferences(`await prisma.${delegate}.findMany({ where })`), delegate).toContain(delegate);
        expect(findReferences(`await tx.${delegate}\n  .create({ data })`), `tx ${delegate}`).toContain(delegate);
    }
});

test("BR14: the scanner finds the anchor_rm relation but not the anchor_rm_id column", () => {
    expect(findReferences("select: { anchor_rm: { select: { id: true } } }")).toEqual([BANNED_RELATION]);
    expect(findReferences("where: { anchor_rm_id: null }")).toEqual([]);
});

test("BR14: item tables, live tables, local variables, and comments are not a reference", () => {
    expect(findReferences("await db.$queryRaw`SELECT 1 FROM item_stock_movements JOIN item_issuances ON true`")).toEqual([]);
    expect(findReferences("await db.$queryRaw`SELECT 1 FROM item_stock_document_attachments`")).toEqual([]);
    expect(findReferences("await prisma.forecastConfigHistory.create({ data }); await prisma.purchaseApprovalCorrection.create({ data });")).toEqual([]);
    expect(findReferences("const stockMovement = await prisma.itemStockMovement.create({ data }); stockMovement.id;")).toEqual([]);
    expect(findReferences("// the old finish_goods table and prisma.finishGood are never read\nconst a = 1;")).toEqual([]);
    expect(findReferences("/** Not fg_stocks, not tx.rMStock. */\nconst b = 2;")).toEqual([]);
});

test("BR14: the allowlist matches an exact path and a folder, nothing else", () => {
    expect(isAllowed("apps/api/prisma/seed.ts")).toBe(true);
    expect(isAllowed("apps/api/src/test/setup.ts")).toBe(true);
    expect(isAllowed("apps/api/src/test/setup.reset.test.ts")).toBe(false);
    expect(isAllowed("apps/api/prisma-other/x.ts")).toBe(false);
    expect(isAllowed("apps/api/src/modules/application/forecast/forecast.service.ts")).toBe(false);
});

test("AC24: no source file outside the allowlist names a frozen legacy table, delegate, or relation", async () => {
    const files = await listFiles();
    expect(files.length).toBeGreaterThan(500);
    const violations: string[] = [];
    for (const path of files) {
        if (isAllowed(path)) continue;
        const found = findReferences(await Bun.file(join(REPO_ROOT, path)).text());
        if (found.length > 0) violations.push(`${path}: ${[...new Set(found)].join(", ")}`);
    }
    expect(violations).toEqual([]);
});
