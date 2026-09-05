
Communication rules (reply style) and CodeGraph guidance live in root
`CLAUDE.md` — they apply here too and are not repeated in this file.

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

**Iron rule:** once the shared Zod contract in `@erp/shared` is committed, BE and FE are
two independent parallel tracks. FE does **not** wait for the DB migration, Prisma
generate, or any BE service/controller/route file — FE only imports from
`@erp/shared`, never from `apps/api`. This is stated explicitly in every module's
design spec (§"Monorepo development flow") and in `start-feature`'s Build-phase table
("backend-dev-flow and frontend-dev-flow run in parallel once the Contract step... is
committed — not sequentially").

```
Shared schema (@erp/shared) committed  ← the ONLY real fork point
        │
   ┌────┴─────────────────────────┐
   ▼                                ▼
BE track                          FE track (starts immediately)
DB migration ← gate, BE-only        │
   │                              split further by sub-domain
   └─ Service → Controller/Route    (e.g. FE-FG ∥ FE-RM), file-disjoint
      split further by sub-domain
      (e.g. BE-FG ∥ BE-RM)
```

**Do not gate FE tasks behind a DB/migration task in a plan or dispatch.** If a plan's
task list orders FE after the DB task, that is a documentation ordering artifact, not a
dependency — verify before treating it as sequential. When writing a new plan (`writing-plans`)
for a module touching both `apps/api` and `apps/web`, state this fork point explicitly
(e.g. in Global Constraints) so execution doesn't default to reading task numbers as
a strict sequential chain.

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
