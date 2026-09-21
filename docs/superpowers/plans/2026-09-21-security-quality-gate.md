# Security Quality Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add one required `security-quality` GitHub Actions check that runs deterministic high-confidence BE/FE security scans and validates manual security-review evidence.

**Architecture:** A dependency-free root Bun script receives a base/head diff, classifies changed production files, runs focused static checks, and validates a committed security evidence document. Unit tests call pure scanner/evidence functions with temporary fixtures; the GitHub job performs the same command after a full-history checkout. Existing SOP, integration, UI, and migration jobs remain unchanged.

**Tech Stack:** Bun 1.3.14, TypeScript, `bun:test`, Node `fs/promises` and `child_process`, GitHub Actions YAML.

**Execution mode:** STEP-BY-STEP  
**Executor:** primary agent (`/root`)

---

## File Map

- Create `scripts/check-security-quality.ts` — CLI, changed-file collection, BE/FE high-confidence rules, evidence validation, deterministic diagnostics.
- Create `scripts/__tests__/check-security-quality.test.ts` — pure-function tests for scope routing, each blocking rule, evidence validation, and passing fixtures.
- Modify `package.json` — add `check:security` script.
- Modify `.github/workflows/sop-gate.yml` — add full-history checkout and independent `security-quality` job.
- Modify `docs/superpowers/reviews/README.md` — document the evidence filename/content contract enforced by the script.
- Modify `docs/ai-development-flow.md` — document the new automated Security Quality gate and its relationship to the two manual skills.

## Task 1: Define the security scanner contract and RED tests

**Files:**
- Create: `scripts/__tests__/check-security-quality.test.ts`
- Create: `scripts/check-security-quality.ts`

**REQUIRED SKILL:** `test-driven-development`, `backend-security-review`, `frontend-security-review`, `verification-before-completion`

**Verification:** `bun test scripts/__tests__/check-security-quality.test.ts` → initial assertions fail because the scanner exports do not yet satisfy the contract.

- [ ] **Step 1: Define exported pure interfaces before implementation.**

Use these signatures so tests do not shell out to Git:

```ts
export type SecurityScope = "backend" | "frontend";
export type SecurityFinding = {
  rule: string;
  file: string;
  line: number;
  message: string;
};
export type EvidenceResult = { errors: string[]; scopes: Set<SecurityScope> };
export function classifyChangedFiles(files: readonly string[]): Set<SecurityScope>;
export function scanChangedFiles(root: string, files: readonly string[]): SecurityFinding[];
export function validateEvidence(
  root: string,
  evidenceFiles: readonly string[],
  requiredScopes: ReadonlySet<SecurityScope>,
): Promise<EvidenceResult>;
```

- [ ] **Step 2: Add RED tests for scope routing.**

```ts
test("classifies BE and FE production changes independently", () => {
  expect(classifyChangedFiles([
    "apps/api/src/modules/application/user/user.route.ts",
    "apps/web/src/features/user/user.service.ts",
    "docs/README.md",
  ])).toEqual(new Set(["backend", "frontend"]));
});

test("ignores tests, docs, and unrelated packages for security scope", () => {
  expect(classifyChangedFiles([
    "apps/api/src/test/user.test.ts",
    "apps/web/src/test/user.test.tsx",
    "packages/shared/src/user/user.schema.ts",
    "docs/superpowers/specs/example.md",
  ])).toEqual(new Set());
});
```

- [ ] **Step 3: Add RED tests for evidence requirements.**

Cover these exact cases: missing evidence, backend-only evidence, frontend-only evidence, missing `Status: PASS`, missing re-review text, and a document containing both skill names, scope, findings/resolution, re-review, and `Status: PASS`.

- [ ] **Step 4: Run the focused test file and record the expected RED output.**

Run:

```bash
bun test scripts/__tests__/check-security-quality.test.ts
```

Expected: failing assertions for the not-yet-implemented exports.

## Task 2: Implement deterministic high-confidence scanners

**Files:**
- Modify: `scripts/check-security-quality.ts`
- Test: `scripts/__tests__/check-security-quality.test.ts`

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-type-safety`, `frontend-type-safety`, `test-driven-development`

**Verification:** `bun test scripts/__tests__/check-security-quality.test.ts` → all scanner tests pass with file/line/rule diagnostics.

- [ ] **Step 1: Implement changed-file classification and safe source loading.**

Only scan changed files matching:

```ts
const isProductionSource = (file: string): boolean =>
  (file.startsWith("apps/api/src/") || file.startsWith("apps/web/src/")) &&
  !file.includes("/test/") && !/\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
```

Read files relative to `root`; reject paths containing `..` before reading. Return sorted findings by file, line, then rule.

- [ ] **Step 2: Implement backend blocking patterns with explicit diagnostics.**

Fail only when the changed source contains an unambiguous pattern:

```ts
// BSEC001: raw request body access in application controllers
if (file.endsWith(".controller.ts") && /c\.req\.json\s*\(/.test(source)) ...

// BSEC002: raw SQL call without a Prisma.sql tagged template nearby
if (/\$queryRaw(?:Unsafe)?\s*\(/.test(source) && /\$queryRawUnsafe/.test(source)) ...

// BSEC003: sensitive response field in changed DTO/schema source
if (/(password_hash|refresh_token|access_token)\s*:/.test(source)) ...
```

For route authorization, require changed `*.route.ts` files under
`apps/api/src/modules/application/` to contain `requirePerm(` unless the file is
an explicitly public auth route (`modules/auth/`). Do not infer permission
semantics from parent routers.

- [ ] **Step 3: Implement frontend blocking patterns with explicit diagnostics.**

Fail on these high-confidence patterns in changed production FE source:

```ts
// FSEC001: token persistence in Web Storage
/(localStorage|sessionStorage)\.setItem\s*\(\s*["'`](?:[^"'`]*(?:token|secret|credential|auth))/i

// FSEC002: raw user-authored HTML sink
/dangerouslySetInnerHTML\s*:/

// FSEC003: secret-like VITE variable declaration/name
/VITE_[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PRIVATE)/
```

For redirect safety, flag changed calls to `navigate(...)` or
`window.location.assign(...)` when their argument is a query-string value or
unvalidated `URLSearchParams` result and no same-origin guard is present. The
diagnostic must recommend the existing `next.startsWith("/") && !next.startsWith("//")`
allowlist.

- [ ] **Step 4: Add one passing fixture and one failing fixture per rule.**

Use temporary roots and explicit source strings; do not scan the real repository in unit tests. Assert exact rule IDs and source line numbers, not only a non-empty result.

- [ ] **Step 5: Run the focused suite and then the root script typecheck.**

```bash
bun test scripts/__tests__/check-security-quality.test.ts
bun run typecheck:scripts
```

Expected: all focused tests pass and TypeScript exits 0.

## Task 3: Implement Git diff and evidence CLI

**Files:**
- Modify: `scripts/check-security-quality.ts`
- Modify: `package.json`
- Test: `scripts/__tests__/check-security-quality.test.ts`

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `test-driven-development`, `verification-before-completion`

**Verification:** `bun run check:security -- --base <base> --head <head>` → deterministic exit 0/1 with no secret values printed.

- [ ] **Step 1: Add Git ref resolution with explicit arguments and safe fallback.**

The CLI must accept `--base` and `--head`; if omitted, use `GITHUB_BASE_SHA`/`GITHUB_SHA`, then `main`/`HEAD` locally. Run `git diff --name-only --diff-filter=ACMR <base> <head>` with `cwd: root`, never interpolate source content into a shell command, and fail with an actionable message when refs cannot be resolved.

- [ ] **Step 2: Add evidence discovery and validation.**

Only changed files under `docs/superpowers/reviews/` ending in `-security-evidence.md` are candidates. `validateEvidence` must require, per scope:

```text
backend-security-review   # required for backend scope
frontend-security-review  # required for frontend scope
Scope:
Findings:
Re-review:
Status: PASS
```

Reject missing files, wrong scope, missing re-review, and statuses other than exact `Status: PASS`. Do not print file contents or secrets in diagnostics.

- [ ] **Step 3: Add the package command.**

Add this exact script to root `package.json`:

```json
"check:security": "bun scripts/check-security-quality.ts"
```

- [ ] **Step 4: Add CLI tests for base/head error handling and evidence routing.**

Cover BE-only, FE-only, mixed, no production scope, missing Git ref, and evidence file with `Status: FAIL`.

- [ ] **Step 5: Run the complete root script suite.**

```bash
bun run check:security -- --base HEAD~1 --head HEAD
bun run test:scripts
bun run typecheck:scripts
```

Expected: security command reports the current diff accurately; all root script tests pass; typecheck exits 0.

## Task 4: Add the required GitHub Actions Security Quality job

**Files:**
- Modify: `.github/workflows/sop-gate.yml`

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `verification-before-completion`

**Verification:** workflow text contains full-history checkout, `security-quality` job, and the exact root command; YAML parser accepts the file.

- [ ] **Step 1: Make checkout history complete for the existing jobs.**

Set `fetch-depth: 0` on the checkout used by `sop-gate`; leave existing triggers and jobs unchanged.

- [ ] **Step 2: Add an independent job with an explicit check name.**

Add:

```yaml
  security-quality:
    name: SECURITY QUALITY
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v5
        with:
          fetch-depth: 0
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: "1.3.14"
      - name: Install dependencies
        run: bun install --frozen-lockfile
      - name: Security scanner and evidence gate
        run: bun run check:security
        env:
          GITHUB_BASE_SHA: ${{ github.event.pull_request.base.sha || github.event.before }}
          GITHUB_SHA: ${{ github.sha }}
```

The job must remain independent from backend/frontend test jobs so its failure is visible as one required security check.

- [ ] **Step 3: Validate workflow syntax and repository checks.**

Run:

```bash
bun run check:workflow
git diff --check
```

If a YAML parser is available in the repository tooling, run it; otherwise use a Ruby/Python YAML parse only as a syntax check and do not add a runtime dependency.

## Task 5: Document evidence contract and update the development-flow gate

**Files:**
- Modify: `docs/superpowers/reviews/README.md`
- Modify: `docs/ai-development-flow.md`

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `writing-plans`, `verification-before-completion`

**Verification:** docs mention the same evidence fields and job name as the script/workflow; `bun run check:workflow` remains clean.

- [ ] **Step 1: Document the security evidence template.**

Add a concise template showing `Scope`, `Findings`, `Remediation`, `Re-review`, and exact `Status: PASS`, plus the required skill names.

- [ ] **Step 2: Update automated-gates documentation.**

Document that `SECURITY QUALITY` performs deterministic scans plus evidence validation and does not replace human security review. Keep existing statements that CI does not prove manual security review unless the evidence gate passes.

- [ ] **Step 3: Run documentation consistency checks.**

```bash
bun run check:workflow
git diff --check
```

## Task 6: Full verification and commit

**Files:**
- Test: all files from Tasks 1–5

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `requesting-code-review`, `verification-before-completion`

**Verification:** all listed commands exit 0; current worktree is clean after commit; scanner output contains no secrets.

- [ ] **Step 1: Run root tooling and security checks.**

```bash
bun run test:scripts
bun run typecheck:scripts
bun run check:workflow
bun run check:security -- --base main --head HEAD
git diff --check
```

- [ ] **Step 2: Run existing package quality gates.**

```bash
(cd apps/api && bun run check:conventions && bun run check:arch)
(cd apps/web && bun run check:conventions && bun run check:arch)
(cd packages/shared && bun test scripts/conventions)
```

- [ ] **Step 3: Review the final diff against the approved design.**

Confirm that the scanner is changed-file scoped, evidence is required only for BE/FE production changes, existing jobs are preserved, and TestSprite/K6 remain optional.

- [ ] **Step 4: Commit the implementation.**

```bash
git add scripts/check-security-quality.ts scripts/__tests__/check-security-quality.test.ts package.json .github/workflows/sop-gate.yml docs/superpowers/reviews/README.md docs/ai-development-flow.md
git commit -m "ci: add security quality gate"
```

- [ ] **Step 5: Request whole-branch review before declaring completion.**

Use `requesting-code-review` and ask the reviewer to focus on scanner false positives, evidence bypasses, GitHub expression behavior for push vs pull request, and whether each manual security skill remains represented.

## Plan self-review

- **Spec coverage:** Tasks 1–3 cover scanner, evidence, and CLI; Task 4 covers CI; Task 5 covers documentation; Task 6 covers complete verification and review.
- **No placeholders:** all files, commands, rule IDs, evidence markers, and workflow snippets are concrete.
- **Scope:** no changes to feature code, existing package gates, or optional TestSprite/K6 behavior.
- **Skill annotations:** every task names both security skills where applicable, testing scope, and verification evidence.
