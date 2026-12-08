import { test, expect } from "bun:test";
import { compareWithBaseline, findCrossFeatureImports, type SourceFile } from "./cross-feature-imports.js";
import { S1_BASELINE } from "./s1-baseline.js";

// S1 (A02): a file of one top-level feature must not import a file of another top-level feature.
// A top-level feature = first path segment under modules/application/. Cross-feature sharing belongs
// in src/lib/** or @erp/shared. Known hits live in s1-baseline.ts; a stale row fails, so the list only shrinks.
test("S1: modules do not import across top-level features", async () => {
    const files: SourceFile[] = [];
    for await (const path of new Bun.Glob("src/modules/application/**/*.ts").scan(".")) {
        files.push({ path, content: await Bun.file(path).text() });
    }

    const { unlisted, stale } = compareWithBaseline(findCrossFeatureImports(files), S1_BASELINE);

    expect(unlisted.map((hit) => `[S1] new cross-feature import: ${hit.file} -> ${hit.target}`)).toEqual([]);
    expect(stale.map((row) => `[S1] stale s1-baseline.ts row (import moved; delete the row): ${row.file} -> ${row.target}`)).toEqual([]);
});

test("S1 baseline rows give a reason", () => {
    for (const row of S1_BASELINE) expect(row.reason.length).toBeGreaterThan(20);
});
