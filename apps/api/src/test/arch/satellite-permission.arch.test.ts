import { describe, expect, test } from "bun:test";
import { getAllPermissionKeys } from "@erp/shared/rbac/permissions";
import { appPrefixOf } from "@erp/shared/rbac/satellite";
import { Node, Project, SyntaxKind, type CallExpression } from "ts-morph";

// BR19, AC28, AC51: ERP never checks a satellite key with requirePerm or requireAnyPerm; a satellite key grants nothing
// inside ERP. The static registry holds no satellite key and no access key (N6), so a satellite key is data of an
// app catalog. The guard scans for the prefix of the one shipped satellite app, `drp:`, plus any prefix that an
// access key `sso:<app>:access` in the registry would name (BR18).
// The scan reads source text through ts-morph, not the modules: an import would load config/env, and the arch gate
// runs without a DATABASE_URL (ARCH_ONLY=1). Two checks:
//   1. every requirePerm / requireAnyPerm call: its arguments, and the initializers of the identifiers they name
//      (followed across files), name no satellite key and call no satellite helper;
//   2. no production source names a satellite key at all (a string with the prefix, or PERMISSIONS.<app>.*), so a key
//      that reaches a call through a function parameter is caught at its source.
// No production source reads a satellite key by name; the token service reads the app catalog from the database.
const GATE_CALLS = new Set(["requirePerm", "requireAnyPerm"]);
const SATELLITE_HELPERS = new Set(["appPrefixOf"]);
const SHIPPED_SATELLITE_PREFIXES = ["drp:"];
const MAX_FOLLOW_DEPTH = 4;
// The registry object holds every key by design. A PERMISSIONS.<app>.* path is checked by its text, so the identifier is not followed.
const REGISTRY_NAME = "PERMISSIONS";

const satellitePrefixes = (): string[] => [
    ...new Set([
        ...SHIPPED_SATELLITE_PREFIXES,
        ...getAllPermissionKeys().map((key) => appPrefixOf(key)).filter((prefix): prefix is string => prefix !== null),
    ]),
];

const namesSatelliteKey = (node: Node, prefixes: string[], depth = 0, seen = new Set<Node>()): string | null => {
    if (seen.has(node) || depth > MAX_FOLLOW_DEPTH) return null;
    seen.add(node);
    const modules = prefixes.map((prefix) => prefix.slice(0, -1));
    const parts = [node, ...node.getDescendants()];
    for (const part of parts) {
        if (Node.isStringLiteral(part) || Node.isNoSubstitutionTemplateLiteral(part)) {
            const value = part.getLiteralText();
            if (prefixes.some((prefix) => value.startsWith(prefix))) return `"${value}"`;
        }
        if (Node.isPropertyAccessExpression(part) && modules.some((name) => part.getText().startsWith(`PERMISSIONS.${name}.`))) return part.getText();
        if (Node.isCallExpression(part) && SATELLITE_HELPERS.has(part.getExpression().getText())) return `${part.getExpression().getText()}()`;
        if (Node.isIdentifier(part) && part.getText() !== REGISTRY_NAME && part !== node.getFirstChild()) {
            for (const definition of part.getDefinitionNodes()) {
                const initializer = Node.isVariableDeclaration(definition) ? definition.getInitializer() : undefined;
                const found = initializer ? namesSatelliteKey(initializer, prefixes, depth + 1, seen) : null;
                if (found) return found;
            }
        }
    }
    return null;
};

const gateCalls = (project: Project): CallExpression[] =>
    project.getSourceFiles().flatMap((source) =>
        source.getDescendantsOfKind(SyntaxKind.CallExpression).filter((call) => GATE_CALLS.has(call.getExpression().getText())),
    );

const where = (node: Node): string => `${node.getSourceFile().getFilePath().replace(/^.*\/apps\/api\//, "").replace(/^\//, "")}:${node.getStartLineNumber()}`;

const gateViolations = (project: Project, prefixes: string[]): string[] =>
    gateCalls(project).flatMap((call) =>
        call.getArguments().flatMap((argument) => {
            const found = namesSatelliteKey(argument, prefixes);
            return found ? [`${where(call)} ${call.getExpression().getText()} names ${found}`] : [];
        }),
    );

const sourceViolations = (project: Project, prefixes: string[]): string[] =>
    project.getSourceFiles().flatMap((source) => {
        const modules = prefixes.map((prefix) => prefix.slice(0, -1));
        return source.getDescendants().flatMap((node) => {
            if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
                return prefixes.some((prefix) => node.getLiteralText().startsWith(prefix)) ? [`${where(node)} string "${node.getLiteralText()}"`] : [];
            }
            if (Node.isPropertyAccessExpression(node) && modules.some((name) => node.getText().startsWith(`PERMISSIONS.${name}.`))) {
                return [`${where(node)} ${node.getText()}`];
            }
            return [];
        });
    });

const fixture = (files: Record<string, string>): Project => {
    const project = new Project({ useInMemoryFileSystem: true });
    for (const [name, text] of Object.entries(files)) project.createSourceFile(name, text);
    return project;
};

describe("N6, AC51: the static registry holds no satellite key", () => {
    test("no static key starts with drp: and none equals sso:<app>:access", () => {
        const keys = getAllPermissionKeys();
        expect(keys.filter((key) => key.startsWith("drp:"))).toEqual([]);
        expect(keys.filter((key) => appPrefixOf(key) !== null)).toEqual([]);
    });

    test("the guard still scans the drp: prefix, so it cannot pass by scanning nothing", () => {
        expect(satellitePrefixes()).toContain("drp:");
    });
});

describe("N6: requirePerm and requireAnyPerm take only PermissionKey values", () => {
    const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true });
    project.addSourceFilesAtPaths(["src/middleware/permission.ts"]);
    const parameterTypes = (name: string): string[] =>
        project.getSourceFileOrThrow("src/middleware/permission.ts").getVariableDeclarationOrThrow(name)
            .getInitializerIfKindOrThrow(SyntaxKind.ArrowFunction).getParameters().map((parameter) => parameter.getTypeNode()?.getText() ?? "");

    test("the key parameters are typed PermissionKey, never string", () => {
        // The second parameter is the scoped-key option of ADR 0008 (a boolean flag), not a key.
        expect(parameterTypes("requirePerm")).toEqual(["PermissionKey", "RequirePermOptions"]);
        expect(parameterTypes("requireAnyPerm")).toEqual(["PermissionKey[]"]);
    });
});

describe("the scanner itself", () => {
    const prefixes = ["drp:"];

    test("flags a literal, a PERMISSIONS path, a named constant, an array spread, a ternary, and a satellite helper", () => {
        const project = fixture({
            "/a.ts": `declare const requirePerm: (k: string) => void; requirePerm("drp:integration:read");`,
            "/b.ts": `declare const requirePerm: (k: string) => void; declare const PERMISSIONS: any; requirePerm(PERMISSIONS.drp.integrationRead);`,
            "/c.ts": `declare const requirePerm: (k: string) => void; const KEY = "drp:activity-log:read"; requirePerm(KEY);`,
            "/d.ts": `declare const requireAnyPerm: (...k: string[]) => void; const KEYS = ["supplier:read", "drp:integration:manage"]; requireAnyPerm(...KEYS);`,
            "/e.ts": `declare const requirePerm: (k: string) => void; declare const kind: string; requirePerm(kind === "a" ? "drp:integration:read" : "supplier:read");`,
            "/f.ts": `declare const requireAnyPerm: (...k: string[]) => void; declare const appPrefixOf: (k: string) => string | null; requireAnyPerm(appPrefixOf(access) as string);`,
        });

        expect(gateViolations(project, prefixes).map((line) => line.split(" ").slice(0, 3).join(" "))).toEqual([
            "a.ts:1 requirePerm names", "b.ts:1 requirePerm names", "c.ts:1 requirePerm names",
            "d.ts:1 requireAnyPerm names", "e.ts:1 requirePerm names", "f.ts:1 requireAnyPerm names",
        ]);
    });

    test("follows a constant that another file exports", () => {
        const project = fixture({
            "/keys.ts": `export const GATE = "drp:integration:read";`,
            "/route.ts": `import { GATE } from "./keys"; declare const requirePerm: (k: string) => void; requirePerm(GATE);`,
        });

        expect(gateViolations(project, prefixes)).toEqual(["route.ts:1 requirePerm names \"drp:integration:read\""]);
    });

    test("passes ERP keys, a parameter, and a name that only looks alike", () => {
        const project = fixture({
            "/a.ts": `declare const requirePerm: (k: string) => void; declare const requireAnyPerm: (...k: string[]) => void; declare const PERMISSIONS: any;
requirePerm("supplier:read"); requirePerm(PERMISSIONS.supplier.read); requireAnyPerm("forecast:read", "forecast:rm:read");
const gate = (permission: string) => requirePerm(permission);
requirePerm("sso:drp:access"); requirePerm("drpx:read");`,
        });

        expect(gateViolations(project, prefixes)).toEqual([]);
    });

    test("the source check flags a satellite key anywhere, so a key behind a function parameter is caught at its source", () => {
        const project = fixture({
            "/a.ts": `export const OWNER_KEYS = { drp: "drp:integration:read" };`,
            "/b.ts": `declare const PERMISSIONS: any; export const K = PERMISSIONS.drp.activityLogRead;`,
            "/c.ts": `export const fine = "sso:drp:access";`,
        });

        expect(sourceViolations(project, prefixes)).toEqual(['a.ts:1 string "drp:integration:read"', "b.ts:1 PERMISSIONS.drp.activityLogRead"]);
    });
});

describe("AC28: no requirePerm or requireAnyPerm names a satellite key (BR19)", () => {
    const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true });
    project.addSourceFilesAtPaths(["src/**/*.ts", "!src/test/**"]);
    const prefixes = satellitePrefixes();

    test("the scan finds the gate calls of the API, so it cannot pass by scanning nothing", () => {
        expect(gateCalls(project).length).toBeGreaterThan(100);
    });

    test("no gate call names a satellite key, a satellite helper, or a constant that holds one", () => {
        expect(gateViolations(project, prefixes)).toEqual([]);
    });

    test("no production source names a satellite key", () => {
        expect(sourceViolations(project, prefixes)).toEqual([]);
    });
});
