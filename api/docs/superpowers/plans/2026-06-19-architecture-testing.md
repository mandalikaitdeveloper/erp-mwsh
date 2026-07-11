# Architecture Testing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce backend SOPs as automated tests — ArchUnitTS for structural rules (Phase 1) and a ts-morph linter for semantic rules R002–R007 (Phase 2).

**Architecture:** Phase 1 adds `src/test/arch/*.arch.test.ts` files that call ArchUnitTS rules via `.check()` (the Bun-compatible path; matchers are skipped). Phase 2 rebuilds the `scripts/check-conventions.ts` stub into a ts-morph AST linter exposing a `--rule` filter. Both gate via exit code: Phase 1 through `bun test`, Phase 2 through `bun run check:conventions`.

**Tech Stack:** Bun, TypeScript, `archunit@2.3.0` (installed), `ts-morph` (Phase 2), `bun:test`.

## Global Constraints

- Runtime is **Bun**; test runner is **`bun test`** (never vitest/jest). Import primitives from `bun:test`. (`CLAUDE.md`, `backend-dev-flow`)
- ArchUnitTS rules MUST use `.check()`, never `toPassAsync()` (custom matcher is not Bun-registered). (spec §2.1)
- Every `.check()` call passes `{ allowEmptyTests: false }` so a glob that matches zero files fails the test (typo guard). (spec §3)
- No `any` / lazy `unknown` in any file, including linter and tests; `tsc --noEmit` must stay green. (`backend-type-safety`)
- ESM with `.js` import specifiers resolving to `.ts` (project convention). ArchUnitTS resolves these (verified in PoC).
- Prisma is reached only through the local module `src/config/prisma.ts` (`export default prisma`).
- Exclusions for all structural rules: `_temp/**`, Prisma generated client, and `src/test/**` except `src/test/arch/**`.
- Plan/spec language is Indonesian + English technical terms (match existing docs).

---

# PHASE 1 — ArchUnitTS structural rules

### Task 1: Phase 1 scaffold — shared helper + remove PoC

**Files:**
- Create: `src/test/arch/_helpers.ts`
- Delete: `src/test/arch/poc.arch.test.ts`

**Interfaces:**
- Produces: `expectNoViolations(rule: Checkable): Promise<void>` — asserts `await rule.check({ allowEmptyTests: false })` returns `[]`. Used by every Phase 1 task.

- [ ] **Step 1: Write the helper**

Create `src/test/arch/_helpers.ts`:

```ts
import { expect } from "bun:test";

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

- [ ] **Step 2: Delete the PoC file**

Run: `rm src/test/arch/poc.arch.test.ts`

- [ ] **Step 3: Verify helper type-checks**

Run: `bunx tsc --noEmit`
Expected: no new errors referencing `_helpers.ts`.

- [ ] **Step 4: Commit**

```bash
rtk git add src/test/arch/_helpers.ts
rtk git commit -m "test(arch): add expectNoViolations helper, remove PoC spike"
```

---

### Task 2: Layer-direction + DB-isolation rules (L1–L3, D1)

**Files:**
- Create: `src/test/arch/layers.arch.test.ts`
- Test: same file (the rules are the tests)

**Interfaces:**
- Consumes: `expectNoViolations` from `src/test/arch/_helpers.ts`, `projectFiles` from `archunit`.

- [ ] **Step 1: Write the layer + DB-isolation rules**

Create `src/test/arch/layers.arch.test.ts`:

```ts
import { test } from "bun:test";
import { projectFiles } from "archunit";
import { expectNoViolations } from "./_helpers";

// L1 — schema is the lowest layer: it must not import service/controller/route.
test("L1: *.schema.ts must not depend on service/controller/route", async () => {
    for (const target of ["*.service.ts", "*.controller.ts", "*.route.ts"]) {
        await expectNoViolations(
            projectFiles()
                .withName("*.schema.ts")
                .shouldNot()
                .dependOnFiles()
                .withName(target),
        );
    }
});

// L2 — service sits below controller/route.
test("L2: *.service.ts must not depend on controller/route", async () => {
    for (const target of ["*.controller.ts", "*.route.ts"]) {
        await expectNoViolations(
            projectFiles()
                .withName("*.service.ts")
                .shouldNot()
                .dependOnFiles()
                .withName(target),
        );
    }
});

// L3 — controller sits below route.
test("L3: *.controller.ts must not depend on route", async () => {
    await expectNoViolations(
        projectFiles()
            .withName("*.controller.ts")
            .shouldNot()
            .dependOnFiles()
            .withName("*.route.ts"),
    );
});

// D1 — only service (and workers) touch the DB. Controller/route/schema must
// not import the local prisma module src/config/prisma.ts.
test("D1: controller/route/schema must not import config/prisma.ts", async () => {
    for (const layer of ["*.controller.ts", "*.route.ts", "*.schema.ts"]) {
        await expectNoViolations(
            projectFiles()
                .withName(layer)
                .shouldNot()
                .dependOnFiles()
                .inPath("**/config/prisma.ts"),
        );
    }
});
```

- [ ] **Step 2: Run — expect PASS on the (clean) codebase**

Run: `NODE_ENV=test bun test src/test/arch/layers.arch.test.ts`
Expected: `4 pass 0 fail`.

- [ ] **Step 3: Negative control — prove a rule actually bites**

Temporarily change the L3 target from `"*.route.ts"` to `"*.service.ts"` (controllers DO import services), then run:

Run: `NODE_ENV=test bun test src/test/arch/layers.arch.test.ts`
Expected: L3 FAILS with violations listing `*.controller.ts -> *.service.ts` edges. This proves the engine reads real imports.

- [ ] **Step 4: Revert the negative control**

Change L3 target back to `"*.route.ts"`. Run again:
Run: `NODE_ENV=test bun test src/test/arch/layers.arch.test.ts`
Expected: `4 pass 0 fail`.

- [ ] **Step 5: Commit**

```bash
rtk git add src/test/arch/layers.arch.test.ts
rtk git commit -m "test(arch): enforce layer direction + DB-isolation (L1-L3, D1)"
```

---

### Task 3: Dependency rules — lib-agnostic + no-cycles (B1, C1, C2)

**Files:**
- Create: `src/test/arch/dependencies.arch.test.ts`

**Interfaces:**
- Consumes: `expectNoViolations`, `projectFiles`.

- [ ] **Step 1: Write the dependency rules**

Create `src/test/arch/dependencies.arch.test.ts`:

```ts
import { test } from "bun:test";
import { projectFiles } from "archunit";
import { expectNoViolations } from "./_helpers";

// B1 — lib must stay business-agnostic: src/lib/** must not import src/modules/**.
test("B1: src/lib/** must not depend on src/modules/**", async () => {
    await expectNoViolations(
        projectFiles()
            .inFolder("src/lib/**")
            .shouldNot()
            .dependOnFiles()
            .inFolder("src/modules/**"),
    );
});

// C1 — feature modules must be acyclic.
test("C1: src/modules/** has no import cycles", async () => {
    await expectNoViolations(
        projectFiles().inFolder("src/modules/**").should().haveNoCycles(),
    );
});

// C2 — reusable libs must be acyclic.
test("C2: src/lib/** has no import cycles", async () => {
    await expectNoViolations(
        projectFiles().inFolder("src/lib/**").should().haveNoCycles(),
    );
});
```

- [ ] **Step 2: Run — expect PASS**

Run: `NODE_ENV=test bun test src/test/arch/dependencies.arch.test.ts`
Expected: `3 pass 0 fail`.

If B1 FAILS, a lib file imports a module — this is a real SOP violation. Fix the offending import (move business logic into a service) OR, if it is a justified infra exception, add `{ except: { inPath: "<path>" } }` to the `inFolder("src/lib/**", ...)` selector with a comment explaining why. Re-run until green.

- [ ] **Step 3: Commit**

```bash
rtk git add src/test/arch/dependencies.arch.test.ts
rtk git commit -m "test(arch): enforce lib-agnostic + acyclic modules/lib (B1, C1, C2)"
```

---

### Task 4: Naming rules — canonical suffixes + no repository layer (N1, N2)

**Files:**
- Create: `src/test/arch/naming.arch.test.ts`

**Interfaces:**
- Consumes: `expectNoViolations`, `projectFiles`, `Bun.Glob`.

- [ ] **Step 1: Write the naming rules**

Create `src/test/arch/naming.arch.test.ts`:

```ts
import { test, expect } from "bun:test";
import { projectFiles } from "archunit";
import { expectNoViolations } from "./_helpers";

// N1 — every file under src/modules/** uses an approved suffix. This catches
// typos (user.serivce.ts) and rogue layers (user.repository.ts) in one rule.
// Allowed: schema/service/controller/route/routes/shared/utils/worker.
const ALLOWED_SUFFIX =
    /\.(schema|service|controller|route|routes|shared|utils|worker)\.ts$/;

test("N1: files in src/modules/** use an approved suffix", async () => {
    await expectNoViolations(
        projectFiles()
            .inFolder("src/modules/**")
            .should()
            .haveName(ALLOWED_SUFFIX),
    );
});

// N2 — the four canonical layer suffixes only live under src/modules/**
// (no stray service/controller/schema/route files in lib/config/middleware).
test("N2: canonical layer files reside only under src/modules/**", async () => {
    for (const suffix of [
        "*.service.ts",
        "*.controller.ts",
        "*.schema.ts",
        "*.route.ts",
    ]) {
        await expectNoViolations(
            projectFiles().withName(suffix).should().beInFolder("src/modules/**"),
        );
    }
});

// N2b — no separate repository layer (repositories-rule: services double as the
// repository). Filesystem check covers both `*.repository.ts` files and any
// `repositories/` folder, which archunit naming alone cannot assert on folders.
test("N2b: no repository layer (no *.repository.ts, no repositories/ dir)", async () => {
    const offenders: string[] = [];
    const glob = new Bun.Glob("src/modules/**/*.ts");
    for await (const path of glob.scan(".")) {
        if (path.endsWith(".repository.ts") || path.includes("/repositories/")) {
            offenders.push(path);
        }
    }
    expect(offenders).toEqual([]);
});
```

- [ ] **Step 2: Run — expect PASS**

Run: `NODE_ENV=test bun test src/test/arch/naming.arch.test.ts`
Expected: `3 pass 0 fail`.

If N1 FAILS, the reported file has a non-approved suffix. Either rename it to a canonical suffix, or (if it is a legitimate new category agreed with the team) add the suffix to `ALLOWED_SUFFIX` in this file.

- [ ] **Step 3: Commit**

```bash
rtk git add src/test/arch/naming.arch.test.ts
rtk git commit -m "test(arch): enforce module file naming + no repository layer (N1, N2)"
```

---

### Task 5: Cross-feature isolation — report-only (S1)

**Files:**
- Create: `src/test/arch/slices.arch.test.ts`

**Interfaces:**
- Consumes: `Bun.Glob`, `Bun.file`.

**Why report-only:** nested sub-features (`me/address`, `master/exchange-rate`) and shared `lib` access make a hard cross-feature assertion prone to false positives. Phase 1 only *reports* cross-feature service→service imports; promotion to a failing assertion is a documented follow-up after the report is reviewed (Task 6 / future).

- [ ] **Step 1: Write the report-only check**

Create `src/test/arch/slices.arch.test.ts`:

```ts
import { test, expect } from "bun:test";

// S1 (report-only): list service files that import another top-level feature's
// files. A top-level feature = first path segment under modules/application/.
// This logs candidates without failing; it always passes so it never blocks CI
// while the boundary is still being validated.
test("S1: report cross-feature service imports (non-failing)", async () => {
    const featureOf = (path: string): string | null => {
        const m = path.match(/src\/modules\/application\/([^/]+)\//);
        return m ? m[1]! : null;
    };

    const crossImports: string[] = [];
    const glob = new Bun.Glob("src/modules/application/**/*.service.ts");
    for await (const path of glob.scan(".")) {
        const ownFeature = featureOf(path);
        if (!ownFeature) continue;
        const content = await Bun.file(path).text();
        const importRe = /from\s+["'](\.[^"']+)["']/g;
        for (const match of content.matchAll(importRe)) {
            const spec = match[1]!;
            // Resolve only the feature segment if the import reaches into
            // modules/application/<otherFeature>/...
            const reaches = spec.match(/modules\/application\/([^/]+)\//);
            if (reaches && reaches[1] !== ownFeature) {
                crossImports.push(`${path} -> ${spec}`);
            }
        }
    }

    if (crossImports.length > 0) {
        console.log(
            `[S1] ${crossImports.length} cross-feature service import(s):\n  ` +
                crossImports.join("\n  "),
        );
    }
    // Report-only: never fail. Promote to `expect(crossImports).toEqual([])`
    // once the report is confirmed clean (see plan Task 6).
    expect(true).toBe(true);
});
```

- [ ] **Step 2: Run — expect PASS, read the log**

Run: `NODE_ENV=test bun test src/test/arch/slices.arch.test.ts`
Expected: `1 pass`. Note any `[S1]` log lines for the Task 6 decision.

- [ ] **Step 3: Commit**

```bash
rtk git add src/test/arch/slices.arch.test.ts
rtk git commit -m "test(arch): report cross-feature service imports (S1, report-only)"
```

---

### Task 6: Phase 1 docs + full suite green

**Files:**
- Create: `docs/conventions/architecture-tests.md`

- [ ] **Step 1: Run the whole arch suite**

Run: `NODE_ENV=test bun test src/test/arch/`
Expected: all tests pass. If S1 reported zero cross-feature imports, optionally promote S1 (Task 5) to a failing assertion now and re-run.

- [ ] **Step 2: Write the rule→SOP map doc**

Create `docs/conventions/architecture-tests.md`:

```markdown
# Architecture Tests

Structural SOPs enforced automatically. Run: `bun test src/test/arch/`.

## Split

- **Structural** (this suite, ArchUnitTS): import direction, cycles, naming,
  file location, DB-isolation. Cannot inspect function bodies.
- **Semantic** (R002–R007, `bun run check:conventions`): see
  `scripts/check-conventions.ts`.

## Rules

| ID | Rule | SOP source |
|----|------|------------|
| L1 | schema must not import service/controller/route | architecture-rule.md |
| L2 | service must not import controller/route | architecture-rule.md |
| L3 | controller must not import route | architecture-rule.md |
| D1 | controller/route/schema must not import config/prisma.ts | backend-service, repositories-rule.md |
| B1 | src/lib/** must not import src/modules/** | architecture-rule.md (libs business-agnostic) |
| C1 | src/modules/** acyclic | general |
| C2 | src/lib/** acyclic | general |
| N1 | module files use approved suffix | backend-dev-flow |
| N2 | canonical layer files only in src/modules/**; no repository layer | repositories-rule.md |
| S1 | cross-feature service imports (report-only) | backend-dev-flow |

## Adding an exception

Add `{ except: { inPath: "<path>" } }` to the rule's selector and a comment
explaining the justification. Exceptions are reviewed like code.

## Known limits (need ESLint/ts-morph, not archunit)

- "service must not import `hono` Context" — external import; not checkable here.
- "only service imports `@prisma/client`" — external import; D1 covers the
  local `config/prisma.ts` proxy instead.
```

- [ ] **Step 3: Commit**

```bash
rtk git add docs/conventions/architecture-tests.md
rtk git commit -m "docs(arch): document Phase 1 rule -> SOP map and exception process"
```

---

# PHASE 2 — ts-morph semantic linter (R002–R007)

### Task 7: Linter scaffold + R006 (route default export) end-to-end

**Files:**
- Create: `scripts/conventions/_shared.ts`
- Create: `scripts/conventions/r006-route-default-export.ts`
- Create: `scripts/conventions/index.ts`
- Modify: `scripts/check-conventions.ts` (replace stub)
- Test: `src/test/conventions/r006.test.ts`

**Interfaces:**
- Produces:
  - `Severity = "error" | "warn"`
  - `interface Violation { rule: string; severity: Severity; file: string; line: number; message: string }`
  - `interface ConventionRule { id: string; severity: Severity; check: (project: Project) => Violation[] }`
  - `routeFiles/serviceFiles/controllerFiles/schemaFiles(project: Project): SourceFile[]`
  - `exportedArrowFns(sf: SourceFile): { name: string; node: Node }[]`
  - `violation(rule, severity, node, message): Violation`
  - `rules: ConventionRule[]` (the registry in `index.ts`)

- [ ] **Step 1: Install ts-morph**

Run: `bun add -d ts-morph`
Expected: `installed ts-morph@...`.

- [ ] **Step 2: Write shared types + helpers**

Create `scripts/conventions/_shared.ts`:

```ts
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

const bySuffix = (project: Project, suffix: string): SourceFile[] =>
    project
        .getSourceFiles()
        .filter(
            (sf) =>
                sf.getFilePath().endsWith(suffix) &&
                sf.getFilePath().includes("/src/modules/"),
        );

export const serviceFiles = (p: Project): SourceFile[] => bySuffix(p, ".service.ts");
export const controllerFiles = (p: Project): SourceFile[] =>
    bySuffix(p, ".controller.ts");
export const schemaFiles = (p: Project): SourceFile[] => bySuffix(p, ".schema.ts");
export const routeFiles = (p: Project): SourceFile[] => bySuffix(p, ".route.ts");

export interface ExportedFn {
    name: string;
    node: Node;
}

/** Exported `export const x = async (...) => {...}` arrow functions. */
export const exportedArrowFns = (sf: SourceFile): ExportedFn[] =>
    sf
        .getVariableDeclarations()
        .filter(
            (d) =>
                d.isExported() &&
                d.getInitializerIfKind(SyntaxKind.ArrowFunction) !== undefined,
        )
        .map((d) => ({ name: d.getName(), node: d.getInitializerOrThrow() }));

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

- [ ] **Step 3: Write R006**

Create `scripts/conventions/r006-route-default-export.ts`:

```ts
import { type ConventionRule, routeFiles, violation } from "./_shared";

// R006 — every *.route.ts default-exports its Hono instance.
export const r006: ConventionRule = {
    id: "R006",
    severity: "error",
    check: (project) =>
        routeFiles(project)
            .filter((sf) => sf.getDefaultExportSymbol() === undefined)
            .map((sf) =>
                violation(
                    "R006",
                    "error",
                    sf.getStatements()[0] ?? sf.getChildAtIndex(0),
                    "Route file wajib `export default` instance Hono",
                ),
            ),
};
```

- [ ] **Step 4: Write the rule registry**

Create `scripts/conventions/index.ts`:

```ts
import { type ConventionRule } from "./_shared";
import { r006 } from "./r006-route-default-export";

export const rules: ConventionRule[] = [r006];
export type { ConventionRule, Violation, Severity } from "./_shared";
```

- [ ] **Step 5: Write the orchestrator CLI**

Replace `scripts/check-conventions.ts` entirely:

```ts
#!/usr/bin/env bun
import { Project } from "ts-morph";
import { rules } from "./conventions";
import type { Violation } from "./conventions";

// Parse `--rule R002 --rule R004`; no flag => run all rules.
const parseSelected = (argv: string[]): Set<string> => {
    const selected = new Set<string>();
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === "--rule" && argv[i + 1]) selected.add(argv[++i]!);
    }
    return selected;
};

const main = (): void => {
    const selected = parseSelected(process.argv.slice(2));
    const active =
        selected.size === 0 ? rules : rules.filter((r) => selected.has(r.id));

    if (active.length === 0) {
        console.error(`No rules matched: ${[...selected].join(", ")}`);
        process.exit(2);
    }

    const project = new Project({ tsConfigFilePath: "tsconfig.json" });
    project.addSourceFilesAtPaths("src/modules/**/*.ts");

    const all: Violation[] = active.flatMap((r) => r.check(project));
    all.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);

    for (const v of all) {
        console.log(`${v.file}:${v.line}: [${v.rule}] ${v.message} (${v.severity})`);
    }

    const errors = all.filter((v) => v.severity === "error");
    console.log(`\n${errors.length} error, ${all.length - errors.length} warn`);
    process.exit(errors.length > 0 ? 1 : 0);
};

main();
```

- [ ] **Step 6: Write R006 unit test (in-memory, no fixtures on disk)**

Create `src/test/conventions/r006.test.ts`:

```ts
import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r006 } from "../../../scripts/conventions/r006-route-default-export";

const projectWith = (path: string, code: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile(path, code);
    return p;
};

test("R006: passes when route has a default export", () => {
    const p = projectWith(
        "src/modules/application/user/user.route.ts",
        `const userRoute = {};\nexport default userRoute;`,
    );
    expect(r006.check(p)).toEqual([]);
});

test("R006: flags route file without a default export", () => {
    const p = projectWith(
        "src/modules/application/user/user.route.ts",
        `export const userRoute = {};`,
    );
    const v = r006.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.rule).toBe("R006");
});
```

- [ ] **Step 7: Run unit test + CLI smoke**

Run: `NODE_ENV=test bun test src/test/conventions/r006.test.ts`
Expected: `2 pass`.

Run: `bun run check:conventions --rule R006`
Expected: prints `0 error, 0 warn` and exits 0 (real route files have default exports).

- [ ] **Step 8: Commit**

```bash
rtk git add scripts/check-conventions.ts scripts/conventions/ src/test/conventions/r006.test.ts package.json bun.lock
rtk git commit -m "feat(conventions): scaffold ts-morph linter + R006 route default export"
```

---

### Task 8: R005 — schema/DTO pairing + no derived exports

**Files:**
- Create: `scripts/conventions/r005-schema-dto.ts`
- Modify: `scripts/conventions/index.ts` (register `r005`)
- Test: `src/test/conventions/r005.test.ts`

**Interfaces:**
- Consumes: `schemaFiles`, `violation`, `ConventionRule` from `_shared`.
- Produces: `r005: ConventionRule`.

- [ ] **Step 1: Write R005**

Create `scripts/conventions/r005-schema-dto.ts`:

```ts
import {
    type ConventionRule,
    type Violation,
    schemaFiles,
    violation,
} from "./_shared";

// R005 — every exported `XSchema` const has a matching exported `XDTO` type,
// and no derived RequestCreate*/RequestUpdate* variants are exported (IRON LAW).
export const r005: ConventionRule = {
    id: "R005",
    severity: "error",
    check: (project) => {
        const violations: Violation[] = [];
        for (const sf of schemaFiles(project)) {
            const exportedConsts = sf
                .getVariableDeclarations()
                .filter((d) => d.isExported());
            const dtoNames = new Set(
                sf
                    .getTypeAliases()
                    .filter((t) => t.isExported())
                    .map((t) => t.getName()),
            );

            for (const decl of exportedConsts) {
                const name = decl.getName();
                if (/^(RequestCreate|RequestUpdate)/.test(name)) {
                    violations.push(
                        violation(
                            "R005",
                            "error",
                            decl,
                            `Dilarang ekspor varian derived '${name}' (IRON LAW: consumer pakai .partial()/.pick())`,
                        ),
                    );
                    continue;
                }
                if (name.endsWith("Schema")) {
                    const dto = name.replace(/Schema$/, "DTO");
                    if (!dtoNames.has(dto)) {
                        violations.push(
                            violation(
                                "R005",
                                "error",
                                decl,
                                `Schema '${name}' wajib punya 'export type ${dto} = z.input<typeof ${name}>'`,
                            ),
                        );
                    }
                }
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register R005**

Edit `scripts/conventions/index.ts`:

```ts
import { type ConventionRule } from "./_shared";
import { r005 } from "./r005-schema-dto";
import { r006 } from "./r006-route-default-export";

export const rules: ConventionRule[] = [r005, r006];
export type { ConventionRule, Violation, Severity } from "./_shared";
```

- [ ] **Step 3: Write R005 unit test**

Create `src/test/conventions/r005.test.ts`:

```ts
import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r005 } from "../../../scripts/conventions/r005-schema-dto";

const schema = (code: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile("src/modules/application/user/user.schema.ts", code);
    return p;
};

test("R005: passes when every Schema has a DTO", () => {
    const p = schema(
        `import { z } from "zod";
         export const RequestUserSchema = z.object({});
         export type RequestUserDTO = z.input<typeof RequestUserSchema>;`,
    );
    expect(r005.check(p)).toEqual([]);
});

test("R005: flags a Schema missing its DTO", () => {
    const p = schema(`export const QueryUserSchema = {} as const;`);
    const v = r005.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("QueryUserDTO");
});

test("R005: flags a derived RequestUpdate* export", () => {
    const p = schema(
        `export const RequestUpdateUserSchema = {} as const;
         export type RequestUpdateUserDTO = unknown;`,
    );
    const v = r005.check(p);
    expect(v.some((x) => x.message.includes("IRON LAW"))).toBe(true);
});
```

- [ ] **Step 4: Run + verify**

Run: `NODE_ENV=test bun test src/test/conventions/r005.test.ts`
Expected: `3 pass`.

Run: `bun run check:conventions --rule R005`
Expected: `0 error` (codebase already follows the IRON LAW). If it reports a violation, fix the schema file per the message.

- [ ] **Step 5: Commit**

```bash
rtk git add scripts/conventions/r005-schema-dto.ts scripts/conventions/index.ts src/test/conventions/r005.test.ts
rtk git commit -m "feat(conventions): add R005 schema/DTO pairing + IRON LAW check"
```

---

### Task 9: R004 — handlers use ApiResponse, not c.json

**Files:**
- Create: `scripts/conventions/r004-api-response.ts`
- Modify: `scripts/conventions/index.ts`
- Test: `src/test/conventions/r004.test.ts`

**Interfaces:**
- Consumes: `controllerFiles`, `violation`, `ConventionRule`, `SyntaxKind` (ts-morph).
- Produces: `r004: ConventionRule`.

- [ ] **Step 1: Write R004**

Create `scripts/conventions/r004-api-response.ts`:

```ts
import { SyntaxKind } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    controllerFiles,
    violation,
} from "./_shared";

// R004 — controllers must return via ApiResponse.sendSuccess, never raw c.json().
export const r004: ConventionRule = {
    id: "R004",
    severity: "error",
    check: (project) => {
        const violations: Violation[] = [];
        for (const sf of controllerFiles(project)) {
            sf.forEachDescendant((node) => {
                const call = node.asKind(SyntaxKind.CallExpression);
                if (!call) return;
                const pae = call
                    .getExpression()
                    .asKind(SyntaxKind.PropertyAccessExpression);
                if (!pae) return;
                if (pae.getName() === "json" && pae.getExpression().getText() === "c") {
                    violations.push(
                        violation(
                            "R004",
                            "error",
                            call,
                            "Gunakan ApiResponse.sendSuccess(c, data, status), bukan c.json(...)",
                        ),
                    );
                }
            });
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register R004**

Edit `scripts/conventions/index.ts` to import `r004` and add it to the `rules` array (place before `r005`):

```ts
import { r004 } from "./r004-api-response";
// ...
export const rules: ConventionRule[] = [r004, r005, r006];
```

- [ ] **Step 3: Write R004 unit test**

Create `src/test/conventions/r004.test.ts`:

```ts
import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r004 } from "../../../scripts/conventions/r004-api-response";

const controller = (code: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile("src/modules/application/user/user.controller.ts", code);
    return p;
};

test("R004: passes when handler uses ApiResponse.sendSuccess", () => {
    const p = controller(
        `export const h = async (c: any) => ApiResponse.sendSuccess(c, {}, 200);`,
    );
    expect(r004.check(p)).toEqual([]);
});

test("R004: flags raw c.json(...)", () => {
    const p = controller(`export const h = async (c: any) => c.json({ ok: true });`);
    const v = r004.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.rule).toBe("R004");
});
```

- [ ] **Step 4: Run + verify**

Run: `NODE_ENV=test bun test src/test/conventions/r004.test.ts`
Expected: `2 pass`.

Run: `bun run check:conventions --rule R004`
Expected: `0 error`. Fix any reported controller if not.

- [ ] **Step 5: Commit**

```bash
rtk git add scripts/conventions/r004-api-response.ts scripts/conventions/index.ts src/test/conventions/r004.test.ts
rtk git commit -m "feat(conventions): add R004 ApiResponse-not-c.json check"
```

---

### Task 10: R002 — mutation handlers call logActivity

**Files:**
- Create: `scripts/conventions/r002-log-activity.ts`
- Modify: `scripts/conventions/index.ts`
- Test: `src/test/conventions/r002.test.ts`

**Interfaces:**
- Consumes: `routeFiles`, `controllerFiles`, `exportedArrowFns`, `violation`, `ConventionRule`, `SyntaxKind`.
- Produces: `r002: ConventionRule`.

- [ ] **Step 1: Write R002**

Create `scripts/conventions/r002-log-activity.ts`:

```ts
import { SyntaxKind, type Project } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    controllerFiles,
    exportedArrowFns,
    routeFiles,
    violation,
} from "./_shared";

const MUTATION_VERBS = new Set(["post", "put", "patch", "delete"]);

// Collect handler identifiers registered under a mutating HTTP verb in routes,
// e.g. `userRoute.post("/", validate(...), createHandler)` => "createHandler".
const mutationHandlerNames = (project: Project): Set<string> => {
    const names = new Set<string>();
    for (const sf of routeFiles(project)) {
        sf.forEachDescendant((node) => {
            const call = node.asKind(SyntaxKind.CallExpression);
            if (!call) return;
            const pae = call
                .getExpression()
                .asKind(SyntaxKind.PropertyAccessExpression);
            if (!pae || !MUTATION_VERBS.has(pae.getName())) return;
            const args = call.getArguments();
            const last = args[args.length - 1];
            if (last && last.getKind() === SyntaxKind.Identifier) {
                names.add(last.getText());
            }
        });
    }
    return names;
};

const callsLogActivity = (fnNode: import("ts-morph").Node): boolean => {
    let found = false;
    fnNode.forEachDescendant((n) => {
        const call = n.asKind(SyntaxKind.CallExpression);
        if (!call) return;
        const name = call.getExpression().getText();
        if (name === "logActivity" || name === "logActivityFor") found = true;
    });
    return found;
};

// R002 — every controller handler registered under POST/PUT/PATCH/DELETE must
// call logActivity (or logActivityFor) in its body.
export const r002: ConventionRule = {
    id: "R002",
    severity: "error",
    check: (project) => {
        const mutators = mutationHandlerNames(project);
        const violations: Violation[] = [];
        for (const sf of controllerFiles(project)) {
            for (const fn of exportedArrowFns(sf)) {
                if (!mutators.has(fn.name)) continue;
                if (!callsLogActivity(fn.node)) {
                    violations.push(
                        violation(
                            "R002",
                            "error",
                            fn.node,
                            `Handler mutasi '${fn.name}' wajib panggil logActivity sebelum return`,
                        ),
                    );
                }
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register R002**

Edit `scripts/conventions/index.ts` to import `r002` and prepend it to `rules`:

```ts
import { r002 } from "./r002-log-activity";
// ...
export const rules: ConventionRule[] = [r002, r004, r005, r006];
```

- [ ] **Step 3: Write R002 unit test**

Create `src/test/conventions/r002.test.ts`:

```ts
import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r002 } from "../../../scripts/conventions/r002-log-activity";

const withFiles = (route: string, controller: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile("src/modules/application/user/user.route.ts", route);
    p.createSourceFile("src/modules/application/user/user.controller.ts", controller);
    return p;
};

const ROUTE = `const r: any = {};
r.post("/", createHandler);
r.get("/", listHandler);`;

test("R002: passes when mutation handler calls logActivity", () => {
    const p = withFiles(
        ROUTE,
        `export const createHandler = async (c: any) => {
            await svc.create();
            await logActivity(c, "CREATE", "x");
            return ApiResponse.sendSuccess(c, {}, 201);
        };
        export const listHandler = async (c: any) => ApiResponse.sendSuccess(c, []);`,
    );
    expect(r002.check(p)).toEqual([]);
});

test("R002: flags mutation handler missing logActivity", () => {
    const p = withFiles(
        ROUTE,
        `export const createHandler = async (c: any) =>
            ApiResponse.sendSuccess(c, {}, 201);
        export const listHandler = async (c: any) => ApiResponse.sendSuccess(c, []);`,
    );
    const v = r002.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("createHandler");
});

test("R002: ignores GET handlers", () => {
    const p = withFiles(
        ROUTE,
        `export const createHandler = async (c: any) => {
            await logActivity(c, "CREATE", "x");
            return ApiResponse.sendSuccess(c, {}, 201);
        };
        export const listHandler = async (c: any) => ApiResponse.sendSuccess(c, []);`,
    );
    // listHandler is GET and has no logActivity — must NOT be flagged.
    expect(r002.check(p)).toEqual([]);
});
```

- [ ] **Step 4: Run + verify**

Run: `NODE_ENV=test bun test src/test/conventions/r002.test.ts`
Expected: `3 pass`.

Run: `bun run check:conventions --rule R002`
Expected: `0 error` if all mutation handlers already log. If any are reported, that is a real SOP gap — fix the handler (add `logActivity`) before continuing.

- [ ] **Step 5: Commit**

```bash
rtk git add scripts/conventions/r002-log-activity.ts scripts/conventions/index.ts src/test/conventions/r002.test.ts
rtk git commit -m "feat(conventions): add R002 mutation-handler logActivity check"
```

---

### Task 11: R003 — ≥2 mutations require $transaction

**Files:**
- Create: `scripts/conventions/r003-transaction.ts`
- Modify: `scripts/conventions/index.ts`
- Test: `src/test/conventions/r003.test.ts`

**Interfaces:**
- Consumes: `serviceFiles`, `exportedArrowFns`, `violation`, `ConventionRule`, `SyntaxKind`.
- Produces: `r003: ConventionRule`.

- [ ] **Step 1: Write R003**

Create `scripts/conventions/r003-transaction.ts`:

```ts
import { SyntaxKind } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    exportedArrowFns,
    serviceFiles,
    violation,
} from "./_shared";

const MUTATIONS = new Set([
    "create",
    "update",
    "delete",
    "upsert",
    "createMany",
    "updateMany",
    "deleteMany",
]);

// Heuristic: within one exported service function, count Prisma mutation calls
// whose receiver chain starts with `prisma` or `tx`. If >=2 and the function
// never calls `$transaction`, flag it.
export const r003: ConventionRule = {
    id: "R003",
    severity: "error",
    check: (project) => {
        const violations: Violation[] = [];
        for (const sf of serviceFiles(project)) {
            for (const fn of exportedArrowFns(sf)) {
                let mutations = 0;
                let hasTransaction = false;
                fn.node.forEachDescendant((n) => {
                    const call = n.asKind(SyntaxKind.CallExpression);
                    if (!call) return;
                    const pae = call
                        .getExpression()
                        .asKind(SyntaxKind.PropertyAccessExpression);
                    if (!pae) return;
                    const method = pae.getName();
                    if (method === "$transaction") {
                        hasTransaction = true;
                        return;
                    }
                    const receiver = pae.getExpression().getText();
                    if (MUTATIONS.has(method) && /^(prisma|tx)\b/.test(receiver)) {
                        mutations += 1;
                    }
                });
                if (mutations >= 2 && !hasTransaction) {
                    violations.push(
                        violation(
                            "R003",
                            "error",
                            fn.node,
                            `Service '${fn.name}' punya ${mutations} mutasi tanpa prisma.$transaction (atomicity)`,
                        ),
                    );
                }
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register R003**

Edit `scripts/conventions/index.ts` to import `r003` and add after `r002`:

```ts
import { r003 } from "./r003-transaction";
// ...
export const rules: ConventionRule[] = [r002, r003, r004, r005, r006];
```

- [ ] **Step 3: Write R003 unit test**

Create `src/test/conventions/r003.test.ts`:

```ts
import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r003 } from "../../../scripts/conventions/r003-transaction";

const service = (code: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile("src/modules/application/order/order.service.ts", code);
    return p;
};

test("R003: passes for a single mutation", () => {
    const p = service(
        `export const create = async (data: any) => prisma.order.create({ data });`,
    );
    expect(r003.check(p)).toEqual([]);
});

test("R003: flags two unwrapped mutations", () => {
    const p = service(
        `export const create = async (data: any) => {
            await prisma.order.create({ data });
            await prisma.stockMovement.create({ data });
        };`,
    );
    const v = r003.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.rule).toBe("R003");
});

test("R003: passes when two mutations are inside $transaction", () => {
    const p = service(
        `export const create = async (data: any) =>
            prisma.$transaction(async (tx: any) => {
                await tx.order.create({ data });
                await tx.stockMovement.create({ data });
            });`,
    );
    expect(r003.check(p)).toEqual([]);
});
```

- [ ] **Step 4: Run + verify**

Run: `NODE_ENV=test bun test src/test/conventions/r003.test.ts`
Expected: `3 pass`.

Run: `bun run check:conventions --rule R003`
Expected: `0 error`. A real hit means a service does multiple mutations without a transaction — wrap them per `backend-service` §D.3 before continuing.

- [ ] **Step 5: Commit**

```bash
rtk git add scripts/conventions/r003-transaction.ts scripts/conventions/index.ts src/test/conventions/r003.test.ts
rtk git commit -m "feat(conventions): add R003 multi-mutation transaction check"
```

---

### Task 12: R007 — single-record mutation needs try/catch (warn)

**Files:**
- Create: `scripts/conventions/r007-single-mutation-catch.ts`
- Modify: `scripts/conventions/index.ts`
- Test: `src/test/conventions/r007.test.ts`

**Interfaces:**
- Consumes: `serviceFiles`, `exportedArrowFns`, `violation`, `ConventionRule`, `SyntaxKind`.
- Produces: `r007: ConventionRule` (severity `"warn"`).

- [ ] **Step 1: Write R007**

Create `scripts/conventions/r007-single-mutation-catch.ts`:

```ts
import { SyntaxKind } from "ts-morph";
import {
    type ConventionRule,
    type Violation,
    exportedArrowFns,
    serviceFiles,
    violation,
} from "./_shared";

const SINGLE_RECORD = new Set(["update", "delete", "upsert"]);

// R007 (warn) — a single-record update/delete/upsert on prisma/tx that is not
// inside a try/catch is likely missing P2025/P2002 mapping.
export const r007: ConventionRule = {
    id: "R007",
    severity: "warn",
    check: (project) => {
        const violations: Violation[] = [];
        for (const sf of serviceFiles(project)) {
            for (const fn of exportedArrowFns(sf)) {
                fn.node.forEachDescendant((n) => {
                    const call = n.asKind(SyntaxKind.CallExpression);
                    if (!call) return;
                    const pae = call
                        .getExpression()
                        .asKind(SyntaxKind.PropertyAccessExpression);
                    if (!pae || !SINGLE_RECORD.has(pae.getName())) return;
                    if (!/^(prisma|tx)\b/.test(pae.getExpression().getText())) return;
                    const inTry = call.getFirstAncestorByKind(SyntaxKind.TryStatement);
                    if (!inTry) {
                        violations.push(
                            violation(
                                "R007",
                                "warn",
                                call,
                                `'${pae.getName()}' tanpa try/catch — petakan P2025/P2002 via prisma-errors.ts`,
                            ),
                        );
                    }
                });
            }
        }
        return violations;
    },
};
```

- [ ] **Step 2: Register R007**

Edit `scripts/conventions/index.ts` to import `r007` and append:

```ts
import { r007 } from "./r007-single-mutation-catch";
// ...
export const rules: ConventionRule[] = [r002, r003, r004, r005, r006, r007];
```

- [ ] **Step 3: Write R007 unit test**

Create `src/test/conventions/r007.test.ts`:

```ts
import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r007 } from "../../../scripts/conventions/r007-single-mutation-catch";

const service = (code: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile("src/modules/application/user/user.service.ts", code);
    return p;
};

test("R007: warns on update without try/catch", () => {
    const p = service(
        `export const update = async (id: number, data: any) =>
            prisma.user.update({ where: { id }, data });`,
    );
    const v = r007.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.severity).toBe("warn");
});

test("R007: passes when update is wrapped in try/catch", () => {
    const p = service(
        `export const update = async (id: number, data: any) => {
            try {
                return await prisma.user.update({ where: { id }, data });
            } catch (e) {
                throw e;
            }
        };`,
    );
    expect(r007.check(p)).toEqual([]);
});
```

- [ ] **Step 4: Run + verify**

Run: `NODE_ENV=test bun test src/test/conventions/r007.test.ts`
Expected: `2 pass`.

Run: `bun run check:conventions --rule R007`
Expected: prints any `warn` lines but exits 0 (warn never fails the build).

- [ ] **Step 5: Commit**

```bash
rtk git add scripts/conventions/r007-single-mutation-catch.ts scripts/conventions/index.ts src/test/conventions/r007.test.ts
rtk git commit -m "feat(conventions): add R007 single-mutation try/catch warning"
```

---

### Task 13: Phase 2 finalize — full run, docs, CI note

**Files:**
- Modify: `docs/conventions/architecture-tests.md` (add Phase 2 section)
- Create: `docs/conventions/check-conventions.md`

- [ ] **Step 1: Run the full linter against the codebase**

Run: `bun run check:conventions`
Expected: `0 error` (warnings allowed). For each `error`: fix the offending file per its rule message, OR if it is a justified exception, document it (there is no inline-ignore mechanism yet — prefer fixing). Re-run until `0 error`.

- [ ] **Step 2: Run all linter unit tests + typecheck**

Run: `NODE_ENV=test bun test src/test/conventions/`
Expected: all pass.

Run: `bunx tsc --noEmit`
Expected: green (linter is fully typed, no `any`).

- [ ] **Step 3: Document the linter**

Create `docs/conventions/check-conventions.md`:

```markdown
# check-conventions (semantic linter)

ts-morph linter for SOP rules that inspect function bodies. Run:

    bun run check:conventions            # all rules
    bun run check:conventions --rule R002

Exit code 1 if any `error`-severity violation; `warn` never fails.

| ID | Severity | Rule |
|----|----------|------|
| R002 | error | mutation handlers (POST/PUT/PATCH/DELETE) must call logActivity |
| R003 | error | >=2 prisma/tx mutations in one service fn require $transaction |
| R004 | error | controllers use ApiResponse.sendSuccess, not c.json |
| R005 | error | each XSchema has XDTO; no RequestCreate*/RequestUpdate* exports |
| R006 | error | *.route.ts has a default export |
| R007 | warn  | single update/delete/upsert needs try/catch (P2025/P2002) |

Each rule lives in `scripts/conventions/<id>-*.ts` and is registered in
`scripts/conventions/index.ts`. Add a rule: create the file, register it, add
a unit test under `src/test/conventions/`.

## CI

Add a step after tests: `bun run check:conventions`. Non-zero exit blocks merge.
```

- [ ] **Step 4: Add Phase 2 cross-link to the arch doc**

In `docs/conventions/architecture-tests.md`, under the `## Split` section's
"Semantic" bullet, confirm it points to `check-conventions.md`. If not, edit the
bullet to read: `see docs/conventions/check-conventions.md`.

- [ ] **Step 5: Commit**

```bash
rtk git add docs/conventions/
rtk git commit -m "docs(conventions): document semantic linter + CI gate"
```

---

## Self-Review notes (for the implementer)

- **Spec coverage:** Phase 1 Tasks 2–5 cover L1–L3/D1/B1/C1/C2/N1/N2/S1. Phase 2 Tasks 7–12 cover R006/R005/R004/R002/R003/R007. Docs in Tasks 6 + 13. Every spec §3/§4 rule maps to a task.
- **Out of archunit scope (spec §3.4):** external-import rules (service⊥hono, only-service-imports-@prisma/client) are intentionally NOT implemented — documented in Task 6 doc.
- **Heuristics:** R003/R007 use receiver-prefix matching (`prisma`/`tx`) and ancestor checks; acceptable for a lint per spec §4. Tighten only if false positives appear.
- **Verification gates:** every task ends with a `bun test`/`check:conventions` run before commit. If a rule surfaces a pre-existing real violation, fix the code (or add a documented archunit `except`) before committing the rule.
```
