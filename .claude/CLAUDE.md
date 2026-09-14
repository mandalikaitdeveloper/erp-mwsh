
Communication rules (reply style) and CodeGraph guidance live in root
`CLAUDE.md` — they apply here too and are not repeated in this file.

## Skill routing

Read `docs/ai-development-flow.md` for the canonical lifecycle, execution
mode, database/shared-contract gate, Contract-First Fork Point, and per-layer
skill maps. This file owns only parallel-subagent-dispatch mechanics — each
`SKILL.md` owns its exact per-layer procedure.

## Execution Mode: Parallel by Default

When executing any multi-task plan (superpowers `executing-plans`, `subagent-driven-development`, or ad-hoc TaskCreate batches), **default to parallel dispatch**. Spawn independent tasks as concurrent subagents via a single message with multiple `Agent` tool calls.

**Sequential only when:**

- Task B reads output of Task A (data dependency)
- Tasks edit the same file/section (write conflict)
- Within a single layer's file: migration → service consuming the new column in
  that same service file (chain) — NOT "FE waits for BE" (see Contract-First below)
- TDD: test file must exist before impl

**Parallel OK (most common):**

- Multiple new service files in different modules
- Backend service + unrelated frontend component
- Separate test files for isolated units
- Independent feature branches of the same plan

**Hybrid:** sequential at phase level (Fase 1 → Fase 2), parallel within each phase.

If a task touches a shared file but in different sections, ask the user once before dispatching. Otherwise, dispatch parallel without asking.

### Contract-First Fork Point (BE/FE split)

Full rule and diagram: `docs/ai-development-flow.md` §6. Summary for dispatch
purposes: once the shared Zod contract in `@erp/shared` is committed, BE and
FE are independent parallel tracks — do not gate FE tasks behind a DB/migration
task in a plan or dispatch unless a real data dependency exists.

## Backend SOP — design-time

For any backend brainstorming/spec/plan under `apps/api/src/modules/**`, follow the
authoritative directive in the root `CLAUDE.md` section "Backend SOP —
design-time enforcement" and `docs/conventions/sop-design-rules.md`. The spec and
plan MUST include a complete **SOP Compliance** section.

## Frontend SOP — design-time

For any frontend brainstorming/spec/plan under `apps/web/`, follow the
authoritative directive in the root `CLAUDE.md` section "Frontend SOP —
design-time enforcement" and `docs/conventions/frontend-sop-design-rules.md`. The
spec and plan MUST include a complete **SOP Compliance** section.
