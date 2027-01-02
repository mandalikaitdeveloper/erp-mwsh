import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { dirname, join } from "node:path";
import ts from "typescript";

// The parallel suite gives each worker its own database clone (ADR 0011), but `pg_locks` lists the whole cluster. A read
// that is not scoped sees the locks of another worker and fails at random (L153, L524).
const TEST_ROOT = dirname(import.meta.dir);
// A SQL text, not a test title: it has `SELECT`, or it reads `FROM`/`JOIN pg_locks`.
const SQL = /\bSELECT\b|\b(?:FROM|JOIN)\s*\(?\s*pg_locks\b/i;
// The classifier judges one whole SQL text, without its SQL comments. It is scoped by a `datname = current_database()`
// comparison (either side, also in a `database = (SELECT oid FROM pg_database ...)` subquery), or by a pid restriction:
// `pid =` (also `"pid"` and `x.pid`) with `pg_backend_pid()`, `${...}` or `$n`, or `= ANY(pg_blocking_pids(`. A bare
// `current_database()` does not count. A correlated `l.pid = w.pid` alone does not count; where `w` is scoped, that
// restriction of `w` is in the same text.
const COMMENT = /--[^\n]*|\/\*[\s\S]*?\*\//g;
const SCOPED =
    /\bdatname"?\s*=\s*current_database\(\)|current_database\(\)\s*=\s*(?:"?\w+"?\.)?"?datname\b|\bpid"?\s*=\s*(?:pg_backend_pid\(\)|\$\{|\$\d)|=\s*ANY\s*\(\s*pg_blocking_pids\s*\(/i;

/** The line of each SQL literal that reads `pg_locks` without a scope. */
function unscopedLines(source: string): number[] {
    const file = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
    const lines: number[] = [];
    const visit = (node: ts.Node): void => {
        if (!ts.isStringLiteralLike(node) && !ts.isTemplateExpression(node)) {
            ts.forEachChild(node, visit);
            return;
        }
        const text = node.getText(file).replace(COMMENT, " ");
        if (text.includes("pg_locks") && SQL.test(text) && !SCOPED.test(text)) {
            lines.push(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
        }
    };
    visit(file);
    return lines;
}

describe("pg_locks reads are scoped", () => {
    test("every SQL text with pg_locks is limited to this database or to a known backend", async () => {
        const offenders: string[] = [];
        for await (const path of new Glob("**/*.ts").scan({ cwd: TEST_ROOT })) {
            if (path.startsWith("conventions/")) continue;
            const source = await Bun.file(join(TEST_ROOT, path)).text();
            offenders.push(...unscopedLines(source).map((line) => `${path}:${line}`));
        }
        expect(offenders.sort()).toEqual([]);
    });

    test("the classifier flags an unscoped read and accepts the scoped forms", () => {
        const unscoped = [
            "const q = `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`;",
            'const q = "SELECT 1 FROM pg_locks WHERE pid <> pg_backend_pid()";',
            "const q = `SELECT (SELECT 1 FROM pg_locks l WHERE l.pid = w.pid) FROM pg_locks w`;",
            'const q = "SELECT 1 FROM pg_locks -- current_database()";',
            "const q = `SELECT 1 FROM pg_locks /* pid = pg_backend_pid() */ WHERE NOT granted`;",
            "const q = `SELECT current_database(), l.pid FROM pg_locks l`;",
        ];
        const scoped = [
            "const q = `SELECT l.pid, l.mode, l.granted FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid\n        WHERE a.datname = current_database() AND l.locktype = 'advisory'`;",
            "const q = `LEFT JOIN (pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid AND a.datname = current_database())`;",
            "const q = `SELECT EXISTS (\n        SELECT 1 FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid\n        WHERE a.datname = current_database() AND locktype <> 'advisory' AND granted = false\n    ) AS waiting`;",
            "const q = `SELECT COUNT(*)::int AS held FROM pg_locks WHERE pid = pg_backend_pid() AND granted`;",
            'const q = `SELECT "mode" FROM pg_locks WHERE "pid" = ${wait.pid}`;',
            'const q = "SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted";',
            "const q = `SELECT 1 FROM pg_stat_activity b WHERE $1 = ANY(pg_blocking_pids(b.pid)) AND EXISTS (SELECT 1 FROM pg_locks l WHERE l.pid = b.pid)`;",
            "const q = `SELECT 1 FROM pg_locks l\n        WHERE l.database = (SELECT oid FROM pg_database WHERE datname = current_database())`;",
        ];

        expect(unscoped.map(unscopedLines)).toEqual(unscoped.map(() => [1]));
        expect(scoped.map(unscopedLines)).toEqual(scoped.map(() => []));
    });
});
