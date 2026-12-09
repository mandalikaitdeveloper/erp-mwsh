import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { Project, SyntaxKind } from "ts-morph";
import { expect, test } from "vitest";

// AB10: a route split must not drop the `beforeLoad` permission guard (UX layer; the API stays the authority).
const ROOT = join(process.cwd(), "src/app/(application)/warehouse/stock");

// A route that only redirects. The redirect target holds the permission guard. Every entry needs a reason.
const REDIRECT_ONLY: Readonly<Record<string, string>> = {
    "fg/reject/index.tsx": "old Riwayat Reject URL; redirects to fg/condition, which has the guard",
    "fg/reject/$slug.tsx": "old Dokumen reject URL; redirects to fg/condition/$slug, which has the guard",
    "fg/outlet-return/new.tsx": "new receipt refused (BR83); redirects to fg/outlet-return, which has the guard",
};

const routeFiles = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        return entry.isDirectory() ? routeFiles(path) : entry.name.endsWith(".tsx") ? [path] : [];
    });

// True when the value of the `beforeLoad` property itself calls `requirePermission`. A call elsewhere in the file does not count.
const beforeLoadCallsRequirePermission = (source: string): boolean => {
    const file = new Project({ useInMemoryFileSystem: true }).createSourceFile("route.tsx", source);
    return file
        .getDescendantsOfKind(SyntaxKind.PropertyAssignment)
        .filter((property) => property.getName() === "beforeLoad")
        .some((property) =>
            property
                .getDescendantsOfKind(SyntaxKind.CallExpression)
                .some((call) => call.getExpression().getText() === "requirePermission"),
        );
};

const files = routeFiles(ROOT).map((path) => ({ rel: relative(ROOT, path), source: readFileSync(path, "utf8") }));

test("AB10: every warehouse stock route calls requirePermission in beforeLoad", () => {
    expect(files.length).toBeGreaterThan(0);
    const unguarded = files
        .filter(({ rel }) => !(rel in REDIRECT_ONLY))
        .filter(({ source }) => !beforeLoadCallsRequirePermission(source))
        .map(({ rel }) => rel);
    expect(unguarded).toEqual([]);
});

test("AB10: a redirect-only allowlist entry exists and still only redirects", () => {
    for (const rel of Object.keys(REDIRECT_ONLY)) {
        expect(existsSync(join(ROOT, rel)), `stale allowlist entry ${rel}`).toBe(true);
        const source = files.find((file) => file.rel === rel)?.source ?? "";
        expect(source, `${rel} must redirect`).toMatch(/throw redirect\(/);
        expect(source, `${rel} has a guard now: remove it from the allowlist`).not.toMatch(/requirePermission\(/);
    }
});

test("AB10: the check reads the beforeLoad value only", () => {
    const guarded = 'export const Route = createFileRoute("/x")({ beforeLoad: ({ context }) => { requirePermission(context.store, KEY); } });';
    const block = 'export const Route = createFileRoute("/x")({ beforeLoad: ({ context }) => requirePermission(context.store, KEY), component: P });';
    const noGuard = 'export const Route = createFileRoute("/x")({ beforeLoad: () => undefined, component: () => { requirePermission(store, KEY); return null; } });';
    const laterCall = 'export const Route = createFileRoute("/x")({ beforeLoad: () => undefined }); requirePermission(store, KEY);';
    const missing = 'export const Route = createFileRoute("/x")({ component: P }); requirePermission(store, KEY);';

    expect(beforeLoadCallsRequirePermission(guarded)).toBe(true);
    expect(beforeLoadCallsRequirePermission(block)).toBe(true);
    expect(beforeLoadCallsRequirePermission(noGuard)).toBe(false);
    expect(beforeLoadCallsRequirePermission(laterCall)).toBe(false);
    expect(beforeLoadCallsRequirePermission(missing)).toBe(false);
});
