// P1 (rule A09): pure calculation files do no I/O and read no clock.
// Why: formulas stay deterministic, so golden tests stay stable.
// ArchUnitTS cannot check external imports (hono, bullmq), so P1 is a text scan.
// Pass dates and database values to these files as arguments.
import { test, expect, describe } from "bun:test";

const EXPLICIT_FILES = [
    "src/lib/planning/forecast.formula.utils.ts",
    "src/lib/planning/forecast.stock-allocation.utils.ts",
    "src/lib/planning/recipe-bom.utils.ts",
    "src/lib/outlet-safety-stock.ts",
    "src/modules/application/purchase/internal/purchase.coverage.utils.ts",
];

const FORBIDDEN_PATH = /(?:^|\/)config\/(?:prisma|redis|queue|env)(?:\.js|\.ts)?$/;
const FORBIDDEN_PACKAGE =
    /^(?:hono|react|react-dom|bullmq|ioredis|pg|@prisma\/adapter-pg|googleapis)(?:\/|$)/;
const FORBIDDEN_RELATIVE = /\.(?:service|shared|route|controller|queue)(?:\.js|\.ts)?$/;

function isForbiddenSpecifier(spec: string): boolean {
    if (FORBIDDEN_PATH.test(spec)) return true;
    if (FORBIDDEN_PACKAGE.test(spec)) return true;
    if (spec.includes("lib/s3") || spec.includes("apps/web")) return true;
    return spec.startsWith(".") && FORBIDDEN_RELATIVE.test(spec);
}

// Text scan, not a parser. Value imports and re-exports only: type-only
// statements are skipped. Line comments are removed first.
function findPurityViolations(source: string): string[] {
    const text = source.replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");
    const violations: string[] = [];
    const checkSpecifier = (spec: string) => {
        if (isForbiddenSpecifier(spec)) {
            violations.push(`forbidden import "${spec}"`);
        }
    };

    for (const m of text.matchAll(/\bimport\s+["']([^"']+)["']/g)) {
        checkSpecifier(m[1]!);
    }
    for (const m of text.matchAll(
        /\b(?:import|export)\s+(type\s+)?[^;="'`()]*?\bfrom\s*["']([^"']+)["']/g,
    )) {
        if (!m[1]) checkSpecifier(m[2]!);
    }
    for (const m of text.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) {
        checkSpecifier(m[1]!);
    }

    if (/\bnew\s+Date\s*\(\s*\)/.test(text)) {
        violations.push("clock read: new Date()");
    }
    if (/\bDate\.now\s*\(/.test(text)) {
        violations.push("clock read: Date.now()");
    }
    return violations;
}

describe("P1 detector", () => {
    const rejects: Array<[string, string]> = [
        ["config/prisma", `import { prisma } from "../../config/prisma.js";`],
        ["config/redis", `import { redis } from "../config/redis";`],
        ["hono", `import { Hono } from "hono";`],
        ["bullmq", `import { Queue } from "bullmq";`],
        ["*.service", `import { x } from "./a.service.js";`],
        ["*.shared", `import { x } from "./a.shared.js";`],
        ["apps/web", `import { x } from "../../../web/apps/web/src/a";`],
        ["new Date()", `const d = new Date( );`],
        ["Date.now()", `const t = Date.now();`],
        [
            "multi-line import",
            `import {\n  prisma,\n  other,\n} from "../config/prisma.js";`,
        ],
        ["re-export", `export { prisma } from "../config/prisma.js";`],
        ["dynamic import", `const m = await import("bullmq");`],
    ];
    for (const [name, source] of rejects) {
        test(`rejects ${name}`, () => {
            expect(findPurityViolations(source).length).toBeGreaterThan(0);
        });
    }

    const allows: Array<[string, string]> = [
        ["@prisma/client", `import { Prisma } from "@prisma/client";`],
        ["type import", `import type { X } from "./a.shared.js";`],
        ["@erp/shared", `import { A } from "@erp/shared/forecast";`],
        ["new Date(value)", `const d = new Date(time);`],
        ["pure relative file", `import { AppError } from "../errors.js";`],
    ];
    for (const [name, source] of allows) {
        test(`allows ${name}`, () => {
            expect(findPurityViolations(source)).toEqual([]);
        });
    }
});

test("P1: pure calculation files do no I/O and read no clock", async () => {
    const files = new Set<string>(EXPLICIT_FILES);
    let globCount = 0;
    for await (const path of new Bun.Glob("src/**/*.calc.utils.ts").scan(".")) {
        files.add(path);
        globCount++;
    }
    expect(globCount).toBeGreaterThanOrEqual(2);

    const offenders: string[] = [];
    for (const path of EXPLICIT_FILES) {
        expect(await Bun.file(path).exists(), `${path} must exist`).toBe(true);
    }
    for (const path of [...files].sort()) {
        const source = await Bun.file(path).text();
        for (const message of findPurityViolations(source)) {
            offenders.push(`${path}: ${message}`);
        }
    }

    expect(offenders).toEqual([]);
});
