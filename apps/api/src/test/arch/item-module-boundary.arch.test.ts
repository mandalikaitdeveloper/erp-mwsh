import { expect, test } from "bun:test";
import { Glob } from "bun";
import { posix } from "node:path";
import { Project } from "ts-morph";

// BR18: no existing module reads or writes items. Only the item module itself, the route
// registry, and the worker process may import from modules/application/item/.
const ITEM_DIR = "src/modules/application/item";
const ALLOWED_IMPORTERS: string[] = ["src/modules/application/app.routes.ts", "src/worker.ts"];

const resolveSpecifier = (from: string, specifier: string): string | null =>
    specifier.startsWith(".") ? posix.normalize(posix.join(posix.dirname(from), specifier)) : null;

const isInsideItem = (path: string): boolean => path === ITEM_DIR || path.startsWith(`${ITEM_DIR}/`);

test("BR18: no file outside modules/application/item imports it, except app.routes.ts and worker.ts", async () => {
    const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true });
    const scanned: string[] = [];
    const offenders: string[] = [];
    // Production code only: the item test suites import the module on purpose.
    for await (const path of new Glob("src/**/*.ts").scan(".")) {
        if (path.startsWith("src/test/") || isInsideItem(path) || ALLOWED_IMPORTERS.includes(path)) continue;
        scanned.push(path);
        const file = project.addSourceFileAtPath(path);
        const specifiers = [
            ...file.getImportDeclarations().map((d) => d.getModuleSpecifierValue()),
            ...file.getExportDeclarations().map((d) => d.getModuleSpecifierValue()).filter((s): s is string => s !== undefined),
        ];
        for (const specifier of specifiers) {
            const target = resolveSpecifier(path, specifier);
            if (target !== null && isInsideItem(target)) offenders.push(`${path} -> ${specifier}`);
        }
    }
    // A wrong glob or cwd must fail, not pass with zero files.
    expect(scanned).toContain("src/modules/application/purchase/po/receipt/receipt.service.ts");
    expect(offenders).toEqual([]);
});

test("BR18: the two allowed importers do import the item module", async () => {
    for (const path of ALLOWED_IMPORTERS) {
        expect(await Bun.file(path).text()).toMatch(/from ["']\.\/(modules\/application\/)?item\//);
    }
});
