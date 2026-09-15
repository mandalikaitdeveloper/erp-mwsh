import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkWorkflow } from "../check-workflow.ts";

const roots: string[] = [];
const flow = `<!-- workflow-contract:start -->
Prerequisites: database -> shared-contract -> parallel-consumers
Shared skills: backend-schema-dto, frontend-schema-dto
Layer protocol: load -> implement -> verify -> checkpoint
Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP
BE entry: feature-context-load -> backend-dev-flow
FE entry: feature-context-load -> frontend-dev-flow
<!-- workflow-contract:end -->`;

afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function put(root: string, path: string, content: string | Uint8Array): Promise<void> {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
}

async function fixture(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "workflow-check-"));
    roots.push(root);
    for (const base of [".agents/skills", ".claude/skills"]) {
        for (
            const name of [
                "using-superpowers",
                "backend-schema-dto",
                "frontend-schema-dto",
                "feature-context-load",
                "backend-dev-flow",
                "frontend-dev-flow",
            ]
        ) {
            await put(root, `${base}/${name}/SKILL.md`, `# ${name}\n`);
        }
        for (const name of ["codex-tools", "copilot-tools", "gemini-tools"]) {
            await put(root, `${base}/using-superpowers/references/${name}.md`, "# Mapping\n");
        }
    }
    await put(root, "docs/ai-development-flow.md", flow);
    await put(root, "GEMINI.md", "# Gemini\n");
    await put(root, ".gemini/settings.json", JSON.stringify({ guidelines: ["GEMINI.md"] }));
    return root;
}

test("accepts complete matching artifacts", async () => {
    expect(await checkWorkflow(await fixture())).toEqual([]);
});

test("detects byte drift even when UTF-8 decoding would hide it", async () => {
    const root = await fixture();
    await put(root, ".agents/skills/backend-dev-flow/SKILL.md", new Uint8Array([0xff]));
    await put(root, ".claude/skills/backend-dev-flow/SKILL.md", new Uint8Array([0xfe]));
    expect(await checkWorkflow(root)).toContain("Mirror differs: backend-dev-flow");
});

test("reports missing mirrors and orphaned mirrors", async () => {
    const root = await fixture();
    await rm(join(root, ".claude/skills/backend-dev-flow"), { recursive: true });
    await put(root, ".claude/skills/orphan/SKILL.md", "orphan");
    const errors = await checkWorkflow(root);
    expect(errors).toContain("Missing mirror: backend-dev-flow");
    expect(errors).toContain("Missing canonical skill: orphan");
});

test("reports unreadable or missing skill roots without throwing", async () => {
    const root = await fixture();
    await rm(join(root, ".agents/skills"), { recursive: true });
    expect(await checkWorkflow(root)).toContain("Cannot read skill directory: .agents/skills");
});

test("requires real SKILL files for skills named by routing", async () => {
    const root = await fixture();
    await rm(join(root, ".agents/skills/backend-schema-dto/SKILL.md"));
    expect(await checkWorkflow(root)).toContain("Missing routed skill: backend-schema-dto");
});

test("rejects reordered prerequisite and missing mode invariants", async () => {
    const root = await fixture();
    await put(
        root,
        "docs/ai-development-flow.md",
        flow
            .replace("database -> shared-contract", "shared-contract -> database")
            .replace("Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP", "Modes: FULL EXECUTION"),
    );
    const errors = await checkWorkflow(root);
    expect(errors).toContain(
        "Missing routing invariant: Prerequisites: database -> shared-contract -> parallel-consumers",
    );
    expect(errors).toContain("Missing routing invariant: Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP");
});

test.each(["missing", "duplicate", "reversed", "extra-line"])(
    "rejects %s workflow marker contract",
    async (kind) => {
        const root = await fixture();
        const content = kind === "missing"
            ? flow.replaceAll(/<!--[^>]+-->/g, "")
            : kind === "duplicate"
            ? `${flow}\n${flow}`
            : kind === "reversed"
            ? flow.replace("workflow-contract:start", "temporary").replace(
                "workflow-contract:end",
                "workflow-contract:start",
            ).replace("temporary", "workflow-contract:end")
            : flow.replace(
                "Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP",
                "Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP\nModes: skip reviews",
            );
        await put(root, "docs/ai-development-flow.md", content);
        expect(await checkWorkflow(root)).toContain("Invalid workflow contract block");
    },
);

test("accepts CRLF and surrounding prose without treating prose as routing", async () => {
    const root = await fixture();
    await put(root, "docs/ai-development-flow.md", `# Flow\n${flow}\nOther prose`).then(async () => {
        const file = Bun.file(join(root, "docs/ai-development-flow.md"));
        await put(root, "docs/ai-development-flow.md", (await file.text()).replaceAll("\n", "\r\n"));
    });
    expect(await checkWorkflow(root)).toEqual([]);
});

test.each(["not-json", "null", "{}", '{"guidelines":"GEMINI.md"}'])(
    "rejects invalid settings %s",
    async (settings) => {
        const root = await fixture();
        await put(root, ".gemini/settings.json", settings);
        expect((await checkWorkflow(root)).some((error) => /Gemini/.test(error))).toBe(true);
    },
);

test.each([".agents/prompt.txt", "./.agents/prompt.txt", ".agents//prompt.txt"])(
    "rejects stale task guideline %s",
    async (path) => {
        const root = await fixture();
        await put(root, ".agents/prompt.txt", "stale task");
        await put(root, ".gemini/settings.json", JSON.stringify({ guidelines: [path] }));
        expect(await checkWorkflow(root)).toContain("Task prompt must not be a global guideline");
    },
);

test.each(["../outside.md", "/tmp/outside.md", "C:\\outside.md", "", "https://example.com/rules", 42])(
    "rejects invalid guideline %s",
    async (path) => {
        const root = await fixture();
        await put(root, ".gemini/settings.json", JSON.stringify({ guidelines: [path] }));
        expect(await checkWorkflow(root)).toContain("Invalid local guideline path");
    },
);

test("reports missing guidelines", async () => {
    const root = await fixture();
    await rm(join(root, "GEMINI.md"));
    expect(await checkWorkflow(root)).toContain("Missing guideline: GEMINI.md");
});

test("checks supported inline-code references but ignores URLs and placeholders", async () => {
    const root = await fixture();
    const content =
        "Read `references/policy.md`. Examples: `references/<name>.md`, `references/*.md`, `https://example.com/reference.md`.";
    for (const base of [".agents/skills", ".claude/skills"]) {
        await put(root, `${base}/backend-dev-flow/SKILL.md`, content);
    }
    expect(await checkWorkflow(root)).toContain("Missing reference: backend-dev-flow/references/policy.md");
    await put(root, ".agents/skills/backend-dev-flow/references/policy.md", "policy");
    expect(await checkWorkflow(root)).toEqual([]);
});

test("rejects reference traversal", async () => {
    const root = await fixture();
    for (const base of [".agents/skills", ".claude/skills"]) {
        await put(root, `${base}/backend-dev-flow/SKILL.md`, "Read `references/../../outside.md`.");
    }
    expect(await checkWorkflow(root)).toContain(
        "Invalid reference in backend-dev-flow: references/../../outside.md",
    );
});

test("checks all mandatory tool mappings including byte equality", async () => {
    const root = await fixture();
    await rm(join(root, ".agents/skills/using-superpowers/references/gemini-tools.md"));
    await put(root, ".agents/skills/using-superpowers/references/codex-tools.md", new Uint8Array([0xff]));
    await put(root, ".claude/skills/using-superpowers/references/codex-tools.md", new Uint8Array([0xfe]));
    const errors = await checkWorkflow(root);
    expect(errors).toContain("Missing platform mapping: using-superpowers/references/gemini-tools.md");
    expect(errors).toContain("Platform mapping differs: using-superpowers/references/codex-tools.md");
});

test("returns deterministic diagnostics", async () => {
    const root = await fixture();
    await put(root, ".claude/skills/z-last/SKILL.md", "orphan");
    await put(root, ".agents/skills/a-first/SKILL.md", "no mirror");
    const errors = await checkWorkflow(root);
    expect(errors).toEqual([...errors].sort());
    expect(await checkWorkflow(root)).toEqual(errors);
});
