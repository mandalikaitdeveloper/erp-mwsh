import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    checkLessons,
    createLesson,
    findRows,
    nextId,
    renderEntry,
} from "./lessons";

let dir: string;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "lessons-"));
    writeFileSync(join(dir, "README.md"), "# Lessons\n\n## Index\n\n| ID | Date | Area | Rule | Keywords | Status |\n|---|---|---|---|---|---|\n");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const input = {
    slug: "quote-heredocs",
    title: "Quote the heredoc delimiter",
    area: "shell",
    source: "execution",
    keywords: ["heredoc", "backtick"],
    date: "2026-10-20",
    rule: "Quote the heredoc delimiter when the text holds backticks.",
};

test("nextId starts at L001 and follows the highest id", () => {
    expect(nextId([])).toBe("L001");
    expect(nextId(["L001", "L007", "L003"])).toBe("L008");
});

test("createLesson writes the file and one index row", () => {
    const id = createLesson(dir, input);

    expect(id).toBe("L001");
    const entry = readFileSync(join(dir, "L001-quote-heredocs.md"), "utf8");
    expect(entry).toContain("# L001 — Quote the heredoc delimiter");
    expect(entry).toContain("Area: shell");
    expect(entry).toContain("## Symptom");
    const index = readFileSync(join(dir, "README.md"), "utf8");
    expect(index).toContain("| L001 | 2026-10-20 | shell | Quote the heredoc delimiter when the text holds backticks. | heredoc, backtick | active |");
});

test("createLesson refuses an unknown area and a slug that is not kebab-case", () => {
    expect(() => createLesson(dir, { ...input, area: "misc" })).toThrow(/area/);
    expect(() => createLesson(dir, { ...input, slug: "Bad Slug" })).toThrow(/slug/);
});

test("a fresh entry fails the check until the TODO text is replaced", () => {
    createLesson(dir, input);

    const problems = checkLessons(dir).errors;

    expect(problems.some((p) => p.includes("TODO"))).toBe(true);
});

test("a completed entry passes the check", () => {
    createLesson(dir, input);
    const file = join(dir, "L001-quote-heredocs.md");
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("TODO", "Done"));

    expect(checkLessons(dir).errors).toEqual([]);
});

test("the check finds an entry without an index row and a row without an entry", () => {
    createLesson(dir, input);
    const file = join(dir, "L001-quote-heredocs.md");
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("TODO", "Done"));
    writeFileSync(join(dir, "L002-orphan.md"), readFileSync(file, "utf8").replace("L001", "L002"));
    const readme = join(dir, "README.md");
    writeFileSync(readme, readFileSync(readme, "utf8") + "| L009 | 2026-10-20 | shell | Ghost. | x | active |\n");

    const errors = checkLessons(dir).errors.join("\n");

    expect(errors).toContain("L002");
    expect(errors).toContain("L009");
});

test("the check warns about a long sentence and a private path but does not fail", () => {
    createLesson(dir, input);
    const file = join(dir, "L001-quote-heredocs.md");
    const long = "word ".repeat(30).trim() + ".";
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("TODO", `See /Users/someone/x. ${long}`));

    const result = checkLessons(dir);

    expect(result.errors).toEqual([]);
    expect(result.warnings.join("\n")).toContain("long sentence");
    expect(result.warnings.join("\n")).toContain("private path");
});

test("findRows matches any keyword in the row, ignoring case", () => {
    createLesson(dir, input);
    createLesson(dir, { ...input, slug: "second", title: "Second", keywords: ["prisma"], rule: "Run the prisma check." });

    expect(findRows(dir, ["HEREDOC"]).map((r) => r.id)).toEqual(["L001"]);
    expect(findRows(dir, ["prisma", "backtick"]).map((r) => r.id)).toEqual(["L001", "L002"]);
    expect(findRows(dir, ["nothing"])).toEqual([]);
});

test("findRows skips a retired lesson", () => {
    createLesson(dir, input);
    const index = join(dir, "README.md");
    writeFileSync(index, readFileSync(index, "utf8").replace("| active |", "| retired |"));

    expect(findRows(dir, ["heredoc"])).toEqual([]);
});

test("renderEntry keeps the five sections in order", () => {
    const text = renderEntry("L001", input);
    const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);

    expect(heads).toEqual(["Symptom", "Cause", "Rule", "Guard", "Evidence"]);
});
