#!/usr/bin/env bun
import { readFile, readdir } from "node:fs/promises";
import { posix, resolve } from "node:path";

// Regression assertions for the block owned by docs/ai-development-flow.md.
// This is not an alternative editable routing source or a prose interpreter.
const required = [
    "Prerequisites: database -> shared-contract -> parallel-consumers",
    "Shared skills: backend-schema-dto, frontend-schema-dto",
    "Layer protocol: load -> implement -> verify -> checkpoint",
    "Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP",
    "BE entry: feature-context-load -> backend-dev-flow",
    "FE entry: feature-context-load -> frontend-dev-flow",
];

function localPath(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0 &&
        !value.startsWith("/") && !/[\\:\u0000-\u001f]/.test(value) &&
        !value.split("/").includes("..");
}

async function bytes(path: string): Promise<Buffer | undefined> {
    try {
        return await readFile(path);
    } catch {
        return undefined;
    }
}

/**
 * Checks SKILL.md bytes, declared local Gemini guidelines, the exact six-line
 * routing block, canonical inline-code `references/...` paths, and all three
 * explicit platform mapping mirrors. URLs and illustrative <...>, {...}, or
 * wildcard reference paths are excluded. Other Markdown link syntaxes and
 * arbitrary prose are outside this check; it cannot prove skill invocation.
 * Files are read only; their contents are never executed.
 */
export async function checkWorkflow(root: string): Promise<string[]> {
    const errors: string[] = [];
    const canonical = ".agents/skills";
    const mirror = ".claude/skills";

    async function names(base: string): Promise<string[]> {
        try {
            return (await readdir(resolve(root, base), { withFileTypes: true }))
                .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
        } catch {
            errors.push(`Cannot read skill directory: ${base}`);
            return [];
        }
    }

    const a = await names(canonical);
    const b = await names(mirror);
    const canonicalSkills = new Map<string, Buffer>();
    for (const name of new Set([...a, ...b])) {
        const source = await bytes(resolve(root, canonical, name, "SKILL.md"));
        const copy = await bytes(resolve(root, mirror, name, "SKILL.md"));
        if (source === undefined) errors.push(`Missing canonical skill: ${name}`);
        else {
            canonicalSkills.set(name, source);
            if (copy === undefined) errors.push(`Missing mirror: ${name}`);
            else if (!source.equals(copy)) errors.push(`Mirror differs: ${name}`);
        }
    }

    const text = (await bytes(resolve(root, "docs/ai-development-flow.md")))?.toString() ?? "";
    const start = "<!-- workflow-contract:start -->";
    const end = "<!-- workflow-contract:end -->";
    const startIndex = text.indexOf(start);
    const endIndex = text.indexOf(end);
    const markersValid = text.split(start).length === 2 && text.split(end).length === 2 && startIndex < endIndex;
    const lines = markersValid
        ? text.slice(startIndex + start.length, endIndex).trim().split(/\r?\n/)
        : [];
    if (!markersValid || lines.length !== required.length || lines.some((line, index) => line !== required[index])) {
        errors.push("Invalid workflow contract block");
    }
    for (const line of required) {
        if (!lines.includes(line)) errors.push(`Missing routing invariant: ${line}`);
    }
    const routingSkills = new Set(required.slice(1).flatMap((line) => line.match(/[a-z]+(?:-[a-z]+)+/g) ?? []));
    for (const name of routingSkills) {
        if (!canonicalSkills.has(name)) errors.push(`Missing routed skill: ${name}`);
    }

    try {
        const parsed: unknown = JSON.parse(await readFile(resolve(root, ".gemini/settings.json"), "utf8"));
        if (
            typeof parsed !== "object" || parsed === null ||
            !("guidelines" in parsed) || !Array.isArray(parsed.guidelines)
        ) {
            errors.push("Invalid Gemini guidelines");
        } else {
            for (const item of parsed.guidelines) {
                if (!localPath(item)) errors.push("Invalid local guideline path");
                else if (posix.normalize(item) === ".agents/prompt.txt") {
                    errors.push("Task prompt must not be a global guideline");
                } else if (await bytes(resolve(root, item)) === undefined) {
                    errors.push(`Missing guideline: ${item}`);
                }
            }
        }
    } catch {
        errors.push("Cannot parse Gemini settings");
    }

    for (const [name, content] of canonicalSkills) {
        for (const match of content.toString().matchAll(/`(references\/[^`\s]+)`/g)) {
            const reference = match[1];
            if (reference === undefined) continue;
            if (!localPath(reference)) errors.push(`Invalid reference in ${name}: ${reference}`);
            else if (/[<>{}*?]/.test(reference)) continue;
            else if (await bytes(resolve(root, canonical, name, reference)) === undefined) {
                errors.push(`Missing reference: ${name}/${reference}`);
            }
        }
    }
    for (const name of ["codex-tools", "copilot-tools", "gemini-tools"]) {
        const path = `using-superpowers/references/${name}.md`;
        const source = await bytes(resolve(root, canonical, path));
        const copy = await bytes(resolve(root, mirror, path));
        if (source === undefined || copy === undefined) errors.push(`Missing platform mapping: ${path}`);
        else if (!source.equals(copy)) errors.push(`Platform mapping differs: ${path}`);
    }
    return errors.sort();
}

if (import.meta.main) {
    const errors = await checkWorkflow(resolve(import.meta.dir, ".."));
    for (const error of errors) console.error(error);
    console.log(`workflow-check: ${errors.length} error`);
    process.exitCode = errors.length === 0 ? 0 : 1;
}
