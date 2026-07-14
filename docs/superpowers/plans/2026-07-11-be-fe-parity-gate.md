# BE↔FE Parity Gate (SP3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A root `scripts/check-parity.ts` gate that enforces `@erp/shared` enum ↔ Prisma enum value parity (ERROR) and reports FE↔BE module/path mismatches (WARN, flips to ERROR in SP4 via `--strict`).

**Architecture:** Pure logic in `scripts/parity/enum-parity.ts` + `scripts/parity/module-parity.ts` (unit-tested with fixtures, no real-repo dependency). `scripts/check-parity.ts` is a thin CLI: read real files → call the pure functions → print grouped → exit. Wired into root `package.json`, `lefthook.yml`, and CI.

**Tech Stack:** Bun (runs TS directly), `bun test`, zod 4.4.3 (only via importing `@erp/shared/enums`), Prisma schema (text-parsed).

## Global Constraints

- New code only under root `scripts/` — **no changes** under `apps/api/src/modules/**`, `apps/web/src/**`, or the existing `check:conventions`/`check:arch` engines.
- **enum-parity = ERROR** (exit 1 on mismatch); **module-parity = WARN** (exit 0) unless `--strict`. `--strict` is OFF in SP3.
- Pure functions take parsed inputs (testable with fixtures); only the CLI touches the real filesystem.
- Enum pairing is by **normalized name** `n.replace(/_/g,"").toUpperCase()`; only paired enums are compared, unpaired are skipped (never errored).
- On current `main`, enum-parity must be **0 error**; module-parity must emit **≥9 orphan warnings** and exit 0.
- Work on `feature/be-fe-parity-gate`; commit trailer `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Explicit git staging.

---

## File Structure

**Created:**
- `scripts/parity/enum-parity.ts` — `normalizeName`, `parsePrismaEnums`, `checkEnumParity` (+ types).
- `scripts/parity/module-parity.ts` — `discoverBEModules`, `discoverFEEntries`, `checkModuleParity` (+ types).
- `scripts/check-parity.ts` — CLI (reads real files, prints, exits).
- `scripts/__tests__/enum-parity.test.ts`, `scripts/__tests__/module-parity.test.ts`, `scripts/__tests__/check-parity.integration.test.ts`.
- `scripts/__tests__/fixtures/**` — tiny fake schema/enum/tree files.

**Modified:** `package.json` (root, add `check:parity`), `lefthook.yml` (pre-commit + pre-push jobs), `.github/workflows/sop-gate.yml` (CI step).

---

### Task 1: enum-parity pure logic

**Files:**
- Create: `scripts/parity/enum-parity.ts`
- Test: `scripts/__tests__/enum-parity.test.ts`

**Interfaces:**
- Produces: `normalizeName(n: string): string`; `parsePrismaEnums(schema: string): Map<string, string[]>`; `checkEnumParity(shared: Record<string, readonly string[]>, prisma: Map<string, string[]>): EnumResult` where `EnumResult = { mismatches: EnumMismatch[]; skipped: { name: string; side: "shared" | "prisma" }[] }` and `EnumMismatch = { shared: string; prisma: string; onlyShared: string[]; onlyPrisma: string[] }`.

- [ ] **Step 1: Write the failing test** `scripts/__tests__/enum-parity.test.ts`

```ts
import { test, expect } from "bun:test";
import { normalizeName, parsePrismaEnums, checkEnumParity } from "../parity/enum-parity.ts";

test("normalizeName strips underscores + uppercases", () => {
  expect(normalizeName("FG_STATUS")).toBe("FGSTATUS");
  expect(normalizeName("FGStatus")).toBe("FGSTATUS");
});

test("parsePrismaEnums extracts names + members, ignoring comments/@map", () => {
  const schema = `
enum FGStatus {
  PENDING
  ACTIVE // active token
  FAVOURITE
}
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}`;
  const m = parsePrismaEnums(schema);
  expect(m.get("FGStatus")).toEqual(["PENDING", "ACTIVE", "FAVOURITE"]);
  expect(m.get("WarehouseType")).toEqual(["FINISH_GOODS", "RAW_MATERIAL"]);
});

test("checkEnumParity pairs by normalized name and matches equal sets", () => {
  const shared = { FG_STATUS: ["PENDING", "ACTIVE", "FAVOURITE"] as const };
  const prisma = new Map([["FGStatus", ["FAVOURITE", "PENDING", "ACTIVE"]]]);
  const r = checkEnumParity(shared, prisma);
  expect(r.mismatches).toEqual([]);
});

test("checkEnumParity reports members present on one side only", () => {
  const shared = { STATUS: ["PENDING", "ACTIVE"] as const };
  const prisma = new Map([["STATUS", ["PENDING", "ACTIVE", "DELETE"]]]);
  const r = checkEnumParity(shared, prisma);
  expect(r.mismatches).toHaveLength(1);
  expect(r.mismatches[0]!.onlyPrisma).toEqual(["DELETE"]);
  expect(r.mismatches[0]!.onlyShared).toEqual([]);
});

test("checkEnumParity skips unpaired enums (never errors)", () => {
  const shared = { ROLE: ["STAFF"] as const };            // no Prisma Role
  const prisma = new Map([["LogActivities", ["LOGIN"]]]); // no shared
  const r = checkEnumParity(shared, prisma);
  expect(r.mismatches).toEqual([]);
  expect(r.skipped.map((s) => s.name).sort()).toEqual(["LogActivities", "ROLE"]);
});
```

- [ ] **Step 2: Run — expect FAIL** (module missing)

Run: `bun test scripts/__tests__/enum-parity.test.ts`
Expected: FAIL — cannot resolve `../parity/enum-parity.ts`.

- [ ] **Step 3: Write `scripts/parity/enum-parity.ts`**

```ts
export type EnumMismatch = {
  shared: string;
  prisma: string;
  onlyShared: string[];
  onlyPrisma: string[];
};
export type EnumResult = {
  mismatches: EnumMismatch[];
  skipped: { name: string; side: "shared" | "prisma" }[];
};

export const normalizeName = (n: string): string => n.replace(/_/g, "").toUpperCase();

export const parsePrismaEnums = (schema: string): Map<string, string[]> => {
  const out = new Map<string, string[]>();
  const re = /enum\s+(\w+)\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(schema)) !== null) {
    const name = m[1]!;
    const members = m[2]!
      .split("\n")
      .map((l) => l.replace(/\/\/.*$/, "").trim()) // strip line comments
      .map((l) => l.split(/\s+/)[0] ?? "") // member = first token (ignore @map(...))
      .filter((l) => /^[A-Za-z_]\w*$/.test(l));
    out.set(name, members);
  }
  return out;
};

export const checkEnumParity = (
  shared: Record<string, readonly string[]>,
  prisma: Map<string, string[]>,
): EnumResult => {
  const prismaByNorm = new Map<string, { name: string; members: string[] }>();
  for (const [name, members] of prisma) prismaByNorm.set(normalizeName(name), { name, members });

  const mismatches: EnumMismatch[] = [];
  const skipped: EnumResult["skipped"] = [];
  const pairedNorms = new Set<string>();

  for (const [sharedName, arr] of Object.entries(shared)) {
    const p = prismaByNorm.get(normalizeName(sharedName));
    if (!p) {
      skipped.push({ name: sharedName, side: "shared" });
      continue;
    }
    pairedNorms.add(normalizeName(sharedName));
    const s = new Set(arr);
    const pm = new Set(p.members);
    const onlyShared = [...s].filter((x) => !pm.has(x));
    const onlyPrisma = [...pm].filter((x) => !s.has(x));
    if (onlyShared.length || onlyPrisma.length) {
      mismatches.push({ shared: sharedName, prisma: p.name, onlyShared, onlyPrisma });
    }
  }
  for (const [norm, { name }] of prismaByNorm) {
    if (!pairedNorms.has(norm)) skipped.push({ name, side: "prisma" });
  }
  return { mismatches, skipped };
};
```

- [ ] **Step 4: Run — expect PASS**

Run: `bun test scripts/__tests__/enum-parity.test.ts`
Expected: 5 pass.

- [ ] **Step 5: Commit**
```bash
git add scripts/parity/enum-parity.ts scripts/__tests__/enum-parity.test.ts
git commit -m "feat(parity): enum-parity pure logic (parse prisma + normalized-name match)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: module-parity pure logic + discovery

**Files:**
- Create: `scripts/parity/module-parity.ts`
- Test: `scripts/__tests__/module-parity.test.ts`, fixtures under `scripts/__tests__/fixtures/`

**Interfaces:**
- Produces:
  - `type BEModule = { relPath: string; leaf: string }` (`relPath` relative to `modules/application/`; the `auth` module is `{ relPath: "auth", leaf: "auth" }`).
  - `type FEEntry = { kind: "route" | "feature"; display: string; moduleRelPath: string; leaf: string }`.
  - `type ParityWarn = { kind: "orphan" | "path"; fe: string; target?: string; beRel?: string }`.
  - `discoverBEModules(apiModulesDir: string): BEModule[]` — dirs containing a `*.route.ts`.
  - `discoverFEEntries(webSrcDir: string): FEEntry[]` — route + feature dirs, depth ≤ 2.
  - `checkModuleParity(be: BEModule[], fe: FEEntry[]): ParityWarn[]`.

- [ ] **Step 1: Write the failing test** `scripts/__tests__/module-parity.test.ts`

```ts
import { test, expect } from "bun:test";
import { checkModuleParity, type BEModule, type FEEntry } from "../parity/module-parity.ts";

const be: BEModule[] = [
  { relPath: "master/exchange-rate", leaf: "exchange-rate" },
  { relPath: "inventory/fg", leaf: "fg" },
  { relPath: "auth", leaf: "auth" },
];

test("orphan: FE leaf not present in BE", () => {
  const fe: FEEntry[] = [{ kind: "route", display: "(application)/bom", moduleRelPath: "bom", leaf: "bom" }];
  const w = checkModuleParity(be, fe);
  expect(w).toEqual([{ kind: "orphan", fe: "(application)/bom" }]);
});

test("path-mismatch: FE leaf exists in BE but path does not mirror", () => {
  const fe: FEEntry[] = [{ kind: "feature", display: "features/exchange-rate", moduleRelPath: "exchange-rate", leaf: "exchange-rate" }];
  const w = checkModuleParity(be, fe);
  expect(w).toEqual([{
    kind: "path",
    fe: "features/exchange-rate",
    target: "features/master/exchange-rate",
    beRel: "application/master/exchange-rate",
  }]);
});

test("match: FE path mirrors BE => no warning", () => {
  const fe: FEEntry[] = [{ kind: "feature", display: "features/inventory/fg", moduleRelPath: "inventory/fg", leaf: "fg" }];
  expect(checkModuleParity(be, fe)).toEqual([]);
});
```

- [ ] **Step 2: Run — expect FAIL.**
Run: `bun test scripts/__tests__/module-parity.test.ts`
Expected: FAIL — cannot resolve module.

- [ ] **Step 3: Write `scripts/parity/module-parity.ts`**

```ts
import { readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

export type BEModule = { relPath: string; leaf: string };
export type FEEntry = { kind: "route" | "feature"; display: string; moduleRelPath: string; leaf: string };
export type ParityWarn = { kind: "orphan" | "path"; fe: string; target?: string; beRel?: string };

const dirsIn = (p: string): string[] =>
  existsSync(p)
    ? readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
const filesIn = (p: string): string[] =>
  existsSync(p)
    ? readdirSync(p, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name)
    : [];
const hasRoute = (p: string): boolean => filesIn(p).some((f) => f.endsWith(".route.ts"));

// Walk apps/api/src/modules/**; a "module" = any dir holding a *.route.ts.
// relPath is taken relative to modules/application/ ; the auth dir (outside
// application/) is recorded as relPath "auth".
export const discoverBEModules = (apiModulesDir: string): BEModule[] => {
  const out: BEModule[] = [];
  const walk = (abs: string) => {
    if (hasRoute(abs)) {
      const relFromApp = relative(join(apiModulesDir, "application"), abs);
      const relPath = relFromApp.startsWith("..") ? relative(apiModulesDir, abs) : relFromApp;
      out.push({ relPath, leaf: relPath.split("/").pop()! });
    }
    for (const d of dirsIn(abs)) walk(join(abs, d));
  };
  walk(apiModulesDir);
  return out;
};

// FE route dirs under app/(application)/* and feature dirs under features/*,
// depth <= 2 (catches inventory/monitoring, master/account, etc.).
export const discoverFEEntries = (webSrcDir: string): FEEntry[] => {
  const out: FEEntry[] = [];
  const appDir = join(webSrcDir, "app", "(application)");
  const featDir = join(webSrcDir, "features");

  const collect = (base: string, kind: "route" | "feature", prefix: string) => {
    for (const l1 of dirsIn(base)) {
      out.push({ kind, display: `${prefix}/${l1}`, moduleRelPath: l1, leaf: l1 });
      for (const l2 of dirsIn(join(base, l1))) {
        if (l2 === "components") continue;
        out.push({ kind, display: `${prefix}/${l1}/${l2}`, moduleRelPath: `${l1}/${l2}`, leaf: l2 });
      }
    }
  };
  collect(appDir, "route", "(application)");
  collect(featDir, "feature", "features");
  return out;
};

export const checkModuleParity = (be: BEModule[], fe: FEEntry[]): ParityWarn[] => {
  const byLeaf = new Map<string, BEModule[]>();
  for (const m of be) {
    const a = byLeaf.get(m.leaf) ?? [];
    a.push(m);
    byLeaf.set(m.leaf, a);
  }
  const warns: ParityWarn[] = [];
  for (const e of fe) {
    const matches = byLeaf.get(e.leaf);
    if (!matches || matches.length === 0) {
      warns.push({ kind: "orphan", fe: e.display });
      continue;
    }
    // Satisfied if the FE module path already equals a BE relPath (mirror).
    if (matches.some((m) => m.relPath === e.moduleRelPath)) continue;
    const target = matches[0]!.relPath;
    warns.push({ kind: "path", fe: e.display, target: `features/${target}`, beRel: `application/${target}` });
  }
  return warns;
};
```

- [ ] **Step 4: Run — expect PASS.**
Run: `bun test scripts/__tests__/module-parity.test.ts`
Expected: 3 pass.

- [ ] **Step 5: Add a discovery test on fixtures** — append to the same test file:

```ts
import { discoverBEModules, discoverFEEntries } from "../parity/module-parity.ts";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

test("discoverBEModules finds dirs with a *.route.ts", () => {
  const root = join(import.meta.dir, "fixtures", "api-modules");
  rmSync(root, { recursive: true, force: true });
  mkdirSync(join(root, "application", "master", "unit"), { recursive: true });
  writeFileSync(join(root, "application", "master", "unit", "unit.route.ts"), "export default {};");
  mkdirSync(join(root, "auth"), { recursive: true });
  writeFileSync(join(root, "auth", "auth.route.ts"), "export default {};");
  const mods = discoverBEModules(root);
  expect(mods.find((m) => m.relPath === "master/unit")).toBeTruthy();
  expect(mods.find((m) => m.relPath === "auth")).toBeTruthy();
  rmSync(root, { recursive: true, force: true });
});
```

- [ ] **Step 6: Run — expect PASS.**
Run: `bun test scripts/__tests__/module-parity.test.ts`
Expected: 4 pass.

- [ ] **Step 7: Commit**
```bash
git add scripts/parity/module-parity.ts scripts/__tests__/module-parity.test.ts
git commit -m "feat(parity): module-parity logic + BE/FE discovery

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: CLI (`scripts/check-parity.ts`) + real-repo integration test

**Files:**
- Create: `scripts/check-parity.ts`, `scripts/__tests__/check-parity.integration.test.ts`

**Interfaces:**
- Consumes: Task 1 (`checkEnumParity`, `parsePrismaEnums`), Task 2 (`discoverBEModules`, `discoverFEEntries`, `checkModuleParity`).
- Produces: an executable CLI. Exit `1` iff enum-parity mismatches exist, OR (`--strict` AND module warnings exist).

- [ ] **Step 1: Write `scripts/check-parity.ts`**

```ts
#!/usr/bin/env bun
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkEnumParity, parsePrismaEnums } from "./parity/enum-parity.ts";
import { checkModuleParity, discoverBEModules, discoverFEEntries } from "./parity/module-parity.ts";

const ROOT = join(import.meta.dir, "..");
const strict = process.argv.includes("--strict");

// --- enum-parity (ERROR) ---
const enumsMod = (await import(join(ROOT, "packages/shared/src/enums.ts"))) as Record<string, unknown>;
const sharedArrays: Record<string, readonly string[]> = {};
for (const [k, v] of Object.entries(enumsMod)) {
  if (Array.isArray(v) && v.every((x) => typeof x === "string")) sharedArrays[k] = v as readonly string[];
}
const prismaEnums = parsePrismaEnums(readFileSync(join(ROOT, "apps/api/prisma/schema.prisma"), "utf8"));
const enumResult = checkEnumParity(sharedArrays, prismaEnums);

// --- module-parity (WARN unless --strict) ---
const be = discoverBEModules(join(ROOT, "apps/api/src/modules"));
const fe = discoverFEEntries(join(ROOT, "apps/web/src"));
const warns = checkModuleParity(be, fe);

// --- report ---
console.log(`enum-parity: ${enumResult.mismatches.length} error`);
for (const m of enumResult.mismatches) {
  console.log(`  ERROR ${m.shared} (shared) vs ${m.prisma} (prisma)` +
    (m.onlyShared.length ? ` | shared-only: ${m.onlyShared.join(",")}` : "") +
    (m.onlyPrisma.length ? ` | prisma-only: ${m.onlyPrisma.join(",")}` : ""));
}

const warnLevel = strict ? "error" : "warn";
console.log(`module-parity: ${warns.length} ${warnLevel}`);
for (const w of warns) {
  if (w.kind === "orphan") console.log(`  ${warnLevel.toUpperCase()} orphan  ${w.fe} — no BE module`);
  else console.log(`  ${warnLevel.toUpperCase()} path    ${w.fe} — should be ${w.target} (BE ${w.beRel})`);
}

const errorCount = enumResult.mismatches.length + (strict ? warns.length : 0);
const warnCount = strict ? 0 : warns.length;
console.log(`\n${errorCount} error, ${warnCount} warn`);
process.exit(errorCount > 0 ? 1 : 0);
```

- [ ] **Step 2: Run it on the real repo — enum clean, module warns, exit 0.**

Run: `bun scripts/check-parity.ts; echo "exit=$?"`
Expected: `enum-parity: 0 error`; `module-parity: <N> warn` with N ≥ 9 (includes `(application)/bom`, `(application)/finance`, …); final line `0 error, <N> warn`; `exit=0`.

- [ ] **Step 3: Confirm `--strict` fails.**

Run: `bun scripts/check-parity.ts --strict; echo "exit=$?"`
Expected: same warnings printed as `ERROR`; final line `<N> error, 0 warn`; `exit=1`.

- [ ] **Step 4: Write the integration test** `scripts/__tests__/check-parity.integration.test.ts`

```ts
import { test, expect } from "bun:test";

test("check-parity on the real repo: enum clean, exit 0 without --strict", async () => {
  const proc = Bun.spawnSync(["bun", "scripts/check-parity.ts"], { cwd: `${import.meta.dir}/../..` });
  const out = proc.stdout.toString();
  expect(out).toContain("enum-parity: 0 error");
  expect(out).toMatch(/module-parity: \d+ warn/);
  expect(proc.exitCode).toBe(0);
});

test("check-parity --strict fails while orphans exist", () => {
  const proc = Bun.spawnSync(["bun", "scripts/check-parity.ts", "--strict"], { cwd: `${import.meta.dir}/../..` });
  expect(proc.exitCode).toBe(1);
});
```

- [ ] **Step 5: Run — expect PASS.**
Run: `bun test scripts/__tests__/check-parity.integration.test.ts`
Expected: 2 pass.

- [ ] **Step 6: Commit**
```bash
git add scripts/check-parity.ts scripts/__tests__/check-parity.integration.test.ts
git commit -m "feat(parity): check-parity CLI (enum ERROR + module WARN + --strict)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Wire into gate (package.json, lefthook, CI)

**Files:**
- Modify: `package.json` (root), `lefthook.yml`, `.github/workflows/sop-gate.yml`

- [ ] **Step 1: Add the root script.** In `package.json` `scripts`, after `"gate": "turbo run gate",` add:
```json
    "check:parity": "bun scripts/check-parity.ts",
```

- [ ] **Step 2: Add the pre-commit job.** In `lefthook.yml`, under `pre-commit: jobs:`, append:
```yaml
    - name: parity
      # enum<->Prisma parity (ERROR) + BE<->FE module parity (WARN). Global +
      # fast (reads a few files), so it always runs — not affected-filtered.
      run: bun scripts/check-parity.ts
```

- [ ] **Step 3: Add the pre-push job.** In `lefthook.yml`, under `pre-push: jobs:`, append:
```yaml
    - name: parity
      run: bun scripts/check-parity.ts
```

- [ ] **Step 4: Add the CI step.** In `.github/workflows/sop-gate.yml`, after the `Typecheck` step, append (note the root working-directory — parity is cross-package):
```yaml
      - name: BE-FE parity gate
        working-directory: .
        run: bun scripts/check-parity.ts
```

- [ ] **Step 5: Verify the hook fires + passes.**
Run: `bunx lefthook run pre-commit 2>&1 | tail -8`
Expected: the `parity` job runs `check-parity.ts`, prints `enum-parity: 0 error`, exits 0 (module warnings do not fail).

- [ ] **Step 6: Verify no app code changed + full check still green.**
Run: `git diff --name-only main..HEAD | grep -vE "^scripts/|^\.github/|^package\.json$|^lefthook\.yml$|^docs/superpowers/" || echo "SCOPED OK"`
Expected: `SCOPED OK`
Run: `bunx turbo run check 2>&1 | grep -E "Tasks:|error" | tail -3`
Expected: 4/4 successful (parity is separate from turbo `check`; this confirms nothing broke).

- [ ] **Step 7: Commit**
```bash
git add package.json lefthook.yml .github/workflows/sop-gate.yml
git commit -m "chore(parity): wire check-parity into package.json + lefthook + CI

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review Notes

- **Spec coverage:** §4 architecture → Task 3 CLI + Task 4 wiring. §5 enum-parity → Task 1 (import-filter for string arrays is in the CLI, Task 3 Step 1; pure compare in Task 1). §6 module-parity two-warn-types → Task 2 + tests. §7 testing → Tasks 1/2/3 tests + fixtures. §8 `--strict` flip → Task 3 CLI (`--strict` implemented; SP4 flips the wiring). §4 wiring targets (package.json/lefthook/CI) → Task 4.
- **Placeholder scan:** every code step has complete code; every run step has a command + expected output. No TBD.
- **Type consistency:** `EnumResult`/`EnumMismatch` (Task 1) consumed verbatim in Task 3 CLI; `BEModule`/`FEEntry`/`ParityWarn` (Task 2) consumed in Task 3 CLI; `checkEnumParity`/`checkModuleParity`/`discoverBEModules`/`discoverFEEntries` names identical across tasks.
- **Enforcement discipline:** enum = ERROR (exit 1), module = WARN (exit 0) unless `--strict` (off in SP3) — consistent in Task 3 Step 1 + Task 4 wiring. SP4 flips `--strict` by editing the `lefthook.yml` + CI `run` lines (named in §8).
- **Scoped:** Task 4 Step 6 asserts only `scripts/`, `.github/`, `package.json`, `lefthook.yml`, docs changed — no `apps/**`.
