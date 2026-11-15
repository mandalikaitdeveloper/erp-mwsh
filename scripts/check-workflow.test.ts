import { describe, expect, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkWorkflow } from "./check-workflow";

const repo = resolve(import.meta.dir, "..");

async function copyRepo(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "check-workflow-"));
    for (const path of [".agents", "docs/team.md", "docs/qa", "docs/ai-development-flow.md", ".gemini",
        "AGENTS.md", "CLAUDE.md", "GEMINI.md", ".claude/CLAUDE.md", "POLICY.md"]) {
        await cp(join(repo, path), join(root, path), { recursive: true, verbatimSymlinks: true }).catch(() => undefined);
    }
    await cp(join(repo, ".claude/skills"), join(root, ".claude/skills"), { verbatimSymlinks: true });
    return root;
}

describe("checkWorkflow", () => {
    test("the repo passes", async () => {
        expect(await checkWorkflow(repo)).toEqual([]);
    });

    test("a changed contract line fails", async () => {
        const root = await copyRepo();
        try {
            const flow = join(root, "docs/ai-development-flow.md");
            await writeFile(flow, (await readFile(flow, "utf8")).replace("-> feature-discovery ", ""));
            expect(await checkWorkflow(root)).toContain("Invalid workflow contract block");
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });

    test("a team file or mode line that is missing fails", async () => {
        const root = await copyRepo();
        try {
            await rm(join(root, "docs/qa"), { recursive: true });
            const team = join(root, "docs/team.md");
            await writeFile(team, (await readFile(team, "utf8")).replace(/^Mode: \w+$/m, "Mode: split"));
            const errors = await checkWorkflow(root);
            expect(errors).toContain("Missing team file: docs/qa/README.md");
            expect(errors).toContain("docs/team.md needs a line `Mode: solo` or `Mode: team`");
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });
});
