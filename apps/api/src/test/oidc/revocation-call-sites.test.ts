import { describe, expect, test } from "bun:test";
import { Node, Project, SyntaxKind, type SourceFile } from "ts-morph";

// N5: every write of refresh_tokens.revoked_at in apps/api/src ends the SSO sessions that it cuts off (BR13).
// The scan reads the production source. A new call site without an enqueue of the end-session job fails here.
const ENQUEUE = "enqueueEndSsoSessions";

const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true });
project.addSourceFilesAtPaths(["src/**/*.ts", "!src/test/**"]);

type CallSite = { file: string; unit: string; line: number };

const unitOf = (node: Node) =>
    node.getFirstAncestor((ancestor) => Node.isFunctionDeclaration(ancestor) && ancestor.getName() !== undefined);

const callsOf = (node: Node, name: string): boolean =>
    node.getDescendantsOfKind(SyntaxKind.CallExpression).some((call) => call.getExpression().getText() === name);

const revocationCallSites = (): Array<CallSite & { source: SourceFile; unitNode: Node | undefined }> =>
    project.getSourceFiles().flatMap((source) =>
        source.getDescendantsOfKind(SyntaxKind.CallExpression)
            .filter((call) => /\brefreshToken\.updateMany$/.test(call.getExpression().getText()) && call.getArguments().some((arg) => arg.getText().includes("revoked_at: new Date()")))
            .map((call) => {
                const unitNode = unitOf(call);
                return {
                    file: source.getFilePath().replace(/^.*\/apps\/api\//, ""),
                    unit: unitNode && Node.isFunctionDeclaration(unitNode) ? unitNode.getName() ?? "?" : "(top level)",
                    line: call.getStartLineNumber(),
                    source,
                    unitNode,
                };
            }),
    );

// A site is covered when its function enqueues, or when it is a private helper whose every caller in the file enqueues.
const isCovered = (site: ReturnType<typeof revocationCallSites>[number]): boolean => {
    if (!site.unitNode) return false;
    if (callsOf(site.unitNode, ENQUEUE)) return true;
    if (Node.isFunctionDeclaration(site.unitNode) && !site.unitNode.isExported()) {
        const callers = site.source.getFunctions().filter((fn) => fn !== site.unitNode && callsOf(fn, site.unit));
        return callers.length > 0 && callers.every((fn) => callsOf(fn, ENQUEUE));
    }
    return false;
};

describe("refresh token revocation call sites (N5)", () => {
    const sites = revocationCallSites();

    test("the scan finds the known call sites, so it cannot pass by scanning nothing", () => {
        const files = new Set(sites.map((site) => site.file));
        expect(files).toEqual(new Set([
            "src/modules/auth/auth.service.ts",
            "src/modules/application/user/user.service.ts",
            "src/modules/application/rbac/account/account.service.ts",
            "src/modules/application/me/me.service.ts",
        ]));
        expect(sites.length).toBeGreaterThanOrEqual(7);
    });

    test("every site enqueues the end-session job, directly or through every caller of its helper", () => {
        const uncovered = sites.filter((site) => !isCovered(site)).map((site) => `${site.file}:${site.line} (${site.unit})`);
        expect(uncovered).toEqual([]);
    });
});
