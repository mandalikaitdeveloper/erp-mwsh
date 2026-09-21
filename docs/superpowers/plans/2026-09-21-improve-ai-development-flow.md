# AI Development Flow ERP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyelaraskan instruksi AI development ERP dengan workflow referensi tanpa membawa identitas produk SIRKULASI atau instruksi RTK.

**Architecture:** `docs/product-context.md` menjadi satu sumber domain ERP lintas deployment. `CLAUDE.md`, `AGENTS.md`, dan `.claude/CLAUDE.md` hanya merutekan agent ke canonical lifecycle, product context, dan dua template handoff; `docs/ai-development-flow.md` tetap pemilik lifecycle. Template brainstorming dan execution memisahkan pemilihan mode dari authoring plan.

**Tech Stack:** Markdown, Bun, Git, existing `scripts/check-workflow.ts`.

## Execution Context

- Execution mode: `FULL EXECUTION`
- Executor: `Codex inline`
- Base branch: `main`
- Contract commit: N/A — documentation workflow change only

---

## File structure

| File | Responsibility |
| --- | --- |
| `docs/product-context.md` | Canonical identity, vocabulary, domain boundaries, implementation-status and documentation authority for ERP. |
| `.agents/prompt-brainstorming.md` | Prompt template for design/spec/plan; records `PENDING` execution mode only. |
| `.agents/prompt-execution.md` | Prompt template for executing an approved plan after the user selects a mode. |
| `CLAUDE.md` | Root agent guidance, with protected Communication Rules, CodeGraph, and Karpathy sections retained verbatim. |
| `AGENTS.md` | Entry-point routing for AGENTS-compatible agents. |
| `.claude/CLAUDE.md` | Claude-specific canonical-flow and host-compatible parallel-dispatch guidance, without RTK. |

### Task 1: Establish ERP product context

**Files:**
- Create: `docs/product-context.md`
- Reference: `docs/purchase/PRD.md`, `docs/purchase/business-flow.md`, `apps/api/src/modules/application/`, `packages/shared/src/`

- [ ] **Step 1: Inventory verified ERP domains and their sources**

  Derive the initial implemented-domain list only from module roots and existing
  documentation: activity-log, auth/me, forecast, inventory, master, outlet,
  purchase, RBAC, suppliers, user, and warehouse. Do not list production or
  sales as implemented unless an inspected source proves it.

  Run:

  ```bash
  find apps/api/src/modules/application -mindepth 1 -maxdepth 1 -type d -print | sort
  find packages/shared/src -mindepth 1 -maxdepth 1 -type d -print | sort
  ```

  Expected: both inventories are available as evidence for the document.

- [ ] **Step 2: Create the canonical product-context document**

  Write `docs/product-context.md` with these sections and constraints:

  ```markdown
  # ERP Product Context

  ## Product Identity And Deployment Scope
  ## Domain Vocabulary
  ## Domain Boundaries And Source Of Truth
  ## Authorization And Audit Boundary
  ## Implementation Status
  ### Implemented and verified domains
  ### Target or unverified domains
  ## Documentation Authority
  ```

  State that `ERP` is the product identity. Mandalika, Flamboyan, and
  Performance are possible deployments/organizations, not hard-coded tenants,
  brands, or authorization scopes. Define business terms only where verified;
  point purchase rules to its PRD/business flow. Mark every capability as
  implemented/verified or target/unverified. Establish that product context
  owns product vocabulary and cross-domain invariants, while feature specs and
  technical conventions own their respective scopes.

- [ ] **Step 3: Verify context is neutral and evidence-bounded**

  Run:

  ```bash
  rg -n -i 'sirkulasi|veterinary|clinic|animal patient' docs/product-context.md
  rg -n 'Implemented and verified|Target or unverified|Documentation Authority' docs/product-context.md
  ```

  Expected: first command returns no matches; second command returns all three
  status/authority headings.

- [ ] **Step 4: Commit the product context**

  ```bash
  git add docs/product-context.md
  git commit -m "docs: add ERP product context"
  ```

### Task 2: Formalize brainstorming and execution handoffs

**Files:**
- Create: `.agents/prompt-brainstorming.md`
- Create: `.agents/prompt-execution.md`
- Reference: `docs/ai-development-flow.md`, `docs/product-context.md`

- [ ] **Step 1: Align the brainstorming template with ERP context**

  Ensure `.agents/prompt-brainstorming.md` requires reading `AGENTS.md`,
  `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/ai-development-flow.md`, and
  `docs/product-context.md` for product-domain work. It must use one question
  at a time, preserve the spec-review gate, and embed exactly this execution
  context in plans:

  ```markdown
  ## Execution Context
  - Execution mode: `PENDING`
  - Executor: `PENDING`
  ```

  It must explicitly prohibit execution-mode selection before plan approval.

- [ ] **Step 2: Align the execution template with ERP context**

  Ensure `.agents/prompt-execution.md` requires an approved spec and plan,
  validates the plan's execution context, and stops for a user mode choice when
  it is missing or `PENDING`. Preserve these exact choices:

  ```text
  1. FULL EXECUTION — jalan sampai selesai. Stop hanya blocker nyata.
  2. STEP-BY-STEP — stop setelah setiap phase/layer.
  ```

  It must distinguish mode from executor, require the applicable plan skills,
  and retain verification/review gates.

- [ ] **Step 3: Verify template consistency**

  Run:

  ```bash
  rg -n 'docs/product-context\.md|Execution mode: `PENDING`|FULL EXECUTION|STEP-BY-STEP' .agents/prompt-brainstorming.md .agents/prompt-execution.md
  rg -n -i 'sirkulasi|veterinary|clinic' .agents/prompt-brainstorming.md .agents/prompt-execution.md
  ```

  Expected: the first command finds each required handoff invariant; the second
  command returns no matches.

- [ ] **Step 4: Commit the templates**

  ```bash
  git add .agents/prompt-brainstorming.md .agents/prompt-execution.md
  git commit -m "docs: add AI workflow handoff prompts"
  ```

### Task 3: Route all agent entry points to the ERP workflow

**Files:**
- Modify: `CLAUDE.md`
- Modify: `AGENTS.md`
- Modify: `.claude/CLAUDE.md`
- Reference: `docs/ai-development-flow.md`, `docs/product-context.md`, `.agents/prompt-brainstorming.md`, `.agents/prompt-execution.md`

- [ ] **Step 1: Update root `CLAUDE.md` without changing protected content**

  Add a `Product Context` section directing product-domain work to
  `docs/product-context.md`. Retain the complete existing `Communication
  Rules`, `CodeGraph`, and `Coding Guidelines (Karpathy)` sections verbatim.
  In Development workflow, add the two prompt-template entry points and
  clarify that the bounded block in `docs/ai-development-flow.md` remains
  canonical. Add a `Frontend Design System (apps/web/ UI/UX)` section that
  requires `docs/DESIGN.md` before UI work, but states the document and its
  machine-readable artifacts are pending a separate approved task. Do not add
  RTK instructions.

- [ ] **Step 2: Update `AGENTS.md` for ERP-specific entry routing**

  Keep ERP package names and orientation. Add product-context ownership,
  prompt-template paths, and the rule that authors leave execution mode
  `PENDING` until plan approval; executors must obtain an explicit mode before
  implementation. Keep `.agents/skills/` canonical and `.claude/skills/`
  byte-identical mirror requirements.

- [ ] **Step 3: Replace only the Claude workflow-routing content**

  In `.claude/CLAUDE.md`, document canonical flow, product-context routing,
  prompt-template routing, and host-compatible parallel dispatch. Preserve the
  existing backend/frontend SOP design-time references and testing scope. Do
  not insert an RTK header, RTK command list, package-manager substitutions, or
  any instruction that assumes a specific delegation tool exists.

- [ ] **Step 4: Verify required language and protected/root content**

  Run:

  ```bash
  rg -n '## Communication Rules|## CodeGraph|## Coding Guidelines \(Karpathy\)|docs/product-context\.md|prompt-brainstorming\.md|prompt-execution\.md' CLAUDE.md AGENTS.md .claude/CLAUDE.md
  rg -n -i 'rtk \(|rtk git|rust token killer|sirkulasi|veterinary' CLAUDE.md AGENTS.md .claude/CLAUDE.md
  ```

  Expected: first command finds the protected root headings and all routing
  references; second command returns no matches.

- [ ] **Step 5: Commit routing documentation**

  ```bash
  git add CLAUDE.md AGENTS.md .claude/CLAUDE.md
  git commit -m "docs: align ERP AI development workflow"
  ```

### Task 4: Run workflow regression checks and review the documentation diff

**Files:**
- Verify: `docs/product-context.md`, `.agents/prompt-brainstorming.md`, `.agents/prompt-execution.md`, `CLAUDE.md`, `AGENTS.md`, `.claude/CLAUDE.md`
- Verify: `scripts/check-workflow.ts`

- [ ] **Step 1: Run the canonical workflow check**

  Run:

  ```bash
  bun run check:workflow
  ```

  Expected: exit 0 and `workflow-check: 0 error`. Investigate and correct any
  skill mirror or workflow-contract error; do not modify the six-line canonical
  block unless the approved scope explicitly requires it.

- [ ] **Step 2: Inspect the complete change for scope and wording**

  Run:

  ```bash
  git diff main...HEAD --check
  git diff main...HEAD -- CLAUDE.md AGENTS.md .claude/CLAUDE.md docs/product-context.md .agents/prompt-brainstorming.md .agents/prompt-execution.md
  ```

  Expected: no whitespace error; changes contain only workflow/context/template
  documentation and no application-code changes.

- [ ] **Step 3: Record verification evidence and commit any review-only correction**

  Add a concise verification note to the implementation record only if a
  correction is needed. If none is needed, do not create a no-op commit.

## Coverage review

| Spec requirement | Implementing task |
| --- | --- |
| Preserve Communication Rules, CodeGraph, Karpathy | Task 3, steps 1 and 4 |
| Adapt reference workflow without RTK | Task 3, steps 1–5 |
| Neutral ERP product context | Task 1 |
| Prompt handoffs and deferred mode selection | Task 2 |
| UI design-doc prerequisite only | Task 3, step 1 |
| Workflow and wording verification | Task 4 |

## Global constraints

- Do not modify application code, database schema, shared DTO contracts, or
  `docs/ai-development-flow.md`'s six-line workflow-contract block.
- Do not create `docs/DESIGN.md`, `docs/design.rules.json`, or
  `.design-config.ts`; they are explicitly deferred.
- Do not add RTK instructions or references.
- Preserve protected root sections verbatim; any edit inside them is a scope
  failure.
- Treat the existing untracked prompt files as intended scope, not disposable
  generated files; inspect their contents before staging.

## Execution record

- 2026-09-21: user selected `FULL EXECUTION`; executor recorded as `Codex inline`.
- Tasks 1–3 completed in commits `2275ea0`, `c519fb7`, and `774b71f`.
- Task 4 found one trailing whitespace in the design spec. The whitespace was
  removed before the final workflow and diff checks were repeated.
- Whole-branch review required canonical-flow and dev-flow-skill consistency
  fixes: removed stale RTK wording and default-mode behavior, required an
  explicit execution mode, and preserved canonical/mirror parity.
