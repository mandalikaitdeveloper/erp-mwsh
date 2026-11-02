import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";

const SRC_ROOT = join(process.cwd(), "src");
const PRINT_FILES = new Set([
    "components/ui/print-report.tsx",
    "lib/utils/print-report.ts",
]);
const NAMED_COLOR = /\b(?:bg|text|border|ring|from|via|to|divide|placeholder)-(?:slate|zinc|gray|blue|sky|indigo|violet|purple|emerald|green|teal|yellow|amber|orange|red|rose)-\d{2,3}(?:\/[\d.]+)?\b/g;
const SEMANTIC_SOLID = /bg-(success|warning|info|destructive)\b[^"'`\n]*text-(primary|success|warning|info|destructive)-foreground/g;
// A `-foreground` token is white, made for the solid background. On a light tint (5–30 %, `bg-warning/10`) it is
// unreadable; the tint takes the base token (`text-warning`, docs/DESIGN.md → Peringatan).
const FOREGROUND_ON_TINT = /bg-(?:success|warning|info|destructive)\/(?:[5-9]|[12]\d|30)\b[^"'`\n]*text-(?:success|warning|info|destructive)-foreground\b/g;

function sourceFiles(directory: string): string[] {
    return readdirSync(directory).flatMap((entry) => {
        const path = join(directory, entry);
        if (statSync(path).isDirectory()) return sourceFiles(path);
        return /\.(?:css|ts|tsx)$/.test(entry) ? [path] : [];
    });
}

describe("frontend palette contract", () => {
    test("defines the approved blue palette and uses Poppins for every font role", () => {
        const styles = readFileSync(join(SRC_ROOT, "styles.css"), "utf8");
        const root = readFileSync(join(SRC_ROOT, "app/__root.tsx"), "utf8");

        expect(styles.toLowerCase()).toMatch(/--foreground:\s*#19293b/);
        expect(styles.toLowerCase()).toMatch(/--sidebar:\s*#19293b/);
        expect(styles.toLowerCase()).toMatch(/--accent-foreground:\s*#253e51/);
        expect(styles.toLowerCase()).toMatch(/--primary:\s*#416e8b/);
        expect(styles.toLowerCase()).toMatch(/--sidebar-accent:\s*#6f9fbc/);
        expect(styles.toLowerCase()).toMatch(/--border:\s*#cbdae6/);
        expect(styles).toMatch(/--font-mono:\s*"Poppins"/);
        expect(root).not.toContain("geist-mono");
    });

    test("screen UI uses semantic color tokens without legacy Gold or named Tailwind palettes", () => {
        const violations = sourceFiles(SRC_ROOT)
            .filter((path) => !path.includes("/test/") && !PRINT_FILES.has(relative(SRC_ROOT, path)))
            .flatMap((path) => {
                const source = readFileSync(path, "utf8");
                const matches = [...source.matchAll(NAMED_COLOR)].map((match) => match[0]);
                matches.push(
                    ...[...source.matchAll(SEMANTIC_SOLID)]
                        .filter((match) => match[1] !== match[2])
                        .map((match) => match[0]),
                );
                matches.push(...[...source.matchAll(FOREGROUND_ON_TINT)].map((match) => match[0]));
                if (/\bgold(?:-soft|-rule)?\b|Flamboyan Gold/i.test(source)) matches.push("legacy-gold");
                return matches.length ? [`${relative(SRC_ROOT, path)}: ${[...new Set(matches)].join(", ")}`] : [];
            });

        expect(violations).toEqual([]);
    });
});
