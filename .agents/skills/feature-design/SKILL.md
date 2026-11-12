---
name: feature-design
description: Design phase for a Full-tier change (new module, both tracks, cross-module behavior, unclear business rule) — loads context, asks the open questions in ONE batch with recommended defaults, picks an approach, and writes or updates the permanent module docs in docs/modules/ (PRD-lite README, ERD, flows, API, UI) in one pass for one approval. Use only after start-feature, when the user says "rancang fitur", "desain modul", when the orchestrator reaches the design phase, or before feature-plan for any Full-tier change. Not for Fast or Standard tier changes.
---

# Feature Design

Turn an idea into approved module docs fast. The output is the folder
`docs/modules/<module>/` (`module-documentation`), not a separate spec file. The plan comes after,
from `feature-plan`.

**Gate:** an active job-type branch (`start-feature`, `docs/ai-development-flow.md` §2.0). A
`bugfix/` or `refactor/` branch escalated to Full keeps its prefix. The tier is Full
(`docs/ai-development-flow.md` §2). For a Standard change, skip this skill and write the design
note at the top of the plan.

## Steps

### 1. Load context (no questions yet)

Read, in this order, and stop reading when the scope is clear:

1. `docs/product-context.md` — vocabulary and domain limits. If the work needs a `PENDING`
   section, put it in the question batch.
2. `docs/modules/README.md` and the docs of every module the change touches. When a module
   has no `docs/modules/<module>/` folder yet, read its legacy docs instead:
   `apps/api/docs/application/<module>/` (scope `README.md` and `frontend-integration.md`),
   `docs/App/<module>/`, and the latest matching spec in `docs/superpowers/specs/`. These are
   history: read them, never edit them.
3. The rules of each touched track, once per session: `backend-dev-flow/references/rules.md`
   and `frontend-dev-flow/references/rules.md`. `docs/DESIGN.md` for UI scope; for a new or
   changed screen, also `frontend-design` (floorplan, dialog or page, actions, messages).
4. The open decisions in `AGENTS.md`. If the change depends on one, it goes in the batch.

Then run discovery. `docs/conventions/discovery.md` owns the steps. It covers the closest
existing code: `apps/api/prisma/schema.prisma`, `apps/api/src/modules/application/<module>/`,
`packages/shared/src/<module>/`, `packages/shared/src/rbac/permissions.ts`,
`apps/web/src/features/<module>/`, and `apps/web/src/app/(application)/<module>/`.
Write the `## Codebase findings` section of the module README from it.
Do not ask what the findings already answer.
End the findings with a recommendation and its reason.
Lead the question batch with that recommendation.
An integration contract names a record by its business code, and locks that code while a client uses it (L048).

State the session scope in one line: `product` (several modules of one area, designed together
so their contracts agree) or `module` (one module). `docs/prd/README.md` → Design session
scope. A `product` scope writes one module folder per module in one pass. It asks one batch for
all modules, grouped by module, with at most 5 questions per module.

Before a design adds a database invariant, grep its columns in `scripts/`, seeds, and test fixtures (L137).

### 2. Ask one batch

Send all open questions in **one message**. At most 5 (per module for a `product` scope). Each
question has a recommended default and the reason. The user can answer "default" for any of them.
Ask each question as a choice of 2–4 options, recommended first, with the CLI choice tool when
it exists (Claude Code `AskUserQuestion`); otherwise number the options (L052).

Ask only what changes the design. Pick from these topics, in order of impact:

| Topic | Example |
|---|---|
| Outcome and acceptance | "What must the user see when the PO is approved?" |
| Actors, permissions, scope (S05) | "Can a warehouse officer see other warehouses? Default: no." |
| Data and delete strategy (D11) | "Restore deleted suppliers? Default: soft delete with `deleted_at`." |
| States and transitions | "Can an approved PO go back to draft? Default: no." |
| Background work (J01–J03) | "Import as a BullMQ job? Default: queue job with progress." |
| List loading mode (FD04) | "Mode daftar untuk <screen>? 1 = paginasi (default), 2 = infinite scroll, 3 = infinite + virtualisasi" — one line per list screen |
| Contract compatibility (H06) | "Can the list response change shape? Default: additive only." |

If the answers open a new material question, ask one more batch. Never more than two batches
without showing a draft.

When a question has a visual trade-off (state machine, ERD, screen layout, list mode), load
the `design-board` skill, write the option cards, and run its render script with `--board`.
Send the output path with the batch. The chat message still holds every question; the board
mirrors it.

Before a rule sums two stock sources, ask where a received item is booked and how it moves (L026).

### 3. Choose the approach

- One clear approach: state it and the reason in one or two lines.
- A real trade-off: show 2 approaches in a small table (cost, risk, reversibility) with one
  recommendation. Do not invent a third option to fill a table.

### 4. Write the module docs in one pass

Load `module-documentation`. Create or update `docs/modules/<module>/` with only the files the
change needs. Mark new items `planned (<plan path>)`; write the plan path when `feature-plan`
creates it. Add the module to `docs/modules/README.md` if it is new. The PRD row
(`docs/prd/README.md`) belongs to the session that talks to the user: the inline session or
the orchestrator writes it, a docs worker never does.

A change that touches two modules updates both folders. Cross-module calls go in `flow.md` of
the calling module.

### 5. Check before you show it

- [ ] Every user answer appears in the docs.
- [ ] No business rule or term is invented. Each assumption is marked `ASSUMPTION` in Open
      questions.
- [ ] Each acceptance criterion can be tested or checked visually.
- [ ] Permission keys, delete strategy, and contract compatibility are decided.
- [ ] `SOP decisions` lists every choice with its rule ID.
- [ ] The `module-documentation` checklist passes.

### 6. Commit and get one approval

Commit the docs (`docs(<module>): design <topic>`). Then:

- **In a pipeline** (`orchestrator`): the orchestrator runs the DESIGN review loop. Show the user
  the docs after the loop ends.
- **Without a pipeline:** when the roster names a doc reviewer, run `.agents/prompt-review.md`
  stage DESIGN first (flow §7); `none` skips it. Then ask the user to approve the whole design
  in one reply.

In both cases, before the user is asked, load the `design-board` skill and run its render
script with `--module docs/modules/<module> --open`, so the user sees the diagrams and
wireframes, not the Mermaid source.

Approval covers the whole folder. Fix requested changes, commit, and ask again. After the
approval, the inline session or the orchestrator sets the module's row in
`docs/prd/README.md` to `designed` (add the row with `idea` first if it is missing). Then
continue with `feature-plan`.

## Anti-patterns

| Do not | Do instead |
|---|---|
| One question per message | One batch, at most 5, with defaults |
| Ask what the code answers | Put it in `## Codebase findings` |
| Approve section by section | One approval for the whole folder |
| Write tasks, file lists, or code | Those belong to `feature-plan` |
| Copy Zod fields or Prisma column types | Name them; `@erp/shared` and `schema.prisma` are the source |
| Fill every template "for completeness" | Only the files the change needs |
| Describe a state machine or layout choice in prose | One card per option on the `design-board` |
| Write a new spec in `docs/superpowers/specs/` | That folder is history; the module docs are the design |
| Error tables, per-AC test lists, or lock steps in module docs | Put them in the plan; module docs name rules and contracts (L062) |
