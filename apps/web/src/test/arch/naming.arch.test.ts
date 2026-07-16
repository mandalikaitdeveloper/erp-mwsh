import { test, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";

// FN1 — sub-module files use leaf-prefix naming: a single leaf segment
// before `.schema/.service/.queries.ts`, never a dotted compound that
// repeats an ancestor folder name (e.g. `inventory.fg.schema.ts` inside
// `features/inventory/fg/` — the exact anti-pattern frontend-dev-flow
// names). This deliberately does NOT require the leaf to equal its
// immediate parent directory name: legitimate exceptions exist —
// `features/suppliers/supplier.schema.ts` (plural folder, singular file,
// matching the backend module name per frontend-dev-flow's plural/singular
// rule) and auxiliary widget-specific files like
// `features/inventory/rm/rm-picker.queries.ts` (not a sub-module at all).
test("FN1: schema/service/queries files don't use a dotted-compound name repeating an ancestor folder", () => {
    const offenders: string[] = [];
    const root = join(process.cwd(), "src/features");

    const walk = (dir: string): void => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== "components" && entry.name !== "__tests__") walk(full);
                continue;
            }
            if (!entry.isFile()) continue;
            const m = entry.name.match(/^(.+)\.(schema|service|queries)\.ts$/);
            if (m && m[1]!.includes(".")) {
                offenders.push(full.replace(`${process.cwd()}/`, ""));
            }
        }
    };

    walk(root);
    expect(offenders).toEqual([]);
});
