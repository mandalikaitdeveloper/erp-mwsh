#!/usr/bin/env bun
// Lessons-learned helper. One file per lesson in docs/lessons/, one index row in docs/lessons/README.md.
// Commands (run from the repo root):
//   bun .agents/skills/lessons-learned/scripts/lessons.ts new --slug <kebab> --title <t> --area <a> --source <s> --rule <r> --keywords a,b
//   bun .agents/skills/lessons-learned/scripts/lessons.ts find <keyword> [<keyword> ...]
//   bun .agents/skills/lessons-learned/scripts/lessons.ts check
//   bun .agents/skills/lessons-learned/scripts/lessons.ts audit
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const AREAS = [
    "backend",
    "frontend",
    "database",
    "security",
    "review",
    "process",
    "shell",
    "tooling",
    "docs",
] as const;
export type Area = (typeof AREAS)[number];

export const SOURCES = ["execution", "review", "verify", "security", "browser", "user"] as const;
export type Source = (typeof SOURCES)[number];

export type LessonInput = {
    slug: string;
    title: string;
    area: string;
    source: string;
    keywords: string[];
    rule: string;
    /** YYYY-MM-DD. Defaults to today. */
    date?: string;
};

export type IndexRow = { id: string; date: string; area: string; rule: string; keywords: string; status: string };

const INDEX = "README.md";
const ID_RE = /^L(\d{3})$/;
const ROW_RE = /^\| (L\d{3}) \| ([^|]*) \| ([^|]*) \| ([^|]*) \| ([^|]*) \| ([^|]*) \|$/;
const SECTIONS = ["Symptom", "Cause", "Rule", "Guard", "Evidence"] as const;
/** Descriptive sentences: the writing standard limit. The Rule section uses RULE_MAX_WORDS. */
const MAX_WORDS = 22; // the standard says 25; a stricter count leaves room for tokens a reader may split
/** The rule is an instruction: 20 words (docs/conventions/writing-standard.md). */
const RULE_MAX_WORDS = 20;
/** Above this many active lessons, `check` warns that the fold step is due. */
export const FOLD_THRESHOLD = 15;
/** Index status of a lesson whose rule now lives in a skill or rule file; its entry file is deleted. */
const FOLDED_RE = /^folded → (\S+)$/;
/** Where a folded rule may live, and where `audit` looks for citations of a lesson id. */
const CITATION_ROOTS = [".agents", "AGENTS.md", "docs/conventions", "docs/testing", "docs/ai-development-flow.md"];

export function nextId(ids: string[]): string {
    const max = ids
        .map((id) => ID_RE.exec(id)?.[1])
        .filter((n): n is string => n !== undefined)
        .reduce((best, n) => Math.max(best, Number(n)), 0);
    return `L${String(max + 1).padStart(3, "0")}`;
}

function today(): string {
    return new Date().toISOString().slice(0, 10);
}

export function renderEntry(id: string, input: LessonInput): string {
    const date = input.date ?? today();
    return `# ${id} — ${input.title}

Date: ${date} · Area: ${input.area} · Source: ${input.source} · Status: active
Keywords: ${input.keywords.join(", ")}

## Symptom

TODO: what was seen (the command, the error text, the reviewer finding), in one to three sentences.

## Cause

TODO: the root cause, not the place where it was found.

## Rule

${input.rule}

## Guard

TODO: what now stops a repeat: a test, a lint, a skill line, a script check, or "none yet".

## Evidence

TODO: commit, review file, or test name.
`;
}

function readIndexRows(dir: string): IndexRow[] {
    const path = join(dir, INDEX);
    if (!existsSync(path)) return [];
    return readFileSync(path, "utf8")
        .split("\n")
        .map((line) => ROW_RE.exec(line))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => ({
            id: m[1] ?? "",
            date: (m[2] ?? "").trim(),
            area: (m[3] ?? "").trim(),
            rule: (m[4] ?? "").trim(),
            keywords: (m[5] ?? "").trim(),
            status: (m[6] ?? "").trim(),
        }));
}

function entryFiles(dir: string): string[] {
    return readdirSync(dir).filter((f) => /^L\d{3}-[a-z0-9-]+\.md$/.test(f));
}

export function createLesson(dir: string, input: LessonInput): string {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(input.slug)) throw new Error(`slug must be kebab-case: ${input.slug}`);
    if (!(AREAS as readonly string[]).includes(input.area)) throw new Error(`area must be one of ${AREAS.join(", ")}`);
    if (!(SOURCES as readonly string[]).includes(input.source)) {
        throw new Error(`source must be one of ${SOURCES.join(", ")}`);
    }
    if (input.rule.includes("|")) throw new Error("rule must not contain |");
    const ids = [...readIndexRows(dir).map((r) => r.id), ...entryFiles(dir).map((f) => f.slice(0, 4))];
    const id = nextId(ids);
    const date = input.date ?? today();
    writeFileSync(join(dir, `${id}-${input.slug}.md`), renderEntry(id, input));
    const row = `| ${id} | ${date} | ${input.area} | ${input.rule} | ${input.keywords.join(", ")} | active |\n`;
    const indexPath = join(dir, INDEX);
    const index = existsSync(indexPath) ? readFileSync(indexPath, "utf8") : "";
    writeFileSync(indexPath, index.endsWith("\n") || index === "" ? index + row : `${index}\n${row}`);
    return id;
}

export function findRows(dir: string, keywords: string[]): IndexRow[] {
    const needles = keywords.map((k) => k.toLowerCase());
    return readIndexRows(dir).filter((row) => {
        const hay = `${row.area} ${row.rule} ${row.keywords}`.toLowerCase();
        return needles.some((n) => hay.includes(n));
    });
}

function sentences(text: string): string[] {
    return text
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/`[^`]*`/g, "x")
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
}

/** True when `text` names `id` as a whole token: `(L001)` matches; `L0010`, `L001a`, `xL001` do not. */
export function citesId(text: string, id: string): boolean {
    return new RegExp(`(?<![A-Za-z0-9])${id}(?![A-Za-z0-9])`).test(text);
}

/** `root` is the repo root; folded destinations are relative to it. */
export function checkLessons(dir: string, root = join(dir, "..", "..")): { errors: string[]; warnings: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const rows = readIndexRows(dir);
    const files = entryFiles(dir);
    const fileIds = new Set(files.map((f) => f.slice(0, 4)));
    const rowIds = new Set(rows.map((r) => r.id));

    for (const row of rows) {
        if (!(AREAS as readonly string[]).includes(row.area)) errors.push(`${row.id}: unknown area ${row.area}`);
        const folded = FOLDED_RE.exec(row.status);
        if (folded) {
            if (fileIds.has(row.id)) errors.push(`${row.id}: folded, so delete its entry file`);
            const target = folded[1] ?? "";
            const path = join(root, target);
            if (!existsSync(path)) {
                errors.push(`${row.id}: folded destination ${target} does not exist`);
            } else if (!citesId(readFileSync(path, "utf8"), row.id)) {
                // The id is the trace from the index to the rule; without it an edit can drop the rule unseen.
                errors.push(`${row.id}: folded destination ${target} does not cite ${row.id}`);
            }
            continue;
        }
        if (!fileIds.has(row.id)) errors.push(`${row.id}: index row without an entry file`);
        if (!["active", "retired"].includes(row.status)) {
            errors.push(`${row.id}: status must be active, retired, or "folded → <path>"`);
        }
    }
    const active = rows.filter((r) => r.status === "active").length;
    if (active > FOLD_THRESHOLD) {
        warnings.push(`${active} active lessons (fold threshold ${FOLD_THRESHOLD}): run the fold step (lessons-learned → Fold)`);
    }
    for (const file of files) {
        const id = file.slice(0, 4);
        if (!rowIds.has(id)) errors.push(`${id}: entry file without an index row`);
        const text = readFileSync(join(dir, file), "utf8");
        if (text.includes("TODO")) errors.push(`${id}: TODO text left in ${file}`);
        for (const section of SECTIONS) {
            if (!text.includes(`\n## ${section}\n`)) errors.push(`${id}: section "${section}" missing in ${file}`);
        }
        if (/\/Users\/|\/home\//.test(text)) warnings.push(`${id}: private path in ${file}`);
        const rule = /\n## Rule\n\n([\s\S]*?)\n## Guard\n/.exec(text)?.[1]?.trim() ?? "";
        const indexed = rows.find((r) => r.id === id);
        if (indexed && indexed.rule !== rule) errors.push(`${id}: index rule differs from the entry rule in ${file}`);
        const ruleWords = rule.split(/\s+/).filter(Boolean).length;
        if (ruleWords > RULE_MAX_WORDS) errors.push(`${id}: rule has ${ruleWords} words (max ${RULE_MAX_WORDS}) in ${file}`);
        if (rule.includes("\n\n")) errors.push(`${id}: rule must be one paragraph in ${file}`);
        for (const sentence of sentences(text)) {
            if (sentence.startsWith("#") || sentence.startsWith("|") || sentence.startsWith("Date:")) continue;
            const words = sentence.split(/\s+/).length;
            if (words > MAX_WORDS) errors.push(`${id}: long sentence (${words} words) in ${file}`);
        }
    }
    return { errors, warnings };
}

function listFiles(path: string): string[] {
    if (!existsSync(path)) return [];
    if (statSync(path).isFile()) return [path];
    return readdirSync(path, { recursive: true, encoding: "utf8" })
        .map((f) => join(path, f))
        .filter((f) => f.endsWith(".md") && statSync(f).isFile());
}

/** The `check` result line. It counts index rows, so a fold (entry file deleted) keeps the lesson count. */
export function checkSummary(dir: string, errorCount = 0): string {
    if (errorCount > 0) return `lessons: ${errorCount} error(s)`;
    const rows = readIndexRows(dir);
    const folded = rows.filter((r) => FOLDED_RE.test(r.status)).length;
    const active = rows.filter((r) => r.status === "active").length;
    const retired = rows.filter((r) => r.status === "retired").length;
    return `lessons: ok (${rows.length} lessons: ${active} active, ${folded} folded, ${retired} retired)`;
}

export type AuditRow = { id: string; area: string; rule: string; guard: string; citedIn: string[] };

/** One row per active lesson: its guard text and the skill or rule files that cite its id. */
export function auditLessons(dir: string, root = join(dir, "..", "..")): AuditRow[] {
    const files = entryFiles(dir);
    const sources = CITATION_ROOTS.flatMap((r) => listFiles(join(root, r))).map((f) => ({
        path: f.slice(root.length + 1),
        text: readFileSync(f, "utf8"),
    }));
    return readIndexRows(dir)
        .filter((row) => row.status === "active")
        .map((row) => {
            const file = files.find((f) => f.startsWith(row.id));
            const text = file ? readFileSync(join(dir, file), "utf8") : "";
            const guard = /\n## Guard\n\n([\s\S]*?)\n## Evidence\n/.exec(text)?.[1]?.trim().replace(/\s+/g, " ") ?? "";
            const idRe = new RegExp(`\\b${row.id}\\b`);
            const citedIn = sources.filter((s) => idRe.test(s.text)).map((s) => s.path);
            return { id: row.id, area: row.area, rule: row.rule, guard, citedIn };
        });
}

function arg(args: string[], name: string): string | undefined {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
}

if (import.meta.main) {
    const [command, ...rest] = process.argv.slice(2);
    const dir = join(process.cwd(), "docs", "lessons");
    if (command === "new") {
        const slug = arg(rest, "slug");
        const title = arg(rest, "title");
        const area = arg(rest, "area");
        const source = arg(rest, "source");
        const rule = arg(rest, "rule");
        const keywords = (arg(rest, "keywords") ?? "").split(",").map((k) => k.trim()).filter(Boolean);
        if (!slug || !title || !area || !source || !rule || keywords.length === 0) {
            console.error("usage: lessons.ts new --slug <kebab> --title <t> --area <a> --source <s> --rule <r> --keywords a,b");
            process.exit(2);
        }
        const id = createLesson(dir, { slug, title, area, source, rule, keywords });
        console.log(`${id} created: docs/lessons/${id}-${slug}.md (fill the TODO lines, then run check)`);
    } else if (command === "find") {
        if (rest.length === 0) {
            console.error("usage: lessons.ts find <keyword> [<keyword> ...]");
            process.exit(2);
        }
        const rows = findRows(dir, rest);
        if (rows.length === 0) console.log("lessons: no match");
        for (const row of rows) {
            const folded = FOLDED_RE.exec(row.status);
            const where = folded ? ` → read ${folded[1]}` : "";
            console.log(`${row.id} [${row.area}] ${row.rule} (${row.keywords})${where}`);
        }
    } else if (command === "check") {
        const { errors, warnings } = checkLessons(dir);
        for (const w of warnings) console.log(`warning: ${w}`);
        for (const e of errors) console.error(`error: ${e}`);
        console.log(checkSummary(dir, errors.length));
        process.exit(errors.length === 0 ? 0 : 1);
    } else if (command === "audit") {
        const rows = auditLessons(dir);
        console.log(`lessons: ${rows.length} active (fold threshold ${FOLD_THRESHOLD})`);
        for (const row of rows) {
            console.log(`\n${row.id} [${row.area}] ${row.rule}`);
            console.log(`  guard: ${row.guard || "none"}`);
            console.log(`  cited in: ${row.citedIn.length > 0 ? row.citedIn.join(", ") : "none"}`);
        }
    } else {
        console.error("commands: new | find | check | audit");
        process.exit(2);
    }
}
