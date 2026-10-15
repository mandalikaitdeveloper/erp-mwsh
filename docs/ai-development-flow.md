# AI Development Flow

Canonical lifecycle, execution-mode semantics, prerequisite gates, per-layer
skill routing, review, and completion-evidence authority for ERP.
`CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, and `GEMINI.md` route to this
document instead of duplicating its procedures — update it first if any of
those files disagree with it.

Branch model: **trunk-based, `main` only.** `dev` and `staging` are not
required stages in this repo. If they are introduced later, extend §2 (branch
resolution) and `scripts/check-protected-branch.ts`'s protected-ref set
instead of assuming this document already covers them.

## 1. Authority and entry points

This document owns phase order, branch/base/PR resolution, execution-mode
selection, database/shared-contract prerequisites, parallel-track rules,
per-layer skill loading, reviews, and completion evidence. `CLAUDE.md` and
`.claude/CLAUDE.md` keep Communication Rules, CodeGraph guidance, Coding
Guidelines, and parallel-dispatch mechanics — those are not lifecycle content
and stay where they are.

`.agents/skills/` is the canonical skill source; `.claude/skills/` mirrors
every local `SKILL.md` for Claude-compatible tooling byte-for-byte. Update
`.agents/skills/` first, then mirror.

Hosting-platform instructions, permissions, and actual tool capabilities take
priority over this document. Use native skill invocation when available;
otherwise read the full `SKILL.md` and its referenced files through supported
file tools. A missing mandatory skill blocks the dependent work — it is not
permission to improvise the procedure.

The bounded block below is the authority for these six routing facts, checked
by `scripts/check-workflow.ts`. Surrounding prose explains their evidence and
scope; detailed layer tables still determine which technical skills apply. Do
not maintain a second independent routing registry.

<!-- workflow-contract:start -->
Prerequisites: database -> shared-contract -> parallel-consumers
Shared skills: backend-schema-dto, frontend-schema-dto
Layer protocol: load -> implement -> verify -> checkpoint
Modes: 1 = FULL EXECUTION, 2 = STEP-BY-STEP
BE entry: feature-context-load -> backend-dev-flow
FE entry: feature-context-load -> frontend-dev-flow
<!-- workflow-contract:end -->

## 2. Branch and PR resolution

1. Resolve branch base and PR target from explicit task instructions first.
2. Otherwise, base and target are `main` — this repo has no `dev`/`staging`
   branch today.
3. `start-feature` creates `feature/*`, `bugfix/*`, or `hotfix/*` branches
   from `main`. No design or code lands before that branch is active, except
   §3.1 fast-path work.
4. If a task explicitly asks for a different base (e.g. a future `dev`
   branch once one exists), follow the explicit instruction and state that
   the branch model has been extended for that task — do not silently adopt
   it as the new default here.

## 3. Execution mode: Full execution and Step-by-step

`backend-dev-flow` and `frontend-dev-flow` own the exact prompt text and
per-row behavior — read their "Execution Mode" section for the literal
wording; this section states the semantics only, so the two do not drift
into two competing implementations of the same choice.

Before the first implementation layer, the execution handoff must record an
explicit user choice: `Execution mode? 1 = Full execution, 2 = Step-by-step.`
A bare `1` means **Full execution** and a bare `2` means **Step-by-step**. A
missing or `PENDING` mode stops execution until the user chooses; agents must
not infer a mode from the CLI, executor, prior session, or silence.
Mode applies to the current user task, is inherited by every orchestrator and
sub-skill spawned under it, and lower layers do not ask again. The user can
change it explicitly at any time.

**Full execution** removes routine per-layer approval pauses: the
orchestrator announces `Invoking <skill> for <Layer>.` and proceeds
immediately, without waiting for a reply — except at the two fixed gate rows
(security review, code review), where it stops after presenting findings and
waits for explicit go-ahead before the next layer or before applying a
review fix. When the plan's Execution Context records
`Executor: orchestrated-pipeline`, the go-aheads are supplied without a
human, as defined in the `orchestrated-pipeline` skill: applying a review fix
is authorized by the coordinator's `receiving-code-review` disposition of
that finding; closing a track's security-review row is authorized by that
same disposition of the worker's security findings; proceeding past the
code-review row, and past the track as a whole, is authorized by an
`APPROVED` verdict from the cross-agent review loop, or, once the review cap
is reached, by a loop whose only open findings are low and are recorded as
accepted risk. High or medium findings still open after the review cap stop
to the user. It does not remove required skills, branch isolation, TDD where
`docs/conventions/testing-policy.md` requires it, the database/shared-contract
gate, or fresh verification. It still stops for material ambiguity, missing
authority, a failed baseline, a destructive action, or an unresolved external
blocker — an ordinary implementation failure is diagnosed under
`systematic-debugging`, not labeled a blocker.

**Step-by-step** uses the same announce line before every row, gates
included, with no exception: stop and wait for explicit approval before
writing any file for that row. At the two fixed gate rows this means two
separate pauses — immediately after the announcement, before running the
review, and again after the review presents its findings, before continuing.
Independent tracks (BE/FE) have independent checkpoints — approving one track
does not approve the other. A controller collects worker reports and manages
approval; workers do not approve themselves or treat silence as approval.

### 3.1 Quick Entry Decision

Classify the request before selecting implementation skills:

| Request shape | First path | Stop condition |
|---|---|---|
| Fast path: small, well-scoped, reversible change with evident intent and no escalation trigger | Read minimal affected context → implement → verify per `docs/conventions/testing-policy.md` | Stop when the requested outcome is verified, or escalate when a trigger appears |
| Product feature/module/behavior change | `start-feature` → `brainstorming` → spec → plan | Stop before implementation until spec and plan are approved |
| Bug or unexpected behavior | `systematic-debugging` → evidence → scoped fix plan | Stop when root cause is unclear or baseline is failing |
| Documentation/config/tooling | Context and branch gate → scoped plan → artifact verification | Stop on missing authority or unclear scope |
| Review/audit | Applicable review skill → findings → remediation decision | Stop before applying unclear feedback |
| Investigation/report | Read-only context load → evidence report | Stop when evidence cannot support the claim |

Check the fast path first; it applies to feature, bug, and documentation/config
requests alike. Fast path skips `start-feature`, brainstorming, spec, plan,
execution-mode selection, and §3.2; it may run on the current branch. On `main`,
create a `feature/*` or `bugfix/*` branch before committing, because pushes to
`main` are blocked. It never skips testing policy, and a PR that changes
`apps/api` or `apps/web` production source still needs the security evidence
required by `bun run check:security`. State the chosen path in one line before
editing; the user may override it. This rule takes precedence over skill text
that requires those steps for every change. Escalate to the matching full path when the change
touches Prisma schema/migrations, `@erp/shared` contracts, RBAC/auth/security,
transactions/concurrency/data integrity, cross-module behavior, destructive
operations, or business rules whose interpretations differ materially, or when
a bug's root cause is not evident. Classify by risk, not by whether behavior
changes.

If a request spans independent subsystems, split it into separate specs/plans
before implementation. Do not infer a product-domain rule from a deployment
name; read `docs/product-context.md` first.

### 3.2 Phase 0 — Session And Branch Gate

Before design or code:

1. Load `using-superpowers`, then `start-feature` for a new feature/design
   session; use `systematic-debugging` for a bug.
2. Read `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, this document, and
   `docs/product-context.md` for product-domain work.
3. Inspect branch/status and confirm `main` as base unless the task explicitly
   names another base. Design and code require an allowed feature/bugfix/hotfix
   branch.
4. Establish baseline evidence before implementation. A failed baseline stops
   the task; it is not silently attributed to the change.

### 3.3 Phase 1 — Design Or Debug

Feature work follows `brainstorming`: context → one question at a time →
approaches → staged design → approved spec → spec review. Bug work follows
`systematic-debugging`: reproduce → investigate root cause → compare working
patterns → test one hypothesis → implement one fix → verify. Do not mix the
two paths or write production code before their required evidence exists.

### 3.4 Phase 2 — Contract Lock

After spec and plan approval, complete the database and shared-contract gates in
§5. Record either migration/generation evidence or an inspected no-change
decision. Author and test the shared Zod contract in `@erp/shared`, commit it,
and hand that commit to both consumer tracks. Contract drift pauses affected
consumers until the shared contract and downstream evidence are refreshed.

### 3.5 Phase 3 — Plan And Execution Setup

`writing-plans` creates bite-sized tasks with exact files, dependencies,
required skills, verification, and commit boundaries. The plan records:

```markdown
## Execution Context
- Execution mode: `PENDING`
- Executor: `PENDING`
```

The execution handoff asks the user to choose `1 = FULL EXECUTION` or
`2 = STEP-BY-STEP`. Empty/PENDING mode stops execution; executor identity never
fills the mode implicitly. Worktree preference is resolved before writing files.

## 4. Canonical lifecycle

Context and branch -> Design -> Contract decisions when relevant -> Plan ->
Database gate -> Shared Schema/DTO gate -> BE and FE tracks -> Integration ->
Security/code review closure -> Fresh quality gates -> Final commit -> Push
branch -> PR -> Inspect CI and review status.

Intermediate commits are allowed for coherent units and required at the
shared-contract handoff; they do not imply feature completion. Local hooks
(lefthook) remain enabled throughout — mode never disables them.

## 5. Sequential database and shared-contract gate

For module implementation, after spec and plan are approved:

1. One owner loads `backend-database` and completes the required model,
   migration, `prisma generate`, and verification work. If the existing
   schema already covers the need, record the inspected model and why no
   change is required — do not invent a migration to satisfy this step.
2. One shared-contract owner loads BOTH `backend-schema-dto` and
   `frontend-schema-dto`. The former owns canonical authoring in
   `@erp/shared` and backend re-exports; the latter covers frontend
   consumption and form-only `.extend()` boundaries.
3. Apply the applicable type-safety/testing skills and test shared
   validation, normalization, boundary cases, and serialization semantics.
   Do not duplicate the wire schema in the frontend or leak Prisma runtime
   types into it.
4. Verify and commit the shared contract; record the database-gate result
   and the contract commit both tracks will reference.
5. Only then do BE and FE consumer implementation proceed concurrently.

This supersedes any looser reading that lets required database work keep
running alongside FE after the schema commit. If no prerequisite changes are
needed, explicitly verify the existing prerequisite and record its commit —
an empty commit is not required.

## 6. Parallel tracks and per-layer skill loading

Entry:

- Backend track -> `backend-dev-flow` (Database -> Schema/DTO -> Service ->
  Controller/Routes -> Testing; continuous `backend-type-safety`; terminal
  `backend-security-review` / `backend-code-review`; `backend-import-pipeline`
  / `backend-export-csv` / `backend-sheet-sync` / `rbac-permissions` when
  triggered).
- Frontend track -> `frontend-dev-flow` (Schema/DTO -> Service ->
  Query-hooks -> UI; continuous `frontend-type-safety`; testing under
  `docs/conventions/testing-policy.md`; terminal `frontend-security-review` /
  `frontend-code-review`; `rbac-permissions` / `component-refactoring` when
  triggered).

Every layer follows: resolve applicable skills -> load full instructions ->
implement under those instructions -> verify -> review/checkpoint -> next
layer. A skill already fully loaded and still available in context need not
be reread mechanically; a new agent, a resumed context without the
instructions, or a changed skill file requires loading again. Naming a skill
in a report is not proof it was loaded or followed.

Plans and dispatch prompts carry exact task/file ownership, required skills
(see root `CLAUDE.md`'s "Plan Task Skill Annotations"), working directory,
execution mode, contract commit, dependencies, and expected evidence. Respect
actual tool/concurrency limits; queue independent tasks when slots are
unavailable. Parallel implementation requires disjoint ownership — shared
registry/schema edits serialize. Contract changes pause affected consumers
until reverification and a new contract handoff. Integration waits for both
tracks.

**Contract-First Fork Point:** database verification (including required
migration/generation) and the tested shared schema commit complete before
consumer implementation. If no database change is needed, record that result.
After this handoff BE services/controllers and FE services/hooks/UI run in
parallel. FE does not wait for backend endpoint implementation or a running API.
Contract changes reopen the prerequisite checks for affected consumers.

### 6.1 Backend Development Flow

```text
feature-context-load
  -> backend-dev-flow
  -> backend-database
  -> backend-schema-dto + backend-type-safety + backend-testing
  -> backend-service + backend-type-safety + backend-testing
  -> backend-controller-routes + backend-type-safety + backend-testing
  -> backend-security-review
  -> backend-testing final gate
  -> backend-code-review
```

| Layer | Input gate | Required output | Verification |
|---|---|---|---|
| Context | Approved task, branch, database/shared evidence | Neighbor code, contract, gotchas, ownership | Context record in plan |
| Database | Existing model inspection or approved change | Model, index, migration/generation or no-change evidence | Prisma validation and migration check |
| Schema/DTO | Database result | Canonical shared schemas and BE re-exports | Shared validation, serialization, typecheck |
| Service | Schema contract | Transactional business logic and typed DB access | Unit/service tests, race/N+1 review |
| Controller/routes | Service contract | Validated Hono handlers/routes, auth, status codes | Route integration tests, 401/403/error cases |
| Security | Complete BE implementation | Findings resolved and re-reviewed | `backend-security-review` evidence |
| Testing/review | Security closure | Full focused and integration coverage | `bun test`, `backend-code-review` |

Conditional backend skills (`backend-import-pipeline`, `backend-export-csv`,
`backend-sheet-sync`, `rbac-permissions`) are inserted only when their trigger
exists; each trigger and verification is recorded in the plan.

### 6.2 Frontend Development Flow

```text
feature-context-load
  -> frontend-dev-flow
  -> frontend-schema-dto + frontend-type-safety
  -> frontend-service + frontend-type-safety + frontend-testing
  -> frontend-query-hooks + frontend-type-safety + frontend-testing
  -> route entry + frontend-ui-design + visual/browser verification
  -> frontend-security-review
  -> frontend-testing logic gate
  -> frontend-code-review
```

| Layer | Input gate | Required output | Verification |
|---|---|---|---|
| Context | Shared contract and database evidence | FE neighbors, route/feature paths, gotchas | Context record in plan |
| Schema/DTO | Tested `@erp/shared` contract | Direct shared imports and form-only extensions | Schema/form tests and typecheck |
| Service | Shared DTO | SSR-safe `apiFetch` functions with explicit returns | Focused service tests |
| Query/hooks | Stable service functions | One queryOptions factory and separated hooks | Query/hook tests and cache/error cases |
| Route/UI | Query interfaces | Thin route, responsive UI, forms/dialogs/tables | Browser/visual verification |
| Security/testing/review | UI complete | Findings resolved, logic/UI gates complete | `test:logic`, applicable `test:ui`, code review |

Frontend does not wait for backend consumer service/controller/routes or a
running API after the shared contract handoff. `rbac-permissions` and
`component-refactoring` are conditional rows, not universal prerequisites.

### 6.3 Sequential And Parallel Rules

Remain sequential for database → shared contract, dependent layers, shared
registries, same-file writers, and test-before-implementation. Parallelize
disjoint BE/FE consumer work after both prerequisite gates, independent module
documentation files, and isolated test files. Task numbers are labels, not
dependencies; two writers never edit the same file concurrently without an
explicit coordination decision.

## 7. Reviews and evidence

Maintain an inspectable task/layer record in the implementation plan or an
associated verification report — not a new orchestration service. Record:

- Task, layer, owner, mode, base and contract commit, touched files.
- Applicable skills and SOP rules; `N/A` decisions with reasons.
- Implementation locations satisfying each rule and the evidence supporting
  it.
- Commands run, exit results, tested content/commit, and required RED/GREEN
  evidence.
- Security and code-review findings, resolution and re-review status.
- Human checkpoint approval in STEP-BY-STEP mode.
- Unavailable checks, remaining risks, and the justified readiness status.

Close track security/code reviews first, then a whole-branch integration
review covering the complete change range. Reviewers inspect code/evidence
rather than trusting implementer summaries. Reopen affected checks after
subsequent edits.

## 8. Automated gates

- **Git protection:** `scripts/check-protected-branch.ts` validates
  destination refs being pushed (including refspec pushes and detached
  HEAD), not just the current branch name. Protected refs are hardcoded —
  currently `refs/heads/main` only, matching the trunk-based model in this
  document's header. Local hooks can be bypassed (`--no-verify`); they are
  not a substitute for server-side branch protection.
- **CI:** SOP Gate runs conventions, architecture, typecheck, shared tests and
  frontend logic tests, plus root workflow validation, tooling tests/typecheck
  and BE-FE parity. The independent `frontend-ui` job runs existing component
  tests. Backend integration and dedicated Purchase migration jobs use isolated
  PostgreSQL/Redis environments. The independent `SECURITY QUALITY` job runs
  `bun run check:security`: changed-file BE/FE high-confidence scans plus the
  committed evidence gate for `backend-security-review` and
  `frontend-security-review`. It does not replace manual security review; all
  jobs and required evidence must pass before merge.
- **Workflow/skill consistency:** `bun run check:workflow`
  (`scripts/check-workflow.ts`) verifies canonical (`.agents/skills/`) vs.
  mirror (`.claude/skills/`) byte parity, the six-line workflow-contract block
  in this document, `.gemini/settings.json` guideline validity, and the
  `codex-tools` / `copilot-tools` / `gemini-tools` platform-mapping mirrors.
  CI runs this check. Run it locally after skill edits as well; a nonzero exit
  is a defect to fix.

CI pass does not independently prove human acceptance. `SECURITY QUALITY`
requires the manual review evidence marker but cannot evaluate the full
checklist's intent; reviewers must still inspect the evidence and findings. A
successful build does not prove UI behavior — UI changes still need applicable
browser/manual verification.

## 9. TDD And Per-Task Review

Apply `docs/conventions/testing-policy.md` first. Backend, shared contracts,
frontend service/hooks/logic follow RED → focused implementation → GREEN →
refactor → fresh verification. Presentation-only UI uses visual/browser
verification without mandatory component unit tests. With delegated work, the
order is specification-compliance review → fixes/re-review → code-quality
review → fixes/re-review → task completion.

## 10. Whole-Track And Whole-Branch Review

Track reviews cover security, testing evidence, type safety, conditional skills,
and the layer-specific code review. After BE/FE work lands, invoke
`requesting-code-review` on the complete merge-base-to-HEAD range. Process each
finding through `receiving-code-review`: read → understand → verify → evaluate
→ implement → re-review. Record base SHA, contract commit, owner, mode, files,
commands, results, visual evidence, findings, fixes, and remaining risks in the
plan or verification report.

Optional cross-agent review: when a second CLI from another model family is
available (Codex CLI, Claude Code, AGY CLI), follow `.agents/prompt-review.md`.
Run it read-only on the approved plan before execution and on the
merge-base-to-HEAD diff before finish, in a new session that did not build the
code. Save replies under `docs/superpowers/reviews/` and arbitrate them through
`receiving-code-review`. It adds an independent reviewer; it does not replace the
reviews and gates above. Under `Executor: orchestrated-pipeline` it is
mandatory at four stages — spec, plan, per-track code, whole branch — with a
cap of 5 rounds per stage, as defined in the `orchestrated-pipeline` skill.

## 11. Verification Gate

Invoke `verification-before-completion` before a completion claim, final
commit, push, PR, or branch finish:

1. Identify the command that proves the claim.
2. Run it fresh and read its exit status.
3. Verify requirements separately from test success.
4. Distinguish cache hits from fresh execution.
5. State only what current evidence proves.

Schedule verification to prevent avoidable repeats:

Apply `docs/conventions/testing-policy.md` **Bounded execution and verification**
for incremental corrections, documentation-only changes, runner shutdown and
explicit test-target enforcement. Preserve required CI and delivery gates.

- Before a long suite, check `bun --version`, the repository's declared runtime,
  and support for the script's CLI flags. Set `NODE_ENV=test` before Bun starts;
  verify isolated database/Redis targets and required backups before writes.
  If the installed CLI cannot run the entrypoint, record that failure and prove
  equivalent test coverage explicitly; do not silently skip files or change
  project scripts to accommodate an older local runtime.
- Complete affected type/convention checks and focused regressions before
  broad integration suites. Root and workers agree which runner owns each
  check; reuse fresh evidence for unchanged code and the same test environment.
- Run required broad gates after implementation and blocking review fixes
  stabilize. Rerun a passing gate only when relevant code, contracts, dependencies,
  configuration, test environment, or unresolved failures invalidate its evidence.
  Documentation-only edits use the documentation gates below, without repeating
  unaffected application suites. Mandatory gates are not waived for speed.
- Investigate failures before changing assertions. Distinguish production bugs,
  fixture isolation, runtime mismatch and runner contention; preserve diagnostic
  logs and rerun the affected check after a demonstrated fix. Do not weaken tests
  or combine failed/overlapping runs into a full-suite PASS.
- Keep a compact verification ledger: owner, command, tested content, environment,
  exit status, evidence path and pending checks. Once the authorized scope and
  required gates are complete, report completion; avoid speculative scope growth.

For documentation/workflow changes, run `bun run check:workflow`,
`git diff --check`, reference scans, and the applicable convention/gate command.
For application changes, add the shared, API, frontend, browser, import/export,
queue, and migration checks required by their triggered skills.

## 12. Definition Of Done

A task is complete only when its approved requirement is implemented, scoped
verification is fresh and passing, applicable review findings are resolved, and
documentation is current. `Ready for PR` requires local checks and reviews for
submitted content. `Ready to merge` additionally requires current CI and branch
requirements. `Ready to deploy` requires configuration, migration, rollback,
and observability evidence. Passing a build or checklist alone never proves UI
behavior or deployment readiness.

## 13. Failure And Recovery Paths

| Failure | Required response |
|---|---|
| Baseline test fails | Stop, show evidence, and investigate before implementation |
| Test fails during implementation | Enter `systematic-debugging`; do not stack speculative fixes |
| Contract drift | Pause affected consumers, refresh shared contract gates and handoff |
| Parallel file conflict | Stop one writer, inspect both diffs, integrate sequentially |
| Unclear review feedback | Use `receiving-code-review` and clarify before implementing |
| Repeated failed fixes | Stop after the third failed attempt and question architecture |
| Final gate fails | Work is not complete; diagnose, fix with evidence, rerun fresh |
| Push/PR blocked | Preserve work and resolve branch/auth/divergence without skipping hooks |

## 14. Common Anti-Patterns

- Designing or coding before `start-feature` and branch confirmation outside
  the §3.1 fast path.
- Starting consumers before database evidence and a tested shared commit.
- Treating BE and FE consumers as one sequential chain after both gates pass.
- Creating local frontend wire schemas that mirror `@erp/shared`.
- Dispatching two writers to the same file without coordination.
- Writing production logic before observing a failing test where testing-policy
  requires TDD.
- Running code-quality review before specification-compliance review.
- Treating security review as equivalent to general code review.
- Claiming completion from stale output or a subagent report.
- Assuming root `gate` includes every package test suite.
- Pushing directly to protected branches outside the PR flow.

## 15. Skill Catalog By Role

### Lifecycle and execution

`using-superpowers`, `start-feature`, `brainstorming`, `systematic-debugging`,
`test-driven-development`, `module-documentation`, `writing-plans`,
`using-git-worktrees`, `dispatching-parallel-agents`,
`subagent-driven-development`, `executing-plans`, `orchestrated-pipeline`,
`requesting-code-review`, `receiving-code-review`,
`verification-before-completion`, and `finishing-a-development-branch`.

### Backend

`feature-context-load`, `backend-dev-flow`, `backend-database`,
`backend-schema-dto`, `backend-service`, `backend-controller-routes`,
`backend-type-safety`, `backend-security-review`, `backend-testing`,
`backend-code-review`, `backend-import-pipeline`, `backend-export-csv`, and
`backend-sheet-sync`.

### Frontend and cross-cutting

`frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`,
`frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`,
`frontend-security-review`, `frontend-testing`, `frontend-code-review`,
`component-refactoring`, `rbac-permissions`, `writing-skills`, and `compress`.

Load the exact skill before performing its work. This catalog routes work; it
does not replace skill contents.

## 16. Limits of assurance and readiness vocabulary

Require compliance evidence; never claim all models will always obey, all
defects are excluded, or production readiness follows from a checklist alone.

| Status | Required evidence |
| --- | --- |
| Implementation complete | Assigned scope implemented; unresolved verification is visible. |
| Ready for PR | Required local verification/reviews pass for submitted content. |
| Ready to merge | CI for current PR content passes; mandatory reviews and known branch requirements satisfied; no blocking findings. |
| Ready to deploy | Merge requirements plus relevant configuration, migration, rollback and observability checks completed. |

A draft PR used to expose work or a blocker must be labeled accordingly and
must not be reported ready for merge. No deploy-readiness claim follows
merely from completing a tooling or documentation change.

## 17. Testing scope

Follow `docs/conventions/testing-policy.md` before applying generic TDD
rules. Backend TDD remains mandatory. Frontend TDD targets shared schema
contracts, service, hooks, and meaningful logic; presentation components use
visual/browser verification without mandatory component unit tests. Existing
tests and quality gates remain required.
