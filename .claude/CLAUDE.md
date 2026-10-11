Communication rules (reply style) and CodeGraph guidance live in root
`CLAUDE.md` — they apply here too and are not repeated in this file.

## Product Context

Before brainstorming, specifying, planning, or implementing product-domain
work, read `docs/product-context.md`. It is the canonical source for ERP
identity, vocabulary, domain boundaries, and implementation-status terms. Do
not duplicate its rules here or describe target capability as implemented.

## Canonical Development Flow

**MUST read `docs/ai-development-flow.md` before feature, bug, plan, or
implementation work** — except fast-path work defined in root `CLAUDE.md`
"Development workflow". It owns phase order, execution-mode handoff, required
skill routing, dependencies, reviews, and verification. This file owns
parallel-dispatch constraints; each `SKILL.md` owns its exact procedure.

Read `.agents/prompt-brainstorming.md` for brainstorming/design/spec/plan work.
Read `.agents/prompt-execution.md` before executing an approved spec/plan.
Read `.agents/prompt-review.md` when reviewing another agent's plan or code.

## Parallel dispatch by default

When executing a multi-task plan, default to parallel dispatch for independent
tasks only after canonical phase/prerequisite gates pass. Respect actual tool
availability and concurrency limits; queue work when slots are occupied. Use
the host's supported delegation tools rather than assuming an Agent or Task
tool exists. When delegation is unavailable, execute inline under the same
review requirements.

Keep phases sequential and use parallel waves within phases. Sequential work
is required for data dependencies, same-file/section conflicts, dependent
layers, shared schemas/registries, and test-before-implementation under the
testing policy. If independent tasks touch different sections of one shared
file, obtain user approval once for concurrent editing unless already
authorized; otherwise serialize those edits. Disjoint independent work needs
no routine permission.

Give workers exact task/file ownership, working directory, skills, inherited
mode, prerequisite evidence, contract commit, and expected results. One
controller owns plan/evidence updates and human checkpoints; do not duplicate
delegated work. Follow `docs/ai-development-flow.md` for database/shared gates,
per-track STEP approval, FULL continuation, contract drift, and integration.
Task numbers express readability, not dependencies; consumer tracks may run in
parallel after both prerequisite gates. Required database work is never left
running across that fork.

### Shared test resources

- One controller assigns an exclusive test slot for each PostgreSQL database /
  Redis database pair. Record the owner, target, command and agent/session ID in
  the active plan or verification report before starting a runner. Root and
  workers must not run overlapping suites against the same pair, even with
  disjoint code ownership. Release the slot only after the process exits and
  cleanup completes; restore the backup after every dependent runner exits.
- An empty tool response does not mean dispatch failed or a worker is idle.
  Inspect agent status or the returned process handle before retrying a
  dispatch, launching a duplicate command or taking over its work.
- Before stopping a runner, identify its child processes. Stop the identified
  process tree and confirm all children exited before starting a replacement;
  killing only the orchestrator can leave tests running and corrupt shared logs.
- Use the known working execution context for local DB/Redis tests. Prisma CLI
  children require explicit validated DATABASE_URL, NODE_ENV and Redis targets;
  NODE_ENV=test alone does not prove that development .env was excluded. Stop
  before any migration if the resolved target differs from the authorized one.
- Serialize memory-heavy build/typecheck/architecture/full-suite gates when
  they compete for host resources. Continue independent edits or read-only
  reviews while a gate runs; do not repeat delegated tests merely to stay busy.
- Handoffs must state changed files, verification commands and exit results,
  unresolved checks, active process IDs and whether the test slot is released.
  A passing focused suite is not a passing full integration gate.
- Apply the bounded execution rules in `docs/conventions/testing-policy.md`.
  After a small correction, rerun affected checks, preserve valid unaffected
  evidence, and report full-suite baseline plus incremental results separately.

## Backend SOP — design-time

For any backend brainstorming/spec/plan under `apps/api/src/modules/**`, follow
the authoritative directive in the root `CLAUDE.md` section "Backend SOP —
design-time enforcement" and `docs/conventions/sop-design-rules.md`. The spec
and plan MUST include a complete **SOP Compliance** section.

## Frontend SOP — design-time

For any frontend brainstorming/spec/plan under `apps/web/`, follow the
authoritative directive in the root `CLAUDE.md` section "Frontend SOP —
design-time enforcement" and `docs/conventions/frontend-sop-design-rules.md`.
The spec and plan MUST include a complete **SOP Compliance** section.

## Frontend Design System (`apps/web/` UI/UX)

Before UI/UX component work, read `docs/DESIGN.md`. Its design rules and
machine-readable companion artifacts are pending a separate approved task; do
not claim they are already implemented or automatically enforced. Until then,
use `apps/web/src/styles.css`, `frontend-ui-design`, and
`docs/conventions/frontend-sop-design-rules.md` as the provisional operational
baseline and record browser/visual evidence.

## Testing scope

Follow `docs/conventions/testing-policy.md` before applying generic TDD rules.
Backend TDD remains mandatory. Frontend TDD targets shared schema contracts,
service, hooks, and meaningful logic; presentation components use
visual/browser verification without mandatory component unit tests. Existing
tests and quality gates remain required.
