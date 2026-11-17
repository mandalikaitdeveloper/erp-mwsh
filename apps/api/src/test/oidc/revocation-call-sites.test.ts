import { describe, expect, test } from "bun:test";
import { Node, Project, SyntaxKind, type SourceFile } from "ts-morph";

// N5 and code review be r1 b7-F2: every write of refresh_tokens.revoked_at in apps/api/src ends the SSO sessions that
// it cuts off (BR13). The scan reads source text through ts-morph. A write is any `<client>.refreshToken.update` or
// `.updateMany` whose `data` names revoked_at (or is not an object literal, or has a spread), through any client name (prisma, tx, db, ...),
// and any raw UPDATE of refresh_tokens that sets revoked_at. A new site without an enqueue of the end-session job fails.
const ENQUEUE = "enqueueEndSsoSessions";

type Site = { file: string; unit: string; line: number; source: SourceFile; unitNode: Node | undefined };

const isRevocationWrite = (call: Node): boolean => {
    if (Node.isCallExpression(call)) {
        if (!/(^|\.)refreshToken\.(update|updateMany|upsert)$/.test(call.getExpression().getText())) return false;
        const options = call.getArguments()[0];
        if (!options || !Node.isObjectLiteralExpression(options)) return true;
        const data = options.getProperty("data");
        if (!data) return false;
        const initializer = Node.isPropertyAssignment(data) ? data.getInitializer() : undefined;
        if (!initializer || !Node.isObjectLiteralExpression(initializer)) return true;
        // A spread can carry revoked_at from elsewhere: treat it as a possible write (W-F3).
        if (initializer.getProperties().some((property) => Node.isSpreadAssignment(property))) return true;
        return initializer.getText().includes("revoked_at");
    }
    if (Node.isTaggedTemplateExpression(call)) {
        return /update\s+"?refresh_tokens"?[\s\S]*revoked_at/i.test(call.getTemplate().getText());
    }
    return false;
};

const unitOf = (node: Node): Node | undefined =>
    node.getFirstAncestor((ancestor) =>
        (Node.isFunctionDeclaration(ancestor) && ancestor.getName() !== undefined) ||
        Node.isMethodDeclaration(ancestor) ||
        ((Node.isArrowFunction(ancestor) || Node.isFunctionExpression(ancestor)) && Node.isVariableDeclaration(ancestor.getParent())),
    );

const unitName = (unit: Node | undefined): string => {
    if (!unit) return "(top level)";
    if (Node.isFunctionDeclaration(unit) || Node.isMethodDeclaration(unit)) return unit.getName() ?? "?";
    const declaration = unit.getParent();
    return Node.isVariableDeclaration(declaration) ? declaration.getName() : "?";
};

const callsOf = (node: Node, name: string): boolean =>
    node.getDescendantsOfKind(SyntaxKind.CallExpression).some((call) => call.getExpression().getText() === name);

const isExported = (unit: Node): boolean => {
    if (Node.isFunctionDeclaration(unit)) return unit.isExported();
    const statement = unit.getFirstAncestorByKind(SyntaxKind.VariableStatement);
    return statement?.isExported() ?? false;
};

const revocationSites = (project: Project): Site[] =>
    project.getSourceFiles().flatMap((source) =>
        [...source.getDescendantsOfKind(SyntaxKind.CallExpression), ...source.getDescendantsOfKind(SyntaxKind.TaggedTemplateExpression)]
            .filter(isRevocationWrite)
            .map((node) => {
                const unit = unitOf(node);
                return { file: source.getFilePath().replace(/^.*\/apps\/api\//, "").replace(/^\//, ""), unit: unitName(unit), line: node.getStartLineNumber(), source, unitNode: unit };
            }),
    );

// Covered: the function enqueues, or it is a private helper whose every caller in the file enqueues.
const isCovered = (site: Site): boolean => {
    const unit = site.unitNode;
    if (!unit) return false;
    if (callsOf(unit, ENQUEUE)) return true;
    if (isExported(unit)) return false;
    const callers = site.source.getDescendants()
        .filter((node) => (Node.isFunctionDeclaration(node) || Node.isMethodDeclaration(node) || Node.isArrowFunction(node)) && node !== unit)
        .filter((node) => callsOf(node, site.unit));
    const outer = callers.filter((node) => !callers.some((other) => other !== node && other.getPos() <= node.getPos() && other.getEnd() >= node.getEnd()));
    return outer.length > 0 && outer.every((node) => callsOf(node, ENQUEUE));
};

const uncovered = (project: Project): string[] =>
    revocationSites(project).filter((site) => !isCovered(site)).map((site) => `${site.file}:${site.line} (${site.unit})`);

const fixture = (files: Record<string, string>): Project => {
    const project = new Project({ useInMemoryFileSystem: true });
    for (const [name, text] of Object.entries(files)) project.createSourceFile(name, text);
    return project;
};

describe("the scanner itself (b7-F2)", () => {
    test("fails on a write through tx, update, a variable time, and a variable data object, each without an enqueue", () => {
        const project = fixture({
            "/a.ts": `export async function viaUpdate(tx: any, when: Date) { await tx.refreshToken.update({ where: { id: "1" }, data: { revoked_at: when } }); }`,
            "/b.ts": `export async function viaClient(db: any, payload: object) { await db.refreshToken.updateMany({ where: {}, data: payload }); }`,
            "/c.ts": `export const viaArrow = async (prisma: any) => { await prisma.refreshToken.updateMany({ where: {}, data: { revoked_at: new Date() } }); };`,
            "/d.ts": "export async function viaRaw(prisma: any, id: string) { await prisma.$executeRaw`UPDATE refresh_tokens SET revoked_at = now() WHERE account_id = ${id}`; }",
        });

        expect(uncovered(project)).toEqual(["a.ts:1 (viaUpdate)", "b.ts:1 (viaClient)", "c.ts:1 (viaArrow)", "d.ts:1 (viaRaw)"]);
    });

    test("W-F3: a data object with a spread is a possible revocation write and fails without an enqueue", () => {
        const project = fixture({
            "/a.ts": `export async function viaSpread(tx: any, extra: object) { await tx.refreshToken.updateMany({ where: {}, data: { ...extra } }); }`,
            "/b.ts": `export async function viaSpreadAndField(tx: any, extra: object) { await tx.refreshToken.update({ where: { id: "1" }, data: { user_agent: "ua", ...extra } }); }`,
            "/c.ts": `export async function spreadWithEnqueue(tx: any, extra: object) { await tx.refreshToken.updateMany({ where: {}, data: { ...extra } }); await ${ENQUEUE}({ kind: "family", fid: "f" }); }`,
        });

        expect(uncovered(project)).toEqual(["a.ts:1 (viaSpread)", "b.ts:1 (viaSpreadAndField)"]);
    });

    test("passes when the same function enqueues, or when every caller of a private helper enqueues", () => {
        const project = fixture({
            "/a.ts": `export async function direct(tx: any) { await tx.refreshToken.updateMany({ where: {}, data: { revoked_at: new Date() } }); await ${ENQUEUE}({ kind: "family", fid: "f" }); }`,
            "/b.ts": `async function revoke(tx: any) { await tx.refreshToken.updateMany({ where: {}, data: { revoked_at: new Date() } }); }
export async function one(db: any) { await db.$transaction(async (tx: any) => { await revoke(tx); }); await ${ENQUEUE}({ kind: "account", subject: "a", revokedAt: new Date() }); }
export async function two(db: any) { await db.$transaction(async (tx: any) => { await revoke(tx); }); await ${ENQUEUE}({ kind: "account", subject: "b", revokedAt: new Date() }); }`,
        });

        expect(uncovered(project)).toEqual([]);
    });

    test("fails when one caller of a private helper does not enqueue", () => {
        const project = fixture({
            "/b.ts": `async function revoke(tx: any) { await tx.refreshToken.updateMany({ where: {}, data: { revoked_at: new Date() } }); }
export async function one(db: any) { await db.$transaction(async (tx: any) => { await revoke(tx); }); await ${ENQUEUE}({ kind: "account", subject: "a", revokedAt: new Date() }); }
export async function two(db: any) { await db.$transaction(async (tx: any) => { await revoke(tx); }); }`,
        });

        expect(uncovered(project)).toEqual(["b.ts:1 (revoke)"]);
    });

    test("does not flag reads or writes that leave revoked_at alone", () => {
        const project = fixture({
            "/a.ts": `export async function other(tx: any, id: string) {
  await tx.refreshToken.update({ where: { id }, data: { replaced_by_id: "x" } });
  await tx.refreshToken.updateMany({ where: { revoked_at: null }, data: { user_agent: "ua" } });
  await tx.refreshToken.create({ data: { jti: "j" } });
  await tx.refreshToken.findMany({ where: { revoked_at: null } });
}`,
        });

        expect(revocationSites(project)).toEqual([]);
    });
});

describe("refresh token revocation call sites in apps/api/src (N5)", () => {
    const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true });
    project.addSourceFilesAtPaths(["src/**/*.ts", "!src/test/**"]);
    const sites = revocationSites(project);

    test("the scan finds the known call sites, so it cannot pass by scanning nothing", () => {
        expect(new Set(sites.map((site) => site.file))).toEqual(new Set([
            "src/modules/auth/auth.service.ts",
            "src/modules/application/user/user.service.ts",
            "src/modules/application/rbac/account/account.service.ts",
            "src/modules/application/me/me.service.ts",
            "src/modules/oidc/logout/logout.service.ts",
        ]));
        expect(sites.length).toBeGreaterThanOrEqual(8);
    });

    test("every site enqueues the end-session job, directly or through every caller of its helper", () => {
        expect(uncovered(project)).toEqual([]);
    });
});
