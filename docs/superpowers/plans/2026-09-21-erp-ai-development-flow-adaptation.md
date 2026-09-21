# ERP AI Development Flow Adaptation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membawa cakupan operasional AI Development Flow SIRKULASI-Turbo ke ERP secara bertahap, ERP-neutral, dan dapat diverifikasi.

**Architecture:** `docs/ai-development-flow.md` tetap menjadi canonical lifecycle. Fase A–C memperluas authority tersebut secara berurutan; Fase D–F menambahkan artefak pendukung yang dirujuk oleh flow. Tidak ada aturan domain SIRKULASI yang dipindahkan tanpa terjemahan ERP dan evidence dari repository.

**Tech Stack:** Markdown, JSON, TypeScript config, Bun, existing workflow/convention checks.

---

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `Codex inline`
- Base branch: `main`
- Source spec: `docs/superpowers/specs/2026-09-21-erp-ai-development-flow-adaptation.md`
- Contract commit: N/A — documentation and workflow artifacts only

## Dependency graph

```text
Task 1 Canonical Flow Core
  -> Task 2 Backend/Frontend Operational Tables
  -> Task 3 TDD/Review/Verification/Recovery
  -> Task 4 Module Documentation Standard
  -> Task 5 Frontend Design System decision + artifacts
  -> Task 6 Testing Playbook
  -> Task 7 Integration verification and whole-branch review
```

Tasks 1–3 modify the same canonical flow and remain sequential. Tasks 4–6 are
separate documentation surfaces, but each depends on the canonical vocabulary
and gates established by Tasks 1–3. Task 5 has a human decision checkpoint
before its design artifacts are created.

## File ownership map

| File | Responsibility |
|---|---|
| `docs/ai-development-flow.md` | Canonical ERP lifecycle, phase gates, operational tables, evidence, and recovery. |
| `apps/api/docs/README.md` | ERP module-documentation standard and required artifact map. |
| `apps/api/docs/CONVENTIONS.md` | Global boundary, pagination, date, casing, and null/empty rules. |
| `apps/api/docs/ERROR_HANDLING.md` | Uniform `ApiError` shape, HTTP mapping, and domain error catalog guidance. |
| `apps/api/docs/AUTH.md` | PASETO Bearer, refresh rotation, 401/403, and permission matrix guidance. |
| `apps/api/docs/DATABASE.md` | Prisma ERD, FKs/enums, soft-delete, and explicit scope fields. |
| `apps/api/docs/application/<module>/<scope>/README.md` | Per-scope BE contract, endpoints, DTO source, database, errors, tests, and checklist. |
| `apps/api/docs/application/<module>/<scope>/frontend-integration.md` | Per-scope BE→FE contract and integration handoff. |
| `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | Single Postman collection, upserted by module/scope folder. |
| `docs/DESIGN.md` | ERP frontend visual and accessibility rules after decision checkpoint. |
| `docs/design.rules.json` | Machine-readable design rule identifiers and severities. |
| `.design-config.ts` | Typed design-rule import/configuration surface. |
| `docs/testing/README.md` | Testing playbook index and selection matrix. |
| `docs/testing/browser-ui.md` | Browser/visual verification recipe for UI work. |
| `docs/testing/api-integration.md` | Hono `app.request()` and real dependency verification recipe. |
| `docs/testing/import-export-queue.md` | Import/export/worker/lock/status verification recipe. |

## Task 1: Expand canonical flow core (Phase A)

**Files:**
- Modify: `docs/ai-development-flow.md`
- Reference: `docs/superpowers/specs/2026-09-21-erp-ai-development-flow-adaptation.md`, `.agents/skills/start-feature/SKILL.md`, `.agents/skills/brainstorming/SKILL.md`, `.agents/skills/systematic-debugging/SKILL.md`

- [x] **Step 1: Preserve the workflow contract block**

  Copy the six lines between `workflow-contract:start` and
  `workflow-contract:end` before editing. The block must remain byte-identical:

  ```text
  Prerequisites: database -> shared-contract -> parallel-consumers
  Shared skills: backend-schema-dto, frontend-schema-dto
  Layer protocol: load -> implement -> verify -> checkpoint
  Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP
  BE entry: feature-context-load -> backend-dev-flow
  FE entry: feature-context-load -> frontend-dev-flow
  ```

- [x] **Step 2: Add Quick Entry Decision and End-to-End Flow sections**

  Add a decision table for product feature/module, bug/unexpected behavior,
  docs/config/tooling, review/audit, and investigation. Each row must name its
  first skill and stop condition. Add an ERP-neutral phase diagram:

  ```text
  context + branch -> design/debug -> contract gates -> plan + mode
    -> database/shared handoff -> BE/FE consumers -> reviews -> verification
    -> finish/push/PR/CI inspection
  ```

- [x] **Step 3: Add Phase 0–3 operational gates**

  Add sections for session/branch/context, design/debug, contract lock, and
  plan/execution setup. Explicitly state: mode is `PENDING` during authoring;
  empty/PENDING mode stops execution; database and shared-contract gates finish
  before consumer work; FULL still stops on material ambiguity and fixed review
  gates.

- [x] **Step 4: Verify canonical core**

  Run:

  ```bash
  bun run check:workflow
  rg -n 'Quick Entry Decision|Phase 0|Phase 1|Phase 2|Phase 3|PENDING|workflow-contract:start|workflow-contract:end' docs/ai-development-flow.md
  ```

  Expected: workflow check exits 0; all core headings and mode gate are found;
  the six contract lines remain unchanged.

- [x] **Step 5: Commit Phase A**

  ```bash
  git add docs/ai-development-flow.md
  git commit -m "docs: expand ERP AI flow phase gates"
  ```

## Task 2: Add backend/frontend operational tables (Phase B)

**Files:**
- Modify: `docs/ai-development-flow.md`
- Reference: `.agents/skills/backend-dev-flow/SKILL.md`, `.agents/skills/frontend-dev-flow/SKILL.md`, `docs/conventions/testing-policy.md`

- [x] **Step 1: Add backend flow diagram and table**

  Document Context → Orchestrate → Database → Shared Schema/DTO → Service →
  Controller/Routes → Security → Testing → Code Review. Each row must contain
  `Skill`, `Input gate`, `Required output`, `Dependency/parallelism`, and
  `Verification checkpoint`. Include conditional import pipeline, CSV export,
  sheet sync, RBAC, and type-safety rows only where the corresponding ERP skill
  exists.

- [x] **Step 2: Add frontend flow diagram and table**

  Document Context → Orchestrate → Schema/DTO → Service → Query/Hook → Route/UI
  → Security → Testing → Code Review. State that frontend consumers may proceed
  in parallel after the shared contract and do not wait for backend consumer
  implementation or a running API. Add visual/browser verification for UI and
  conditional RBAC/component-refactoring rows.

- [x] **Step 3: Add parallelism and collision rules**

  Include sequential cases (database before dependent schema, shared contract
  before consumers, same-file writers, test-before-implementation) and safe
  parallel cases (disjoint BE/FE consumers after handoff, separate module
  documentation files). State that task numbers do not imply dependencies.

- [x] **Step 4: Verify operational tables**

  Run:

  ```bash
  bun run check:workflow
  rg -n 'Backend Development Flow|Frontend Development Flow|Input gate|Verification checkpoint|parallel|same-file' docs/ai-development-flow.md
  diff -q .agents/skills/backend-dev-flow/SKILL.md .claude/skills/backend-dev-flow/SKILL.md
  diff -q .agents/skills/frontend-dev-flow/SKILL.md .claude/skills/frontend-dev-flow/SKILL.md
  ```

  Expected: all checks exit 0 and both skill mirrors are identical.

- [x] **Step 5: Commit Phase B**

  ```bash
  git add docs/ai-development-flow.md
  git commit -m "docs: add ERP backend and frontend flow tables"
  ```

## Task 3: Add TDD, review, verification, and recovery gates (Phase C)

**Files:**
- Modify: `docs/ai-development-flow.md`
- Reference: `docs/conventions/testing-policy.md`, `.agents/skills/requesting-code-review/SKILL.md`, `.agents/skills/receiving-code-review/SKILL.md`, `.agents/skills/verification-before-completion/SKILL.md`

- [x] **Step 1: Add TDD and per-task review protocol**

  Define RED → focused implementation → GREEN → refactor → fresh verification
  for backend/shared/service/hooks/logic. Define visual/browser verification
  for presentation-only UI. Define review order: specification compliance,
  fix/re-review, code quality, fix/re-review, then task completion.

- [x] **Step 2: Add whole-track and whole-branch evidence**

  Require base SHA, contract commit, owner, mode, touched files, commands/results,
  RED/GREEN or visual evidence, security/code findings, resolutions, and
  remaining risks in the plan or verification report. Whole-branch review must
  inspect merge-base-to-HEAD, not only the latest commit.

- [x] **Step 3: Add verification command matrix and Definition of Done**

  Record the ERP commands that prove shared, API, frontend, parity, workflow,
  build, and browser claims. Distinguish cache hit from fresh execution. Define
  `Implementation complete`, `Ready for PR`, `Ready to merge`, and
  `Ready to deploy` with evidence requirements.

- [x] **Step 4: Add failure/recovery and anti-pattern sections**

  Cover baseline failure, systematic debugging, contract drift, parallel file
  conflict, unclear review feedback, repeated failed fixes, final gate failure,
  and push/PR blockers. Include anti-patterns for coding before branch/design,
  consumer work before contract, duplicate frontend schemas, stale verification,
  and unreviewed subagent claims.

- [x] **Step 5: Verify and commit Phase C**

  ```bash
  bun run check:workflow
  rg -n 'TDD|RED|GREEN|Whole-Track|Whole-Branch|Definition Of Done|Failure And Recovery|Common Anti-Patterns|verification-before-completion' docs/ai-development-flow.md
  git diff --check
  git add docs/ai-development-flow.md
  git commit -m "docs: define ERP AI verification and recovery gates"
  ```

## Task 4: Create ERP module-documentation standard (Phase D)

**Files:**
- Create: `apps/api/docs/README.md`
- Create: `apps/api/docs/CONVENTIONS.md`
- Create: `apps/api/docs/ERROR_HANDLING.md`
- Create: `apps/api/docs/AUTH.md`
- Create: `apps/api/docs/DATABASE.md`
- Create: `apps/api/docs/application/<module>/<scope>/README.md` for the selected pilot module
- Create: `apps/api/docs/application/<module>/<scope>/frontend-integration.md` for the selected pilot module
- Create: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`
- Reference: `.agents/skills/module-documentation/SKILL.md`, `packages/shared/`, `docs/App/purchase/`

- [x] **Step 1: Define global module artifact contract**

  `apps/api/docs/README.md` must define when a module/scope document is
  required, the `apps/api/docs/application/<module>/<scope>/` structure, owner/
  status, source-of-truth hierarchy, and the rule that the shared Zod contract
  precedes BE/FE consumer implementation. It must link the four global docs and
  the existing `module-documentation` skill templates.

- [x] **Step 2: Create global convention documents**

  Create `CONVENTIONS.md`, `ERROR_HANDLING.md`, `AUTH.md`, and `DATABASE.md`
  with the exact boundaries from `module-documentation`: `snake_case` wire
  casing, ISO UTC dates, pagination max 100, null/absent/empty semantics,
  `ApiError` mapping, PASETO Bearer/refresh/no-CSRF, and Prisma ERD/scope/
  soft-delete guidance. Unknown domain-specific permission values use an
  explicit `N/A — not yet implemented` statement, never fabricated behavior.

- [x] **Step 3: Create a pilot scope contract**

  Select one implemented ERP scope with a stable contract (Purchase is the
  default candidate because `docs/purchase/PRD.md` and business flow exist).
  Write its BE `README.md` with meta, scope/features, Mermaid architecture,
  verbatim shared Zod source reference, routing/status/errors, Prisma/index,
  error catalog, tests, checklist, and cross-links. Write its
  `frontend-integration.md` with shared schema location, endpoint table,
  service/query/hook handoff, Mermaid flow, edge cases, and explicit exclusions
  for React components, FE tests, and styling.

- [x] **Step 4: Create or update the single Postman collection**

  Create `apps/api/docs/postman/erp-flamboyan.postman_collection.json` only if
  no collection exists. Add the pilot scope folder without rewriting other
  folders. Use `base_url`, `access_token`, and `refresh_token` variables; add
  endpoint status/permission metadata; include no credentials. Validate JSON.

- [x] **Step 5: Verify and commit Phase D**

  ```bash
  rg -n 'source of truth|acceptance|permission|request|response|verification|N/A' apps/api/docs
  bun -e 'JSON.parse(await Bun.file("apps/api/docs/postman/erp-flamboyan.postman_collection.json").text())'
  git diff --check
  git add apps/api/docs
  git commit -m "docs: add ERP module documentation templates"
  ```

## Task 5: Decide and create ERP frontend design system (Phase E)

**Files:**
- Decision/input: existing ERP `apps/web` styles and component primitives
- Create after approval: `docs/DESIGN.md`, `docs/design.rules.json`, `.design-config.ts`
- Reference: `.agents/skills/frontend-ui-design/SKILL.md`, `docs/conventions/frontend-sop-design-rules.md`

- [x] **Step 1: Inventory existing ERP visual primitives**

  Record existing CSS variables/tokens, Tailwind conventions, shadcn
  primitives, typography, dark-mode behavior, form/error patterns, responsive
  breakpoints, and component-size constraints. Do not copy SIRKULASI palette or
  typography by default.

  Inventory evidence: `apps/web/src/styles.css` defines the semantic token
  layer and approved blue palette; Poppins is mapped to both `font-sans` and
  legacy `font-mono`; the UI is light-only with no `.dark` theme; shadcn
  primitives live under `apps/web/src/components/ui`; the shell is mobile-first
  with `sm`/`md`/`lg`/`xl` overrides; and frontend components are capped at 400
  lines by advisory rule F003. Full constraints remain in
  `.agents/skills/frontend-ui-design/SKILL.md` and
  `docs/conventions/frontend-sop-design-rules.md`.

- [ ] **Step 2: Present the design-system decision checkpoint**

  Present the inventory and obtain explicit approval for ERP rules covering
  semantic colors, spacing, typography, accessibility, responsive behavior,
  dark mode, forms/errors, component size, and visual verification. Do not
  create the three design artifacts before this approval.

- [ ] **Step 3: Write `docs/DESIGN.md`**

  Document the approved ERP rules, examples of allowed/disallowed patterns,
  visual verification checklist, and exceptions process. State that rules are
  ERP-specific and do not inherit SIRKULASI domain or branding assumptions.

- [ ] **Step 4: Write machine-readable design rules**

  `docs/design.rules.json` must contain stable rule IDs, severity, scope, and
  message for each approved rule. `.design-config.ts` must import the JSON or
  equivalent typed representation without `any` and expose a stable config for
  future tooling.

- [ ] **Step 5: Verify and commit Phase E**

  ```bash
  bun run check:workflow
  bun run --cwd apps/web check
  git diff --check
  git add docs/DESIGN.md docs/design.rules.json .design-config.ts
  git commit -m "docs: add ERP frontend design system rules"
  ```

## Task 6: Add focused testing playbooks (Phase F)

> Decision checkpoint: the user selected option 3, so Phase E design artifacts
> remain deferred. Testing playbooks are independent of visual-rule approval and
> were authorized to proceed.

**Files:**
- Create: `docs/testing/README.md`
- Create: `docs/testing/browser-ui.md`
- Create: `docs/testing/api-integration.md`
- Create: `docs/testing/import-export-queue.md`
- Reference: `docs/conventions/testing-policy.md`, `.agents/skills/frontend-testing/SKILL.md`, `.agents/skills/backend-testing/SKILL.md`, `.agents/skills/backend-import-pipeline/SKILL.md`, `.agents/skills/backend-export-csv/SKILL.md`

- [x] **Step 1: Create testing playbook index**

  Map change type to required recipe: shared contract, backend service/route,
  frontend service/query/hook, presentation UI, API integration, import/export,
  and queue/worker. Reference testing policy rather than redefining its scope.

- [x] **Step 2: Document browser/UI verification**

  Specify route setup, authenticated state, viewport matrix, keyboard/focus,
  loading/error/empty/success states, permission-hidden actions, responsive
  checks, screenshot/evidence expectations, and how to report unavailable
  browser checks.

- [x] **Step 3: Document API integration verification**

  Specify Hono `app.request()` flow, real PostgreSQL/Redis test dependencies,
  reset/flush setup, authentication/401/403 cases, validation/status cases,
  shared response parsing, and fresh command evidence.

- [x] **Step 4: Document import/export/queue verification**

  Specify CSV/XLSX headers, UTF-8 BOM/CRLF, preview/execute/status lifecycle,
  Redis lock, worker progress, chunked upsert, retry/failure recovery, export
  row cap, and round-trip checks only where the feature triggers them.

- [x] **Step 5: Verify and commit Phase F**

  ```bash
  rg -n 'shared contract|401|403|browser|viewport|Redis|worker|round-trip|BOM|CRLF' docs/testing
  git diff --check
  git add docs/testing
  git commit -m "docs: add ERP testing playbooks"
  ```

## Task 7: Integration, review, and final evidence

**Files:**
- Verify: all files created/modified by Tasks 1–6
- Reference: `scripts/check-workflow.ts`, `docs/product-context.md`, this plan

- [x] **Step 1: Verify cross-document references**

  ```bash
  bun run check:workflow
  rg -n 'docs/product-context\.md|docs/DESIGN\.md|apps/api/docs|docs/testing|Execution mode|PENDING' CLAUDE.md AGENTS.md .claude/CLAUDE.md docs/ai-development-flow.md .agents/prompt-*.md
  ```

  Expected: all required references resolve to intended artifacts; deferred
  design references are only marked mandatory after Task 5 completes.

- [x] **Step 2: Verify ERP-neutral wording and protected rules**

  ```bash
  rg -n -i 'veterinary|clinic|animal patient|Member|OWNER|rtk git|rust token killer' docs/ai-development-flow.md apps/api/docs docs/testing docs/DESIGN.md 2>/dev/null || true
  git diff main...HEAD --check
  ```

  Expected: no copied SIRKULASI domain/tooling assumptions; unrelated historical
  docs outside this plan are not modified.

- [x] **Step 3: Run quality gates**

  ```bash
  bun run check:workflow
  bun run gate
  git status --short --branch
  ```

  Expected: workflow check and applicable gate pass; worktree is clean.

  Evidence: `bun run check:workflow` passed; `bun run gate` passed with
  shared 283 tests, API architecture 20 tests, and frontend logic 672 tests.
  Historical superpowers plans still contain legacy `rtk git` examples; active
  workflow files and newly added ERP docs contain no RTK instruction. Those
  historical plans are outside this documentation-flow change scope.

- [x] **Step 4: Whole-branch review**

  Request review for the complete merge-base-to-HEAD range. Resolve critical and
  important findings, rerun affected verification, and record the review result
  in this plan or a verification report.

  Evidence: whole-branch review approved after resolving broken Purchase links
  and the import-pipeline Redis/queue test-strategy conflict; final review
  result `APPROVED`.

- [ ] **Step 5: Finish branch**

  Use `finishing-a-development-branch` only after all phase evidence and review
  findings are closed. Do not merge, push, or create a PR without the user's
  explicit integration choice.

## Global constraints

- No application-code, database-schema, API behavior, or shared DTO changes.
- `docs/ai-development-flow.md` remains the sole canonical lifecycle source.
- Preserve the six-line `workflow-contract` block exactly.
- Keep `CLAUDE.md` Communication Rules, CodeGraph, and Karpathy Guidelines.
- No RTK instructions or copied SIRKULASI/veterinary/tenant assumptions.
- `.agents/skills/` remains canonical; mirrors must stay byte-identical or
  symbolic-link-equivalent as checked by `bun run check:workflow`.
- Every completed phase gets its own coherent commit and fresh verification.
- Task 5 cannot create design artifacts until its decision checkpoint is
  explicitly approved.
- Task 6 must extend, not contradict, `docs/conventions/testing-policy.md`.

## Task 8: Close skill-level DEV Flow gaps (Phase G)

**Files:**
- Modify: `.agents/skills/backend-dev-flow/SKILL.md`
- Modify: `.agents/skills/frontend-dev-flow/SKILL.md`
- Modify: `.agents/skills/writing-plans/SKILL.md`
- Modify: `.agents/skills/executing-plans/SKILL.md`
- Modify: `.agents/skills/subagent-driven-development/SKILL.md`
- Modify: `.agents/skills/module-documentation/SKILL.md`
- Modify: `.agents/skills/systematic-debugging/SKILL.md`
- Modify: `.agents/prompt-execution.md`, `CLAUDE.md`, `.claude/CLAUDE.md`
- Maintain byte-identical `.claude/skills/` mirrors.

- [x] **Step 1: RED pressure scenarios** — baseline review confirmed that a
  plan could omit task-level skill annotations, executors could proceed without
  an annotation audit, and UI work had no explicit provisional fallback while
  `docs/DESIGN.md` is deferred.
- [x] **Step 2: Strengthen orchestrators** — backend/frontend maps now include
  preflight, consumer fork, TDD scope, RBAC, conditional skills, evidence, and
  fixed review gates.
- [x] **Step 3: Strengthen plan/execution handoff** — plans require `Required
  skills` and `Verification` annotations; executors stop on missing/PENDING
  mode or missing annotations; STEP mode checkpoints are explicit.
- [x] **Step 4: Add module UIT contract** — user-facing scopes require a
  `docs/testing/<scope>-fe-uit.md` checklist or an explicit backend-only N/A.
- [x] **Step 5: Add integration-boundary debugging** — PostgreSQL/Redis/queue
  failures distinguish sandbox isolation from application defects.
- [x] **Step 6: Verify mirrors and workflow** — `bun run check:workflow` and
  `git diff --check` must pass before commit.

## Coverage review

| Roadmap phase | Plan task | Acceptance evidence |
|---|---|---|
| A Canonical flow core | Task 1 | Quick entry, Phase 0–3, mode/prerequisite gates and contract block check |
| B Operational tables | Task 2 | BE/FE tables, diagrams, parallelism and skill mirror checks |
| C TDD/review/verification/recovery | Task 3 | RED/GREEN, evidence, command matrix, DoD, recovery and anti-pattern checks |
| D Module documentation | Task 4 | Global docs, Purchase PO pilot contract, and source-of-truth/contract checks |
| E Frontend design system | Task 5 | User-approved rules, docs, JSON/config, frontend check |
| F Testing playbook | Task 6 | Browser/API/import/queue recipes and references to testing policy |
| Integration | Task 7 | workflow check, gate, clean diff, whole-branch review |
