# AI Development Flow

Canonical lifecycle, execution-mode semantics, prerequisite gates, per-layer
skill routing, review, and completion-evidence authority for ERP Flamboyan.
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
Guidelines, RTK command prefix, and parallel-dispatch mechanics — those are
not lifecycle content and stay where they are.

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
Modes: FULL EXECUTION, STEP-BY-STEP
BE entry: feature-context-load -> backend-dev-flow
FE entry: feature-context-load -> frontend-dev-flow
<!-- workflow-contract:end -->

## 2. Branch and PR resolution

1. Resolve branch base and PR target from explicit task instructions first.
2. Otherwise, base and target are `main` — this repo has no `dev`/`staging`
   branch today.
3. `start-feature` creates `feature/*`, `bugfix/*`, or `hotfix/*` branches
   from `main`. No design or code lands before that branch is active.
4. If a task explicitly asks for a different base (e.g. a future `dev`
   branch once one exists), follow the explicit instruction and state that
   the branch model has been extended for that task — do not silently adopt
   it as the new default here.

## 3. Execution mode: Full execution and Step-by-step

`backend-dev-flow` and `frontend-dev-flow` own the exact prompt text and
per-row behavior — read their "Execution Mode" section for the literal
wording; this section states the semantics only, so the two do not drift
into two competing implementations of the same choice.

Each dev-flow skill asks once, before its first layer (skipped if the user
already stated a mode for this session): whether this feature runs **Full
execution** or **Step-by-step**, defaulting to Full execution if unanswered.
Mode applies to the current user task, is inherited by every orchestrator and
sub-skill spawned under it, and lower layers do not ask again. The user can
change it explicitly at any time.

**Full execution** removes routine per-layer approval pauses: the
orchestrator announces `Invoking <skill> for <Layer>.` and proceeds
immediately, without waiting for a reply — except at the two fixed gate rows
(security review, code review), where it stops after presenting findings and
waits for explicit go-ahead before the next layer or before applying a
review fix. It does not remove required skills, branch isolation, TDD where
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

**Contract-First Fork Point:** once the shared Zod contract in `@erp/shared`
is committed, BE and FE are independent parallel tracks. FE does not wait for
the DB migration, `prisma generate`, or any BE service/controller/route file
— FE only imports from `@erp/shared`, never from `apps/api`. Do not gate FE
tasks behind a DB/migration task in a plan or dispatch unless a real data
dependency exists (FE needs a BE-generated value it cannot get any other way
— rare); verify before treating task-number order as a dependency chain.

```
Shared schema (@erp/shared) committed  ← the ONLY real fork point
        │
   ┌────┴─────────────────────────┐
   ▼                                ▼
BE track                          FE track (starts immediately)
DB migration ← gate, BE-only        │
   │                              split further by sub-domain,
   └─ Service → Controller/Route    file-disjoint (e.g. FE-FG ∥ FE-RM)
      split further by sub-domain,
      file-disjoint (e.g. BE-FG ∥ BE-RM)
```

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
- **CI:** two independent jobs in `.github/workflows/sop-gate.yml`. `sop-gate`
  runs `bunx turbo run gate` (conventions, architecture, typecheck, and test
  gates across `apps/api`, `apps/web`, and `packages/shared`) plus
  `bun scripts/check-parity.ts --strict` for BE-FE parity. `backend-integration`
  runs `apps/api`'s real `bun run test` suite against live Postgres and Redis
  services, since `gate` alone does not execute it. Both must pass on a PR.
- **Workflow/skill consistency:** `bun run check:workflow`
  (`scripts/check-workflow.ts`) verifies canonical (`.agents/skills/`) vs.
  mirror (`.claude/skills/`) byte parity, the six-line workflow-contract block
  in this document, `.gemini/settings.json` guideline validity, and the
  `codex-tools` / `copilot-tools` / `gemini-tools` platform-mapping mirrors.
  It is not yet wired into `lefthook.yml` or CI — run it manually after
  editing any skill file, and treat a nonzero exit as a defect to fix, not
  acceptable drift.

CI pass does not independently prove manual security review or human
acceptance. A successful build does not prove UI behavior — UI changes still
need applicable browser/manual verification.

## 9. Limits of assurance and readiness vocabulary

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

## 10. Testing scope

Follow `docs/conventions/testing-policy.md` before applying generic TDD
rules. Backend TDD remains mandatory. Frontend TDD targets shared schema
contracts, service, hooks, and meaningful logic; presentation components use
visual/browser verification without mandatory component unit tests. Existing
tests and quality gates remain required.
