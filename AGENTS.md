# AGENTS.md

Entry point for OpenCode and other `AGENTS.md`-reading agents in the ERP
monorepo. Read `CLAUDE.md`, `.claude/CLAUDE.md`, and
`docs/ai-development-flow.md` before feature, bug, spec, plan, or
implementation work. Read `docs/product-context.md` before product-domain
work; it owns ERP identity, vocabulary, domain boundaries, and the distinction
between verified behavior and target capability.

Fast path: a small, well-scoped, reversible change with no escalation trigger
(Prisma schema/migration, `@erp/shared` contract, RBAC/auth/security,
transactions/data integrity, cross-module behavior, destructive operation,
materially ambiguous business rule, or unknown bug root cause) needs only the
affected code context and its tests — skip the reading list above,
`start-feature`, brainstorming, spec, plan, and mode selection. Details in
`docs/ai-development-flow.md` §3.1.

## Writing Standard (ASD-STE100)

All text follows the ASD-STE100 writing rules. This includes replies, docs,
specs, plans, OpenAPI descriptions, UI text, code comments, commits, and pull
requests. Read `docs/conventions/writing-standard.md` before you write
documentation or user-facing text.

- Write a procedural sentence with a maximum of 20 words. Write a descriptive
  sentence with a maximum of 25 words.
- Write one instruction in one sentence. Use the command form and the active voice.
- Use one term for one meaning. Use the technical names from
  `docs/product-context.md` and the code.
- Use the STE approved words in English text. Apply the same rules to
  Indonesian text.
- Do not change code, identifiers, generated files, or approved historical records.

## Monorepo orientation

- Bun is the package manager/runtime: `bun install`, `bun run <script>`, `bunx <cmd>`; never substitute npm/yarn/pnpm/node.
- `apps/api`: Hono + Bun + Prisma, PostgreSQL, Redis and BullMQ; modules under `apps/api/src/modules/**`.
- `apps/web`: TanStack Start + React 19; routes under `apps/web/src/app/(application)/[module]/`, feature logic under `apps/web/src/features/[module]/`.
- `packages/shared` (`@erp/shared`): canonical Zod schemas, DTOs and enums consumed by BE re-exports and direct FE imports; no FE wire mirror.

## Workflow entry

Use `using-superpowers` to select skills and `start-feature` for the branch gate
as directed by `docs/ai-development-flow.md`. That guide owns lifecycle order,
branch/base/PR resolution, execution-mode handoff, prerequisite evidence,
parallel tracks, per-layer skill loading, reviews, and verification. Read its
bounded workflow contract and full applicable layer skills; do not substitute
this entry summary or a skill description for their instructions. Fresh
workers inherit approved context and explicit mode recorded in the plan; they
do not restart completed phases. Spec/plan authoring does not choose mode.
Missing or `PENDING` mode blocks execution until the user chooses FULL or
STEP-BY-STEP.

Hosting-platform instructions, permissions, and actual tool capabilities take
priority over repository guidance. Use native skill invocation when available,
otherwise read full skill files and applicable references through supported
tools. Missing required skill content blocks dependent work. Parallel-dispatch
constraints live in `.claude/CLAUDE.md`.

`.agents/skills/` is canonical; update it first, then maintain byte-identical
`.claude/skills/` SKILL.md mirrors and their required support references.

Prompt templates:

- `.agents/prompt-brainstorming.md` — spec/design/planning dialogue; no
  execution-mode selection before plan approval.
- `.agents/prompt-execution.md` — execution handoff; mode is mandatory before
  implementation.
- `.agents/prompt-review.md` — cross-agent review: a read-only agent from another
  model family reviews the plan before execution and the code before finish.
- `.agents/prompt-pipeline.md` — multi-agent pipeline: one Claude coordinator
  runs the whole flow with two human sessions, dispatching BE/FE workers and a
  cross-agent reviewer through the `orchestrated-pipeline` skill. When the
  coordinator runs inside an Orca terminal, workers may be launched as Orca
  supervised workers (`orca orchestration worker-start`); otherwise as direct
  CLI launches. The user confirms the transport in the plan's Execution
  Context; agents never infer it.

When starting brainstorming, design, specification, or planning, read and
follow `prompt-brainstorming.md`. When executing an approved spec/plan, read
and follow `prompt-execution.md` before implementation. When reviewing another
agent's plan or code, read and follow `prompt-review.md`; never review code you
built. When the user asks to run a feature end to end with multiple agents,
read and follow `prompt-pipeline.md`.

## Technical and testing policy

Keep backend/frontend SOP rules in `docs/conventions/sop-design-rules.md` and
`docs/conventions/frontend-sop-design-rules.md`; root `CLAUDE.md` retains
design-time SOP enforcement and Plan Task Skill Annotations. Product rules
remain in `docs/product-context.md`.

Apply `docs/conventions/testing-policy.md` before generic TDD. Backend/shared
contracts/FE logic require their scoped tests; presentation uses visual/browser
verification without mandatory component TDD or additional omission approval.
Existing tests, reviews and quality gates remain required.

Verification must follow the bounded execution rules in
`docs/conventions/testing-policy.md` before launching a runner. A small correction
does not restart every previously passing suite. Use affected tests and reuse
valid evidence for unchanged scopes; full CI requirements remain mandatory.
Documentation-only changes do not run application tests or builds. Explicit user
instructions to skip spec/plan take precedence; do not recreate those phases.
