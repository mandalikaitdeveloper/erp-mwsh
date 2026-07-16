# Frontend SOP Gate — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give `apps/web` a machine-gated SOP rulebook mirroring `apps/api`'s (`check:conventions` via ts-morph + `check:arch` via ArchUnitTS), wired into the existing `check`/`gate` scripts.

**Architecture:** One rule = one file, same shape as `apps/api/scripts/conventions/*.ts`. Semantic rules (F001-F005, FS1) run via a `check-conventions.ts` entry over a ts-morph `Project`; structural rules (FL1-FL3 via ArchUnitTS, FN1 via a filesystem walk) run as `vitest` tests in `src/test/arch/`. No changes to `turbo.json`/`lefthook.yml`/CI — sub-project 1 already made those generic.

**Tech Stack:** `ts-morph`, `archunit` (both already used by `apps/api`, same versions), Bun, Vitest.

## Global Constraints

- Rule IDs and severities are fixed by the spec (§3.2) — do not change them while implementing: F001 (error), F002 (error), F003 (warn), F004 (error), F005 (warn), FS1 (error), FL1-FL3 (error), FN1 (error).
- `warn`-severity violations must never cause `check-conventions.ts` to exit non-zero. Only `error`-severity violations fail the gate.
- Cross-feature `.queries.ts` and hook imports are explicitly **allowed** (confirmed during brainstorming — this is the DRY-mandated reuse pattern). Only cross-feature `.service.ts` imports are forbidden (FS1). Do not widen FS1 to cover `.queries.ts` or hooks.
- Every rule's violation count, once implemented, must be checked against the spec's compliance snapshot (§1 table: F001=4, F002=unknown/new, F003=5, F004=1, F005=10+ of 32, FS1=0, FL1-3=0, FN1=0-in-sample). A large mismatch means investigate before committing, not silently accept.
- Do not modify `apps/api`'s existing convention/arch files — this plan only adds `apps/web`'s own.

---

## File Map

| File | Action |
|------|--------|
| `apps/web/package.json` | Modify — add devDeps, restructure scripts |
| `apps/web/scripts/check-conventions.ts` | Create |
| `apps/web/scripts/conventions/_shared.ts` | Create |
| `apps/web/scripts/conventions/index.ts` | Create |
| `apps/web/scripts/conventions/f001-no-any.ts` | Create |
| `apps/web/scripts/conventions/f002-mutation-hook-naming.ts` | Create |
| `apps/web/scripts/conventions/f003-component-line-limit.ts` | Create |
| `apps/web/scripts/conventions/f004-usemutation-generic.ts` | Create |
| `apps/web/scripts/conventions/f005-no-schema-mirror.ts` | Create |
| `apps/web/scripts/conventions/fs1-no-cross-feature-service-import.ts` | Create |
| `apps/web/src/test/arch/_helpers.ts` | Create |
| `apps/web/src/test/arch/layers.arch.test.ts` | Create |
| `apps/web/src/test/arch/naming.arch.test.ts` | Create |
| `docs/conventions/frontend-sop-design-rules.md` | Create |
| `docs/conventions/frontend-check-conventions.md` | Create |
| `docs/conventions/frontend-architecture-tests.md` | Create |

---

## Tasks

### Task 1: Scaffolding — deps, shared types, entry script, package.json wiring

**Files:**
- Modify: `apps/web/package.json`
- Create: `apps/web/scripts/conventions/_shared.ts`
- Create: `apps/web/scripts/conventions/index.ts`
- Create: `apps/web/scripts/check-conventions.ts`

**Interfaces:**
- Produces: `Severity` (`"error" | "warn"`), `Violation` (`{ rule, severity, file, line, message }`), `ConventionRule` (`{ id, severity, check(project) }`), and helpers `schemaFiles`, `serviceFiles`, `hookFiles`, `componentFiles`, `exportedFns`, `violation()` — every later task (2-7) imports these from `./_shared.js`.

- [ ] **Step 1: Add devDependencies**

Check current versions used by `apps/api`:
```bash
grep -A1 '"ts-morph"\|"archunit"' apps/api/package.json
```
Add the same versions to `apps/web/package.json`'s `devDependencies` (create the key if absent), then:
```bash
bun install
```

- [ ] **Step 2: Create `_shared.ts`**

```ts
// apps/web/scripts/conventions/_shared.ts
import { Project, SourceFile, SyntaxKind, type Node } from "ts-morph";

export type Severity = "error" | "warn";

export interface Violation {
    rule: string;
    severity: Severity;
    file: string;
    line: number;
    message: string;
}

export interface ConventionRule {
    id: string;
    severity: Severity;
    check: (project: Project) => Violation[];
}

const inFeatures = (sf: SourceFile): boolean =>
    sf.getFilePath().includes("/src/features/");

const bySuffix = (project: Project, suffix: string): SourceFile[] =>
    project
        .getSourceFiles()
        .filter((sf) => sf.getFilePath().endsWith(suffix) && inFeatures(sf));

export const schemaFiles = (p: Project): SourceFile[] => bySuffix(p, ".schema.ts");
export const serviceFiles = (p: Project): SourceFile[] => bySuffix(p, ".service.ts");

export const hookFiles = (p: Project): SourceFile[] =>
    p
        .getSourceFiles()
        .filter((sf) => /\/use\.[^/]+\.ts$/.test(sf.getFilePath()) && inFeatures(sf));

export const componentFiles = (p: Project): SourceFile[] =>
    p
        .getSourceFiles()
        .filter((sf) => sf.getFilePath().endsWith(".tsx") && sf.getFilePath().includes("/components/"));

export interface ExportedFn {
    name: string;
    node: Node;
}

/**
 * Exported top-level functions in both styles the codebase uses:
 * `export const x = (...) => {...}` (arrow const, hook convention) and
 * `export function x(...) {...}`.
 */
export const exportedFns = (sf: SourceFile): ExportedFn[] => {
    const result: ExportedFn[] = [];

    for (const d of sf.getVariableDeclarations()) {
        if (
            d.isExported() &&
            d.getInitializerIfKind(SyntaxKind.ArrowFunction) !== undefined
        ) {
            result.push({ name: d.getName(), node: d.getInitializerOrThrow() });
        }
    }

    for (const f of sf.getFunctions()) {
        const name = f.getName();
        if (f.isExported() && name !== undefined) {
            result.push({ name, node: f });
        }
    }

    return result;
};

export const violation = (
    rule: string,
    severity: Severity,
    node: Node,
    message: string,
): Violation => ({
    rule,
    severity,
    file: node.getSourceFile().getFilePath().replace(`${process.cwd()}/`, ""),
    line: node.getStartLineNumber(),
    message,
});
```

- [ ] **Step 3: Create `index.ts` (empty rules array for now — Tasks 2-7 add to it)**

```ts
// apps/web/scripts/conventions/index.ts
import { type ConventionRule } from "./_shared.js";

export const rules: ConventionRule[] = [];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
```

- [ ] **Step 4: Create the entry script**

```ts
#!/usr/bin/env bun
// apps/web/scripts/check-conventions.ts
import { Project } from "ts-morph";
import { rules } from "./conventions/index.js";
import type { Violation } from "./conventions/index.js";

const parseSelected = (argv: string[]): Set<string> => {
    const selected = new Set<string>();
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--rule" && argv[i + 1]) {
            selected.add(argv[++i]!);
        }
    }
    return selected;
};

const main = (): void => {
    const selected = parseSelected(process.argv.slice(2));
    const active = selected.size === 0 ? rules : rules.filter((r) => selected.has(r.id));

    if (selected.size > 0 && active.length === 0) {
        console.error(`No rules matched: ${[...selected].join(", ")}`);
        process.exit(2);
    }

    const project = new Project({ tsConfigFilePath: "tsconfig.json" });
    project.addSourceFilesAtPaths("src/features/**/*.{ts,tsx}");

    const all: Violation[] = active.flatMap((r) => r.check(project));
    all.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);

    for (const v of all) {
        console.log(`${v.file}:${v.line}: [${v.rule}] ${v.message} (${v.severity})`);
    }

    const errorCount = all.filter((v) => v.severity === "error").length;
    const warnCount = all.filter((v) => v.severity === "warn").length;
    console.log(`\n${errorCount} error, ${warnCount} warn`);
    process.exit(errorCount > 0 ? 1 : 0);
};

main();
```

- [ ] **Step 5: Verify the smoke test — zero rules, must exit 0**

```bash
cd apps/web && bun scripts/check-conventions.ts
```
Expected: prints `0 error, 0 warn` and exits 0 (no rules registered yet, so nothing can fail).

- [ ] **Step 6: Wire `package.json` scripts**

Replace `apps/web/package.json`'s `scripts` block with:

```json
{
  "scripts": {
    "dev": "vite dev --port 3001",
    "build": "vite build",
    "preview": "vite preview",
    "start": "bun dist/server/index.mjs",
    "test": "vitest run",
    "typecheck": "tsc --noEmit",
    "check:conventions": "bun scripts/check-conventions.ts",
    "check:arch": "vitest run src/test/arch/",
    "check": "bun run check:conventions && bun run check:arch && bun run typecheck",
    "gate": "bun run check && vitest run"
  }
}
```

(Keep every other key in `package.json` — `dependencies`, `devDependencies`, etc. — unchanged; this step only replaces the `scripts` object.)

- [ ] **Step 7: Verify `check` and `gate` both still pass (no arch tests exist yet, so `check:arch` runs an empty suite)**

```bash
cd apps/web
bun run check
```
Expected: exit 0. `check:arch` (`vitest run src/test/arch/`) reports "No test files found" or similar — that's fine, Task 8/9 add the arch tests.

- [ ] **Step 8: Commit**

```bash
git add apps/web/package.json apps/web/scripts/
git commit -m "feat(web): scaffold frontend convention-check engine"
```

---

### Task 2: F001 — no explicit `any`

**Files:**
- Create: `apps/web/scripts/conventions/f001-no-any.ts`
- Modify: `apps/web/scripts/conventions/index.ts`

**Interfaces:**
- Consumes: `ConventionRule`, `Violation`, `violation()` from `./_shared.js` (Task 1).
- Produces: `f001: ConventionRule` — added to `rules[]`.

- [ ] **Step 1: Create the rule**

```ts
// apps/web/scripts/conventions/f001-no-any.ts
import { SyntaxKind, type Project } from "ts-morph";
import { type ConventionRule, type Violation, violation } from "./_shared.js";

export const f001: ConventionRule = {
    id: "F001",
    severity: "error",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of project.getSourceFiles()) {
            const path = sf.getFilePath();
            if (!path.includes("/src/features/")) continue;
            if (path.endsWith(".test.ts") || path.endsWith(".test.tsx")) continue;
            sf.forEachDescendant((node) => {
                if (node.getKind() === SyntaxKind.AnyKeyword) {
                    violations.push(
                        violation(
                            "F001",
                            "error",
                            node,
                            "Explicit `any` type — use a specific type or narrow via type guard/Schema.parse",
                        ),
                    );
                }
            });
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register it**

```ts
// apps/web/scripts/conventions/index.ts
import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";

export const rules: ConventionRule[] = [f001];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
```

- [ ] **Step 3: Run it against the real codebase and compare to the spec's compliance snapshot**

```bash
cd apps/web && bun scripts/check-conventions.ts --rule F001
```
Expected: around 4 error-severity violations (per design spec §1's compliance snapshot — this was measured with a plain `grep`, so the exact count may differ slightly once AST-accurate; that's fine, note the real count in your commit if it differs). Exit code 1 (errors present).

- [ ] **Step 4: Commit (rule ships even though the codebase isn't clean yet — cleanup is separate work, not blocked by this plan)**

```bash
git add apps/web/scripts/conventions/f001-no-any.ts apps/web/scripts/conventions/index.ts
git commit -m "feat(web): add F001 no-explicit-any convention rule"
```

---

### Task 3: F002 — mutation-hook naming

**Files:**
- Create: `apps/web/scripts/conventions/f002-mutation-hook-naming.ts`
- Modify: `apps/web/scripts/conventions/index.ts`

**Interfaces:**
- Consumes: `ConventionRule`, `Violation`, `hookFiles`, `exportedFns`, `violation()` from `./_shared.js` (Task 1).
- Produces: `f002: ConventionRule` — added to `rules[]`.

- [ ] **Step 1: Create the rule**

```ts
// apps/web/scripts/conventions/f002-mutation-hook-naming.ts
import { SyntaxKind, type Node, type Project } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    hookFiles,
    exportedFns,
    violation,
} from "./_shared.js";

const ALLOWED_PREFIX = /^use(Form|Action)[A-Z]/;

const callsUseMutation = (node: Node): boolean => {
    let found = false;
    node.forEachDescendant((n) => {
        const call = n.asKind(SyntaxKind.CallExpression);
        if (call && call.getExpression().getText() === "useMutation") found = true;
    });
    return found;
};

export const f002: ConventionRule = {
    id: "F002",
    severity: "error",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of hookFiles(project)) {
            for (const fn of exportedFns(sf)) {
                if (callsUseMutation(fn.node) && !ALLOWED_PREFIX.test(fn.name)) {
                    violations.push(
                        violation(
                            "F002",
                            "error",
                            fn.node,
                            `Hook '${fn.name}' calls useMutation but isn't named useForm*/useAction* — WRITE/ACTION hooks must follow the 5-way split naming (see frontend-query-hooks)`,
                        ),
                    );
                }
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register it**

```ts
// apps/web/scripts/conventions/index.ts
import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";
import { f002 } from "./f002-mutation-hook-naming.js";

export const rules: ConventionRule[] = [f001, f002];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
```

- [ ] **Step 3: Run it and record the real count**

```bash
cd apps/web && bun scripts/check-conventions.ts --rule F002
```
Expected: this is a new check (the spec's compliance table marked F002 "unknown, need fresh count") — record whatever count comes out. If it's non-zero, read each flagged hook: either it's a genuine violation (rename it, if that's in scope — usually not, this plan ships the gate, not the fixes) or the file/hook doesn't actually belong to the WRITE category (investigate before assuming the rule is wrong).

- [ ] **Step 4: Commit**

```bash
git add apps/web/scripts/conventions/f002-mutation-hook-naming.ts apps/web/scripts/conventions/index.ts
git commit -m "feat(web): add F002 mutation-hook-naming convention rule"
```

---

### Task 4: F003 — component line limit (warn)

**Files:**
- Create: `apps/web/scripts/conventions/f003-component-line-limit.ts`
- Modify: `apps/web/scripts/conventions/index.ts`

**Interfaces:**
- Consumes: `ConventionRule`, `Violation`, `componentFiles` from `./_shared.js` (Task 1).
- Produces: `f003: ConventionRule` — added to `rules[]`.

- [ ] **Step 1: Create the rule**

```ts
// apps/web/scripts/conventions/f003-component-line-limit.ts
import type { Project } from "ts-morph";
import { type ConventionRule, type Violation, componentFiles } from "./_shared.js";

const MAX_LINES = 300;

export const f003: ConventionRule = {
    id: "F003",
    severity: "warn",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of componentFiles(project)) {
            const lineCount = sf.getEndLineNumber();
            if (lineCount > MAX_LINES) {
                violations.push({
                    rule: "F003",
                    severity: "warn",
                    file: sf.getFilePath().replace(`${process.cwd()}/`, ""),
                    line: 1,
                    message: `Component file is ${lineCount} lines (limit ${MAX_LINES}) — split per component-refactoring skill`,
                });
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register it**

```ts
// apps/web/scripts/conventions/index.ts
import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";
import { f002 } from "./f002-mutation-hook-naming.js";
import { f003 } from "./f003-component-line-limit.js";

export const rules: ConventionRule[] = [f001, f002, f003];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
```

- [ ] **Step 3: Run it and confirm it matches the spec's snapshot (5 files)**

```bash
cd apps/web && bun scripts/check-conventions.ts --rule F003
```
Expected: 5 warn-severity violations (the same 5 files found during brainstorming: `inventory/fg/import/components/index.tsx` at 418 lines, `inventory/fg/components/index.tsx` at 350, `inventory/rm/import/components/index.tsx` at 323, `suppliers/import/components/index.tsx` and `suppliers/fragrance/import/components/index.tsx` both at 311). Exit code 0 — `warn` never fails the gate.

- [ ] **Step 4: Commit**

```bash
git add apps/web/scripts/conventions/f003-component-line-limit.ts apps/web/scripts/conventions/index.ts
git commit -m "feat(web): add F003 component-line-limit convention rule (warn)"
```

---

### Task 5: F004 — `useMutation` explicit generic

**Files:**
- Create: `apps/web/scripts/conventions/f004-usemutation-generic.ts`
- Modify: `apps/web/scripts/conventions/index.ts`

**Interfaces:**
- Consumes: `ConventionRule`, `Violation`, `violation()` from `./_shared.js` (Task 1).
- Produces: `f004: ConventionRule` — added to `rules[]`.

- [ ] **Step 1: Create the rule**

```ts
// apps/web/scripts/conventions/f004-usemutation-generic.ts
import { SyntaxKind, type Project } from "ts-morph";
import { type ConventionRule, type Violation, violation } from "./_shared.js";

export const f004: ConventionRule = {
    id: "F004",
    severity: "error",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of project.getSourceFiles()) {
            if (!sf.getFilePath().includes("/src/features/")) continue;
            sf.forEachDescendant((node) => {
                const call = node.asKind(SyntaxKind.CallExpression);
                if (!call || call.getExpression().getText() !== "useMutation") return;
                if (call.getTypeArguments().length === 0) {
                    violations.push(
                        violation(
                            "F004",
                            "error",
                            call,
                            "useMutation call missing explicit <ResponseDTO, ApiClientError, RequestDTO> generic",
                        ),
                    );
                }
            });
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register it**

```ts
// apps/web/scripts/conventions/index.ts
import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";
import { f002 } from "./f002-mutation-hook-naming.js";
import { f003 } from "./f003-component-line-limit.js";
import { f004 } from "./f004-usemutation-generic.js";

export const rules: ConventionRule[] = [f001, f002, f003, f004];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
```

- [ ] **Step 3: Run it and confirm it matches the spec's snapshot (1 violation)**

```bash
cd apps/web && bun scripts/check-conventions.ts --rule F004
```
Expected: 1 error-severity violation.

- [ ] **Step 4: Commit**

```bash
git add apps/web/scripts/conventions/f004-usemutation-generic.ts apps/web/scripts/conventions/index.ts
git commit -m "feat(web): add F004 useMutation-explicit-generic convention rule"
```

---

### Task 6: F005 — no local schema mirror (warn)

**Files:**
- Create: `apps/web/scripts/conventions/f005-no-schema-mirror.ts`
- Modify: `apps/web/scripts/conventions/index.ts`

**Interfaces:**
- Consumes: `ConventionRule`, `Violation`, `schemaFiles` from `./_shared.js` (Task 1).
- Produces: `f005: ConventionRule` — added to `rules[]`.

- [ ] **Step 1: Create the rule**

```ts
// apps/web/scripts/conventions/f005-no-schema-mirror.ts
import { SyntaxKind, type Project } from "ts-morph";
import { type ConventionRule, type Violation, schemaFiles } from "./_shared.js";

const DTO_PAIR_NAME = /^(Request|Response|Query|Param)[A-Z][A-Za-z]*Schema$/;

export const f005: ConventionRule = {
    id: "F005",
    severity: "warn",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of schemaFiles(project)) {
            for (const d of sf.getVariableDeclarations()) {
                if (!d.isExported() || !DTO_PAIR_NAME.test(d.getName())) continue;
                const init = d.getInitializer();
                if (!init) continue;
                const call = init.asKind(SyntaxKind.CallExpression);
                if (!call) continue;
                // Direct `z.object(...)`/`z.array(...)` etc — not `.extend()` chained
                // onto an imported base schema.
                if (call.getExpression().getText().startsWith("z.")) {
                    violations.push({
                        rule: "F005",
                        severity: "warn",
                        file: sf.getFilePath().replace(`${process.cwd()}/`, ""),
                        line: d.getStartLineNumber(),
                        message: `'${d.getName()}' is defined locally with z.object(...) instead of imported from @erp/shared (SP4 migration debt — see frontend-schema-dto)`,
                    });
                }
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register it**

```ts
// apps/web/scripts/conventions/index.ts
import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";
import { f002 } from "./f002-mutation-hook-naming.js";
import { f003 } from "./f003-component-line-limit.js";
import { f004 } from "./f004-usemutation-generic.js";
import { f005 } from "./f005-no-schema-mirror.js";

export const rules: ConventionRule[] = [f001, f002, f003, f004, f005];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
```

- [ ] **Step 3: Run it and confirm it's roughly the spec's snapshot (10+ of 32 files)**

```bash
cd apps/web && bun scripts/check-conventions.ts --rule F005
```
Expected: at least 10 warn-severity violations. Exit code 0 (warn doesn't fail). This count is the SP4 migration's visible backlog from now on — don't fix any of them as part of this task.

- [ ] **Step 4: Commit**

```bash
git add apps/web/scripts/conventions/f005-no-schema-mirror.ts apps/web/scripts/conventions/index.ts
git commit -m "feat(web): add F005 no-schema-mirror convention rule (warn, tracks SP4)"
```

---

### Task 7: FS1 — no cross-feature `.service.ts` import

**Files:**
- Create: `apps/web/scripts/conventions/fs1-no-cross-feature-service-import.ts`
- Modify: `apps/web/scripts/conventions/index.ts`

**Interfaces:**
- Consumes: `ConventionRule`, `Violation` from `./_shared.js` (Task 1).
- Produces: `fs1: ConventionRule` — added to `rules[]`.

- [ ] **Step 1: Create the rule**

```ts
// apps/web/scripts/conventions/fs1-no-cross-feature-service-import.ts
import type { Project } from "ts-morph";
import { type ConventionRule, type Violation } from "./_shared.js";

const featureOf = (path: string): string | null => {
    const m = path.match(/\/src\/features\/([^/]+)\//);
    return m ? m[1]! : null;
};

export const fs1: ConventionRule = {
    id: "FS1",
    severity: "error",
    check: (project: Project): Violation[] => {
        const violations: Violation[] = [];
        for (const sf of project.getSourceFiles()) {
            const ownFeature = featureOf(sf.getFilePath());
            if (!ownFeature) continue;
            for (const imp of sf.getImportDeclarations()) {
                const spec = imp.getModuleSpecifierValue();
                const m = spec.match(/^@\/features\/([^/]+)\/.*\.service$/);
                if (m && m[1] !== ownFeature) {
                    violations.push({
                        rule: "FS1",
                        severity: "error",
                        file: sf.getFilePath().replace(`${process.cwd()}/`, ""),
                        line: imp.getStartLineNumber(),
                        message: `Cross-feature .service.ts import from '${m[1]}' — mutation/business logic must stay inside its owning feature; import a hook or queries factory instead (cross-feature .queries.ts/hooks are fine)`,
                    });
                }
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register it**

```ts
// apps/web/scripts/conventions/index.ts
import { type ConventionRule } from "./_shared.js";
import { f001 } from "./f001-no-any.js";
import { f002 } from "./f002-mutation-hook-naming.js";
import { f003 } from "./f003-component-line-limit.js";
import { f004 } from "./f004-usemutation-generic.js";
import { f005 } from "./f005-no-schema-mirror.js";
import { fs1 } from "./fs1-no-cross-feature-service-import.js";

export const rules: ConventionRule[] = [f001, f002, f003, f004, f005, fs1];
export type { ConventionRule, Violation, Severity } from "./_shared.js";
```

- [ ] **Step 3: Run it and confirm it matches the spec's snapshot (0 violations)**

```bash
cd apps/web && bun scripts/check-conventions.ts --rule FS1
```
Expected: `0 error, 0 warn`, exit 0.

- [ ] **Step 4: Run the full semantic suite (all 6 rules) as a sanity check**

```bash
cd apps/web && bun run check:conventions
```
Expected: F001 (~4 error) + F002 (recorded count) + F004 (1 error) + FS1 (0) — errors present means exit code 1, which is correct (the codebase has real F001/F004 violations that pre-date this plan; fixing them is separate work, not blocked here). F003 (5 warn) + F005 (10+ warn) print but don't affect exit code.

- [ ] **Step 5: Commit**

```bash
git add apps/web/scripts/conventions/fs1-no-cross-feature-service-import.ts apps/web/scripts/conventions/index.ts
git commit -m "feat(web): add FS1 no-cross-feature-service-import convention rule"
```

---

### Task 8: FL1-FL3 — layer direction (ArchUnitTS)

**Files:**
- Create: `apps/web/src/test/arch/_helpers.ts`
- Create: `apps/web/src/test/arch/layers.arch.test.ts`

**Interfaces:**
- Produces: `expectNoViolations()` helper — reused by Task 9.

- [ ] **Step 1: Create the vitest-flavored helper**

```ts
// apps/web/src/test/arch/_helpers.ts
import { expect } from "vitest";

/** Anything ArchUnitTS returns with a `.check()` method. */
export interface Checkable {
    check: (options?: { allowEmptyTests?: boolean }) => Promise<unknown[]>;
}

/**
 * Run an ArchUnitTS rule and assert zero violations.
 * `allowEmptyTests: false` => a selector matching no files becomes an
 * EmptyTestViolation, so typo'd globs fail loudly instead of passing green.
 */
export const expectNoViolations = async (rule: Checkable): Promise<void> => {
    const violations = await rule.check({ allowEmptyTests: false });
    expect(violations).toEqual([]);
};
```

- [ ] **Step 2: Write the failing tests**

```ts
// apps/web/src/test/arch/layers.arch.test.ts
import { test } from "vitest";
import { projectFiles } from "archunit";
import { expectNoViolations } from "./_helpers.js";

// FL1 — schema is the lowest layer within a feature: must not depend on
// service or queries files.
test("FL1: *.schema.ts must not depend on service/queries", async () => {
    for (const target of ["*.service.ts", "*.queries.ts"]) {
        await expectNoViolations(
            projectFiles()
                .inFolder("src/features/**")
                .withName("*.schema.ts")
                .shouldNot()
                .dependOnFiles()
                .withName(target),
        );
    }
});

// FL2 — service sits below queries.
test("FL2: *.service.ts must not depend on queries", async () => {
    await expectNoViolations(
        projectFiles()
            .inFolder("src/features/**")
            .withName("*.service.ts")
            .shouldNot()
            .dependOnFiles()
            .withName("*.queries.ts"),
    );
});

// FL3 — queries sits below hooks.
test("FL3: *.queries.ts must not depend on use.*.ts hooks", async () => {
    await expectNoViolations(
        projectFiles()
            .inFolder("src/features/**")
            .withName("*.queries.ts")
            .shouldNot()
            .dependOnFiles()
            .withName("use.*.ts"),
    );
});
```

- [ ] **Step 3: Run and confirm the spec's snapshot (0 violations)**

```bash
cd apps/web && bunx vitest run src/test/arch/layers.arch.test.ts
```
Expected: 3 tests pass (FL1, FL2, FL3). If any fails, read the reported violation — it names the offending file and its forbidden import; that's a real layer-direction bug to flag, not something to silence.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/test/arch/_helpers.ts apps/web/src/test/arch/layers.arch.test.ts
git commit -m "feat(web): add FL1-FL3 layer-direction arch tests"
```

---

### Task 9: FN1 — leaf-prefix naming (filesystem walk)

**Files:**
- Create: `apps/web/src/test/arch/naming.arch.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks (standalone filesystem check, same pattern as `apps/api`'s N2b).

- [ ] **Step 1: Write the test**

ArchUnitTS's fluent API matches file *names*/*folders*, not "does this filename's leaf segment match its parent directory name" — that needs a direct walk, same as `apps/api`'s N2b (`no repository layer`) falls back to `Bun.Glob` for a check its declarative API can't express.

```ts
// apps/web/src/test/arch/naming.arch.test.ts
import { test, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";

// FN1 — sub-module files use leaf-prefix naming: `[sub].schema.ts`,
// `[sub].service.ts`, `[sub].queries.ts` — not repeating the parent module
// segment (e.g. NOT `inventory.fg.schema.ts` inside `features/inventory/fg/`).
test("FN1: sub-module files use leaf-prefix naming, not parent-module-prefixed", () => {
    const offenders: string[] = [];
    const root = join(process.cwd(), "src/features");

    const walk = (dir: string): void => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== "components" && entry.name !== "__tests__") walk(full);
                continue;
            }
            if (!entry.isFile()) continue;
            const parentDir = dir.split("/").pop()!;
            const m = entry.name.match(/^([a-z0-9-]+)\.(schema|service|queries)\.ts$/);
            if (m && m[1] !== parentDir) {
                offenders.push(full.replace(`${process.cwd()}/`, ""));
            }
        }
    };

    walk(root);
    expect(offenders).toEqual([]);
});
```

- [ ] **Step 2: Run it**

```bash
cd apps/web && bunx vitest run src/test/arch/naming.arch.test.ts
```
Expected: passes (0 offenders), matching the spec's "0 in sample" note. **If it fails**, read the `offenders` list in the assertion diff — this rule wasn't exhaustively scanned during brainstorming (only spot-checked), so a real violation surfacing here is new information, not a rule bug. Fix the rule's regex only if the offender is a legitimate exception the naming convention didn't anticipate (e.g. a file whose parent folder name doesn't match `[a-z0-9-]+`); otherwise, this is a genuine naming violation to note (not fix — out of scope for this plan) alongside F001/F002/F004's pre-existing violations.

- [ ] **Step 3: Run the full arch suite together**

```bash
cd apps/web && bun run check:arch
```
Expected: 4 tests total (FL1, FL2, FL3, FN1) pass.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/test/arch/naming.arch.test.ts
git commit -m "feat(web): add FN1 leaf-prefix-naming arch test"
```

---

### Task 10: Docs + final full-gate verification

**Files:**
- Create: `docs/conventions/frontend-sop-design-rules.md`
- Create: `docs/conventions/frontend-check-conventions.md`
- Create: `docs/conventions/frontend-architecture-tests.md`

**Interfaces:** N/A — documentation only, consumes nothing, no later task depends on these.

- [ ] **Step 1: Create `frontend-sop-design-rules.md`**

```markdown
# Frontend SOP Design Rules — Design-Time Checklist

Load this when brainstorming, or writing a spec/plan, for frontend work under
`apps/web/src/features/**`. The gate ID in each rule links to its commit-time
enforcer in [frontend-architecture-tests.md](./frontend-architecture-tests.md) /
[frontend-check-conventions.md](./frontend-check-conventions.md) — design rule
and commit gate are the same rule.

## Type safety (frontend-dev-flow Code Hygiene SOP §1)
- No explicit `any`. **(F001)**

## Hooks (frontend-query-hooks)
- Hooks that call `useMutation` are named `useForm*`/`useAction*` — not a bare `use[X]`. **(F002)**
- Every `useMutation` call has an explicit `<ResponseDTO, ApiClientError, RequestDTO>` generic. **(F004)**

## Components (component-refactoring)
- Component files stay ≤ 300 lines. **(F003, advisory — not yet blocking)**

## Schema (frontend-schema-dto)
- No local `Request/Response/Query/Param*Schema` re-declared with `z.object(...)` — import from `@erp/shared`. **(F005, advisory — tracked as SP4 migration, not yet blocking)**

## Cross-feature imports (frontend-dev-flow)
- No cross-feature `.service.ts` import. Cross-feature `.queries.ts`/hook/type import is fine (DRY-mandated reuse — see `frontend-query-hooks`). **(FS1)**

## Structure (frontend-dev-flow)
- Layer direction within a feature: `schema.ts` → `service.ts` → `queries.ts` → hooks → components (lower layers never import upper). **(FL1-FL3)**
- Leaf-prefix naming: sub-module files named `[sub].schema.ts`/`[sub].service.ts`/`[sub].queries.ts`, not parent-module-prefixed. **(FN1)**

---

## SOP Compliance (paste into a frontend spec if you want machine-checked coverage — not yet mandatory, see backend's equivalent section for the pattern)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| No explicit any (F001) | | |
| Mutation-hook naming (F002) | | |
| Component ≤300 lines (F003, advisory) | | |
| useMutation explicit generic (F004) | | |
| No schema mirror (F005, advisory) | | |
| No cross-feature .service.ts import (FS1) | | |
| Layer direction (FL1-FL3) | | |
| Leaf-prefix naming (FN1) | | |
```

- [ ] **Step 2: Create `frontend-check-conventions.md`**

```markdown
# Frontend check-conventions (semantic linter)

> Design-time counterpart: [frontend-sop-design-rules.md](./frontend-sop-design-rules.md).

ts-morph linter for FE SOP rules that inspect function bodies. Run:

    cd apps/web && bun scripts/check-conventions.ts
    cd apps/web && bun scripts/check-conventions.ts --rule F001

Exit code 1 if any `error`-severity violation; `warn` never fails.

| ID | Severity | Rule |
|----|----------|------|
| F001 | error | No explicit `any` |
| F002 | error | Hooks calling `useMutation` must be named `useForm*`/`useAction*` |
| F003 | warn | Component files ≤ 300 lines |
| F004 | error | `useMutation` call has explicit type generic |
| F005 | warn | No local schema mirror (import from `@erp/shared`) — tracks SP4 migration |
| FS1 | error | No cross-feature `.service.ts` import (`.queries.ts`/hooks/types are fine) |

## Exceptions

None yet — add here (mirroring `apps/api`'s `R002_EXEMPT` pattern) if a rule needs a documented, reasoned exemption. Each entry must carry a one-line reason in the code, same as the backend convention.

## Auto-gates (wired)

Same mechanism as backend — `apps/web`'s `check`/`gate` scripts are picked up automatically by `lefthook.yml`'s `turbo run check`/`turbo run gate` and `.github/workflows/sop-gate.yml`'s `bunx turbo run gate`. No separate FE-specific hook/CI step exists or is needed (see sub-project 1, `docs/superpowers/specs/2026-07-16-ci-gate-monorepo-parity-design.md`).

Run the same gate locally in one shot:
```bash
cd apps/web && bun run gate   # check:conventions && check:arch && typecheck && vitest run
```
```

- [ ] **Step 3: Create `frontend-architecture-tests.md`**

```markdown
# Frontend Architecture Tests

> Design-time counterpart: [frontend-sop-design-rules.md](./frontend-sop-design-rules.md).

Structural SOPs enforced automatically. Run: `cd apps/web && bunx vitest run src/test/arch/`.

## Split

- **Structural** (this suite, ArchUnitTS + one filesystem-walk test): import direction, file naming.
- **Semantic** (F001-F005/FS1, `bun run check:conventions`): see [frontend-check-conventions.md](./frontend-check-conventions.md).

## Rules

| ID | Rule | SOP source |
|----|------|------------|
| FL1 | `*.schema.ts` must not depend on service/queries | frontend-dev-flow |
| FL2 | `*.service.ts` must not depend on queries | frontend-dev-flow |
| FL3 | `*.queries.ts` must not depend on `use.*.ts` hooks | frontend-dev-flow |
| FN1 | sub-module files use leaf-prefix naming (not parent-module-prefixed) | frontend-dev-flow |

## Implementation notes

- FL1-FL3 use ArchUnitTS's `projectFiles()` fluent API, same library `apps/api` uses for L1-L3 — but run via `vitest` (`apps/web`'s test runner), not `bun test`.
- FN1 can't be expressed in ArchUnitTS's name/folder matchers (it compares a filename's leaf segment against its *parent directory name*, not a fixed pattern) — implemented as a direct filesystem walk, same fallback `apps/api`'s N2b uses for its own not-expressible-declaratively check.

## Adding an exception

Same pattern as backend: document the reasoning inline at the point of exception, don't silently exclude a path.
```

- [ ] **Step 4: Run the entire `apps/web` gate end-to-end**

```bash
cd apps/web && bun run gate
```
Expected: `check:conventions` runs 6 rules, exits 1 if F001/F002/F004/FS1 have any error-count > 0 (pre-existing F001/F004 violations mean this legitimately fails right now — that's correct, not a bug in this plan); `check:arch` runs FL1-FL3+FN1, all pass; `typecheck` passes (already did before this plan); `vitest run` (full suite) passes.

- [ ] **Step 5: Run the monorepo-wide gate and confirm no turbo/lefthook/CI change was needed**

```bash
cd /Users/mandalika/Documents/ERP-FLAMBOYAN
bunx turbo run gate 2>&1 | grep "@erp/web"
```
Expected: `@erp/web:gate` now runs the real check-conventions/arch/typecheck/test chain (not just `tsc --noEmit`), with zero edits to `turbo.json`, `lefthook.yml`, or `.github/workflows/sop-gate.yml` — confirming sub-project 1's plumbing fix already covers this.

- [ ] **Step 6: Commit**

```bash
git add docs/conventions/frontend-sop-design-rules.md docs/conventions/frontend-check-conventions.md docs/conventions/frontend-architecture-tests.md
git commit -m "docs(conventions): add frontend SOP design rules, check-conventions, architecture-tests"
```

---

## Self-Review Checklist

**1. Spec coverage:** Spec §3.1 (tool/file structure) → Task 1. Spec §3.2 (all 8 rules) → Tasks 2-9, one task per rule (FL1-FL3 bundled in Task 8 since they're the same ArchUnitTS pattern on adjacent layer pairs, matching how `apps/api`'s own `layers.arch.test.ts` bundles L1-L3 in one file). Spec §3.3 (wiring) → Task 1 Step 6. Spec §3.4 (new docs) → Task 10. Spec §5 (verification: violation counts match snapshot, full gate runs, turbo/lefthook/CI unchanged) → each task's own "run + compare to snapshot" step, plus Task 10 Steps 4-5 for the final end-to-end check. ✅

**2. Placeholder scan:** No TBD/TODO. Every rule's AST-detection logic is complete, runnable code — not a description of what it should do. Expected outputs are phrased as "compare to spec's snapshot, investigate mismatches" rather than fabricated exact numbers, because the true count can only be known by actually running the code against the live tree — this is the same honesty `apps/web`'s own compliance snapshot in the spec was built on. ✅

**3. Type consistency:** `ConventionRule`/`Violation`/`Severity` defined once in Task 1's `_shared.ts`, imported identically (`from "./_shared.js"`) by every rule task. `rules[]` array in `index.ts` is rebuilt cumulatively task-by-task (Task 2 has `[f001]`, Task 3 has `[f001, f002]`, etc.) — each task's snippet shows the full accumulated import list, not a diff, so an implementer reading tasks out of order still gets a working file. ✅
