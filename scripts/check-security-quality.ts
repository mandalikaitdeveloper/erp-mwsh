#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { isAbsolute, join, normalize, relative } from "node:path";

export type SecurityScope = "backend" | "frontend";

export type SecurityFinding = {
    rule: string;
    file: string;
    line: number;
    message: string;
};

export type EvidenceResult = {
    errors: string[];
    scopes: Set<SecurityScope>;
};

const BACKEND_ROOT = "apps/api/src/";
const FRONTEND_ROOT = "apps/web/src/";
const EVIDENCE_ROOT = "docs/superpowers/reviews/";

const isProductionSource = (file: string): boolean =>
    (file.startsWith(BACKEND_ROOT) || file.startsWith(FRONTEND_ROOT)) &&
    !file.includes("/test/") &&
    !/\.(test|spec)\.[cm]?[jt]sx?$/.test(file);

const isSafeRelativePath = (file: string): boolean =>
    !isAbsolute(file) && !file.split("/").includes("..") && !file.includes("\\");

const lineNumber = (source: string, index: number): number =>
    source.slice(0, index).split("\n").length;

const finding = (
    rule: string,
    file: string,
    source: string,
    index: number,
    message: string,
): SecurityFinding => ({ rule, file, line: lineNumber(source, index), message });

export function classifyChangedFiles(files: readonly string[]): Set<SecurityScope> {
    const scopes = new Set<SecurityScope>();
    for (const file of files) {
        if (!isProductionSource(file)) continue;
        if (file.startsWith(BACKEND_ROOT)) scopes.add("backend");
        if (file.startsWith(FRONTEND_ROOT)) scopes.add("frontend");
    }
    return scopes;
}

function scanBackend(file: string, source: string): SecurityFinding[] {
    const findings: SecurityFinding[] = [];
    const add = (rule: string, pattern: RegExp, message: string): void => {
        const match = pattern.exec(source);
        if (match?.index !== undefined) findings.push(finding(rule, file, source, match.index, message));
    };

    if (file.endsWith(".route.ts") && file.startsWith("apps/api/src/modules/application/") &&
        !file.startsWith("apps/api/src/modules/auth/")) {
        const routeCalls = /\.(?:get|post|put|patch|delete)\s*\(/g;
        let routeMatch: RegExpExecArray | null;
        let checkedRoutes = 0;
        while ((routeMatch = routeCalls.exec(source)) !== null) {
            checkedRoutes += 1;
            const end = source.indexOf(");", routeMatch.index);
            const registration = source.slice(routeMatch.index, end >= 0 ? end + 2 : routeMatch.index + 600);
            if (!registration.includes("requirePerm(")) {
                findings.push(finding(
                    "BSEC001",
                    file,
                    source,
                    routeMatch.index,
                    "Protected application routes must declare explicit requirePerm middleware on each route.",
                ));
            }
        }
        if (checkedRoutes === 0 && !source.includes("requirePerm(")) {
            findings.push(finding(
                "BSEC001",
                file,
                source,
                0,
                "Protected application routes must declare explicit requirePerm middleware on each route.",
            ));
        }
    }

    if (file.endsWith(".controller.ts")) {
        add(
            "BSEC002",
            /c\.req\.json\s*\(/,
            "Controller must read validated payloads through the validation boundary, not c.req.json().",
        );
    }

    add(
        "BSEC003",
        /\.(?:\$queryRawUnsafe|\$executeRawUnsafe)\s*\(|\.(?:\$queryRaw|\$executeRaw)\s*\(\s*`/,
        "Raw SQL must use Prisma.sql/Prisma.join parameterization; never interpolate user input into a raw template.",
    );

    if (file.endsWith(".schema.ts") || file.endsWith(".dto.ts")) {
        add(
            "BSEC004",
            /\b(?:password_hash|refresh_token|access_token)\s*:/,
            "Response/schema contracts must not expose credential or token fields.",
        );
    }

    if (file.endsWith(".worker.ts") && /\bjob\.data\b/.test(source) &&
        !/\.(?:parse|safeParse)\s*\(\s*job\.data\s*\)/.test(source)) {
        findings.push(finding(
            "BSEC005",
            file,
            source,
            source.indexOf("job.data"),
            "Queue workers must validate job.data with the worker payload schema before use.",
        ));
    }

    return findings;
}

function scanFrontend(file: string, source: string): SecurityFinding[] {
    const findings: SecurityFinding[] = [];
    const add = (rule: string, pattern: RegExp, message: string): void => {
        const match = pattern.exec(source);
        if (match?.index !== undefined) findings.push(finding(rule, file, source, match.index, message));
    };

    add(
        "FSEC001",
        /(?:localStorage|sessionStorage)\.setItem\s*\(\s*["'`][^"'`]*(?:token|secret|credential|auth)/i,
        "Access and refresh tokens must remain in memory plus the httpOnly cookie flow, never Web Storage.",
    );
    add(
        "FSEC002",
        /dangerouslySetInnerHTML\s*[:=]/,
        "Do not render untrusted HTML without an explicit sanitizer allowlist.",
    );
    add(
        "FSEC003",
        /VITE_[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PRIVATE)/,
        "VITE_* values are public client configuration; move credentials to the server environment.",
    );

    const redirectMatch = /(?:navigate|window\.location\.assign)\s*\([^\n]+\)/.exec(source);
    const hasRelativeAllowlist = source.includes("startsWith(\"/\")") || source.includes("startsWith('/')");
    const rejectsProtocolRelative = /!\s*[^\n;]*startsWith\(["']\/\/["']\)/.test(source);
    const rejectsLogin = /!\s*[^\n;]*startsWith\(["']\/login["']\)/.test(source);
    if (redirectMatch?.index !== undefined &&
        /(?:searchParams\.get|URLSearchParams)/.test(source) &&
        (!hasRelativeAllowlist || !rejectsProtocolRelative || !rejectsLogin)) {
        findings.push(finding(
            "FSEC004",
            file,
            source,
            redirectMatch.index,
            "User-controlled redirects must allow only same-origin-relative paths and reject protocol-relative // values.",
        ));
    }

    return findings;
}

export function scanChangedFiles(root: string, files: readonly string[]): SecurityFinding[] {
    const findings: SecurityFinding[] = [];
    for (const file of files) {
        if (!isProductionSource(file) || !isSafeRelativePath(file)) continue;
        const absolute = join(root, normalize(file));
        const source = requireSource(root, absolute, file);
        findings.push(...(file.startsWith(BACKEND_ROOT) ? scanBackend(file, source) : scanFrontend(file, source)));
    }
    return findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
}

function requireSource(root: string, absolute: string, file: string): string {
    const relativePath = relative(root, absolute);
    if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
        throw new Error(`Refusing to read path outside repository: ${file}`);
    }
    try {
        return readFileSync(absolute, "utf8");
    } catch {
        throw new Error(`Changed source file is missing: ${file}`);
    }
}

export async function validateEvidence(
    root: string,
    evidenceFiles: readonly string[],
    requiredScopes: ReadonlySet<SecurityScope>,
): Promise<EvidenceResult> {
    const errors: string[] = [];
    const scopes = new Set<SecurityScope>();
    if (requiredScopes.size === 0) return { errors, scopes };
    const candidates = evidenceFiles.filter(
        (file) => file.startsWith(EVIDENCE_ROOT) && file.endsWith("-security-evidence.md") && isSafeRelativePath(file),
    );
    if (candidates.length === 0 && requiredScopes.size > 0) {
        return { errors: ["Security evidence file is required for changed backend/frontend scope"], scopes };
    }

    let content = "";
    for (const file of candidates) {
        const absolute = join(root, file);
        content += `\n${await readFile(absolute, "utf8")}`;
    }
    if (content.includes("backend-security-review")) scopes.add("backend");
    if (content.includes("frontend-security-review")) scopes.add("frontend");

    if (requiredScopes.has("backend") && !scopes.has("backend")) errors.push("Evidence is missing backend-security-review");
    if (requiredScopes.has("frontend") && !scopes.has("frontend")) errors.push("Evidence is missing frontend-security-review");
    if (!/^Scope\s*:/m.test(content)) errors.push("Evidence is missing Scope:");
    if (!/^Findings\s*:/m.test(content)) errors.push("Evidence is missing Findings:");
    if (!/^Remediation\s*:/m.test(content)) errors.push("Evidence is missing Remediation:");
    if (!/^Re-review\s*:/m.test(content)) errors.push("Evidence is missing Re-review:");
    if (!/^Status:\s*PASS$/m.test(content)) errors.push("Evidence must contain exact Status: PASS");
    return { errors, scopes };
}

function changedFiles(root: string, base: string, head: string): string[] {
    try {
        const output = execFileSync("git", ["diff", "--name-only", "--diff-filter=ACMR", base, head], {
            cwd: root,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
        });
        return output.split(/\r?\n/).map((file) => file.trim()).filter(Boolean);
    } catch {
        throw new Error(`Unable to resolve Git diff for base '${base}' and head '${head}'`);
    }
}

function argument(args: readonly string[], name: string): string | undefined {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
}

export async function runSecurityQuality(root: string, args: readonly string[] = process.argv.slice(2)): Promise<number> {
    const configuredBase = argument(args, "--base") ?? process.env.GITHUB_BASE_SHA ?? "main";
    const base = /^0+$/.test(configuredBase) ? "HEAD^" : configuredBase;
    const head = argument(args, "--head") ?? process.env.GITHUB_SHA ?? "HEAD";
    let files: string[];
    try {
        files = changedFiles(root, base, head);
    } catch (error) {
        console.error(error instanceof Error ? error.message : "Unable to resolve Git diff");
        return 1;
    }
    const scopes = classifyChangedFiles(files);
    const findings = scanChangedFiles(root, files);
    const evidence = await validateEvidence(root, files, scopes);

    for (const item of findings) console.error(`${item.rule} ${item.file}:${item.line} ${item.message}`);
    for (const error of evidence.errors) console.error(`EVIDENCE ${error}`);
    if (findings.length === 0 && evidence.errors.length === 0) {
        console.log(`security-quality: PASS (${files.length} changed files, ${scopes.size} security scope(s))`);
        return 0;
    }
    console.error(`security-quality: FAIL (${findings.length} finding(s), ${evidence.errors.length} evidence error(s))`);
    return 1;
}

if (import.meta.main) process.exitCode = await runSecurityQuality(process.cwd());
