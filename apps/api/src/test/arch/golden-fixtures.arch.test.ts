// Shape check of the golden fixture sets (ADR 0019 Decision 5, rule T13, BR12, BR14, BR16).
// It runs in `gate` (ARCH_ONLY=1) and needs no database and no git history.
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dir, "../../../../..");
const GOLDEN_DIR = resolve(import.meta.dir, "../golden");

const REQUIRED_TAGS = ["boundary", "missing_data", "rounding", "large_value"] as const;
const ALLOWED_TAGS = new Set<string>([...REQUIRED_TAGS, "normal"]);
const RUNNER_SUFFIX = ".golden.test.ts";

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

const isIsoDate = (value: unknown): boolean => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

/** Business rule IDs that the rules doc defines as table rows (`| BR1 |`). */
const definedRuleIds = (rulesDocPath: string): Set<string> => {
    const text = readFileSync(rulesDocPath, "utf8");
    return new Set([...text.matchAll(/^\|\s*(BR\d+[a-z]?)\s*\|/gm)].map((match) => match[1]!));
};

const checkCase = (file: string, value: unknown, index: number, ruleIds: Set<string>): string[] => {
    if (!isObject(value)) return [`${file}: case ${index} is not an object`];
    const label = `${file}: case ${isText(value.id) ? value.id : `#${index}`}`;
    const errors: string[] = [];
    for (const field of ["id", "ac", "subject", "approved_by", "change_reason"]) {
        if (!isText(value[field])) errors.push(`${label}: ${field} is missing or empty`);
    }
    if (!isIsoDate(value.approved_on)) errors.push(`${label}: approved_on is not a YYYY-MM-DD date`);
    if (!Array.isArray(value.rules) || value.rules.length === 0) {
        errors.push(`${label}: rules is missing or empty`);
    } else {
        for (const rule of value.rules) {
            if (typeof rule !== "string" || !ruleIds.has(rule)) errors.push(`${label}: rule ${String(rule)} is not defined in rules_doc`);
        }
    }
    if (!Array.isArray(value.tags) || value.tags.length === 0 || !value.tags.every((tag) => ALLOWED_TAGS.has(String(tag)))) {
        errors.push(`${label}: tags must be a non-empty list of ${[...ALLOWED_TAGS].join(", ")}`);
    }
    if (!isObject(value.inputs)) errors.push(`${label}: inputs is missing`);
    if (!Array.isArray(value.intermediate) || value.intermediate.length === 0) errors.push(`${label}: intermediate is missing or empty`);
    if (!isObject(value.expected) || Object.keys(value.expected).length === 0) {
        errors.push(`${label}: expected is missing or empty`);
    } else {
        for (const [field, expected] of Object.entries(value.expected)) {
            const valid = isObject(expected)
                && (typeof expected.value === "number" || typeof expected.value === "boolean")
                && (expected.precision === undefined || Number.isInteger(expected.precision));
            if (!valid) errors.push(`${label}: expected.${field} needs a number or boolean value and an integer precision`);
        }
    }
    if (value.retired !== undefined) {
        if (!isObject(value.retired) || !isText(value.retired.reason) || !isIsoDate(value.retired.approved_on)) {
            errors.push(`${label}: retired needs a reason and an approved_on date`);
        }
    }
    return errors;
};

const checkSet = (dir: string, file: string, repoRoot: string): string[] => {
    let set: unknown;
    try {
        set = JSON.parse(readFileSync(join(dir, file), "utf8"));
    } catch (error) {
        return [`${file}: not valid JSON (${(error as Error).message})`];
    }
    if (!isObject(set)) return [`${file}: the top level is not an object`];
    const errors: string[] = [];
    if (!isText(set.calculation)) errors.push(`${file}: calculation is missing`);
    if (!Array.isArray(set.inventory)) errors.push(`${file}: inventory is missing`);
    let ruleIds = new Set<string>();
    if (!isText(set.rules_doc) || !existsSync(join(repoRoot, set.rules_doc))) {
        errors.push(`${file}: rules_doc does not name a file in the repo`);
    } else {
        ruleIds = definedRuleIds(join(repoRoot, set.rules_doc));
    }
    if (!Array.isArray(set.cases) || set.cases.length === 0) return [...errors, `${file}: cases is missing or empty`];

    const seen = new Set<string>();
    const activeTags = new Set<string>();
    set.cases.forEach((value, index) => {
        errors.push(...checkCase(file, value, index, ruleIds));
        if (!isObject(value)) return;
        if (isText(value.id)) {
            if (seen.has(value.id)) errors.push(`${file}: case ${value.id} is repeated`);
            seen.add(value.id);
        }
        if (value.retired === undefined && Array.isArray(value.tags)) value.tags.forEach((tag) => activeTags.add(String(tag)));
    });
    for (const tag of REQUIRED_TAGS) {
        if (!activeTags.has(tag)) errors.push(`${file}: no active case has the tag ${tag} (BR16)`);
    }
    return errors;
};

/** Returns one message per problem; an empty list means the folder passes. */
const checkGoldenFolder = (dir: string, repoRoot: string): string[] => {
    const files = readdirSync(dir);
    const errors: string[] = [];
    for (const file of files) {
        if (!file.endsWith(".json") && !file.endsWith(RUNNER_SUFFIX)) {
            errors.push(`${file}: only <calculation>.json and <calculation>${RUNNER_SUFFIX} belong in the golden folder`);
        }
    }
    for (const file of files.filter((name) => name.endsWith(".json"))) {
        const runner = file.replace(/\.json$/, RUNNER_SUFFIX);
        if (!files.includes(runner)) errors.push(`${file}: the runner ${runner} is missing`);
        errors.push(...checkSet(dir, file, repoRoot));
    }
    return errors;
};

const scratchRoot = mkdtempSync("/tmp/golden-fixtures-arch-");
afterAll(() => rmSync(scratchRoot, { recursive: true, force: true }));

const goodCase = (id: string, tag: string) => ({
    id,
    ac: "AC1",
    rules: ["BR1"],
    tags: [tag],
    subject: "resolveModelSafetyStock",
    inputs: { engineMae: 40 },
    intermediate: [{ step: "SS = 1.65 × 40", value: 66, rounding: "none" }],
    expected: { safetyStockQuantity: { value: 66, precision: 6 } },
    approved_by: "Business owner",
    approved_on: "2026-11-26",
    change_reason: "First approval",
});

const goodSet = () => ({
    calculation: "Planted set",
    rules_doc: "rules.md",
    inventory: [],
    cases: [
        goodCase("P-1", "boundary"),
        goodCase("P-2", "missing_data"),
        goodCase("P-3", "rounding"),
        goodCase("P-4", "large_value"),
    ],
});

/** Writes a planted set under /tmp and returns its folder; `mutate` breaks one part of it. */
const plant = (name: string, mutate: (set: ReturnType<typeof goodSet>) => unknown = (set) => set, extraFiles: string[] = []) => {
    const root = join(scratchRoot, name);
    const dir = join(root, "golden");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(root, "rules.md"), "| BR1 | a rule | src |\n");
    writeFileSync(join(dir, "planted.json"), JSON.stringify(mutate(goodSet())));
    writeFileSync(join(dir, "planted.golden.test.ts"), "// runner\n");
    for (const file of extraFiles) writeFileSync(join(dir, file), "export {};\n");
    return { dir, root };
};

const errorsOf = (planted: { dir: string; root: string }) => checkGoldenFolder(planted.dir, planted.root);

describe("golden fixture shape check", () => {
    test("the real golden folder passes", () => {
        expect(existsSync(GOLDEN_DIR)).toBe(true);
        expect(checkGoldenFolder(GOLDEN_DIR, REPO_ROOT)).toEqual([]);
    });

    test("a planted valid set passes", () => {
        expect(errorsOf(plant("valid"))).toEqual([]);
    });

    test("a file that is neither JSON data nor its runner fails and names the file (AC14)", () => {
        const errors = errorsOf(plant("data-ts", undefined, ["model-safety-stock.data.ts"]));

        expect(errors.join("\n")).toContain("model-safety-stock.data.ts");
    });

    test("a JSON set without its runner fails", () => {
        const planted = plant("no-runner");
        rmSync(join(planted.dir, "planted.golden.test.ts"));

        expect(errorsOf(planted).join("\n")).toContain("planted.golden.test.ts");
    });

    test("a case without an approver fails and names the case ID (AC15)", () => {
        const errors = errorsOf(plant("no-approver", (set) => {
            const [first, ...rest] = set.cases;
            const { approved_by: _removed, ...withoutApprover } = first!;
            return { ...set, cases: [withoutApprover, ...rest] };
        }));

        expect(errors.join("\n")).toContain("P-1");
        expect(errors.join("\n")).toContain("approved_by");
    });

    test("an empty change reason fails (BR15a)", () => {
        const errors = errorsOf(plant("empty-reason", (set) => ({
            ...set,
            cases: set.cases.map((c) => (c.id === "P-2" ? { ...c, change_reason: "" } : c)),
        })));

        expect(errors.join("\n")).toContain("P-2");
        expect(errors.join("\n")).toContain("change_reason");
    });

    test("an approval date that is not a date fails", () => {
        const errors = errorsOf(plant("bad-date", (set) => ({
            ...set,
            cases: set.cases.map((c) => (c.id === "P-3" ? { ...c, approved_on: "2026-13-40" } : c)),
        })));

        expect(errors.join("\n")).toContain("P-3");
        expect(errors.join("\n")).toContain("approved_on");
    });

    test("a repeated case ID fails", () => {
        const errors = errorsOf(plant("repeated-id", (set) => ({
            ...set,
            cases: [...set.cases, goodCase("P-1", "rounding")],
        })));

        expect(errors.join("\n")).toContain("P-1");
        expect(errors.join("\n")).toContain("repeated");
    });

    test("a rule ID that the rules doc does not define fails", () => {
        const errors = errorsOf(plant("unknown-rule", (set) => ({
            ...set,
            cases: set.cases.map((c) => (c.id === "P-4" ? { ...c, rules: ["BR99"] } : c)),
        })));

        expect(errors.join("\n")).toContain("BR99");
    });

    test("a set without a large-value case fails (BR16, AC17)", () => {
        const errors = errorsOf(plant("missing-tag", (set) => ({
            ...set,
            cases: set.cases.map((c) => (c.id === "P-4" ? { ...c, tags: ["normal"] } : c)),
        })));

        expect(errors.join("\n")).toContain("large_value");
    });

    test("a retired case needs a reason and a date, and does not count for the tags", () => {
        const errors = errorsOf(plant("retired", (set) => ({
            ...set,
            cases: set.cases.map((c) => (c.id === "P-4" ? { ...c, retired: { reason: "", approved_on: "2026-11-27" } } : c)),
        })));

        expect(errors.join("\n")).toContain("P-4");
        expect(errors.join("\n")).toContain("retired");
        expect(errors.join("\n")).toContain("large_value");
    });

    test("the real folder holds only JSON sets and their runners", () => {
        const files = readdirSync(GOLDEN_DIR).sort();

        expect(files).toEqual([
            "lot-count.golden.test.ts",
            "lot-count.json",
            "lot-decision.golden.test.ts",
            "lot-decision.json",
            "model-safety-stock.golden.test.ts",
            "model-safety-stock.json",
            "model-switch-margin.golden.test.ts",
            "model-switch-margin.json",
            "po-cancel-allocation-unit.golden.test.ts",
            "po-cancel-allocation-unit.json",
            "rm-model-safety.golden.test.ts",
            "rm-model-safety.json",
            "sampling-iso-matrix.golden.test.ts",
            "sampling-iso-matrix.json",
            "sampling-plan.golden.test.ts",
            "sampling-plan.json",
        ]);
        expect(JSON.parse(readFileSync(join(GOLDEN_DIR, "model-safety-stock.json"), "utf8")).cases.length).toBeGreaterThan(0);
    });
});
