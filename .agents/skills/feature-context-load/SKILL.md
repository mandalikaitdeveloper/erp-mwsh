---
name: feature-context-load
description: Use when starting work on an existing or new feature in apps/api/src/modules/ — loads the design spec, relevant Prisma model, a neighbor reference, module README, and gotchas into context BEFORE coding begins. Reduces AI hallucination and SOP drift by anchoring to actual project artifacts.
---

# Feature Context Load (Primer Skill)

Load all relevant context before writing code for a feature. Reduces hallucination by anchoring to real project artifacts.

## Triggers

- Explicit request: "load context for feature `inventory/transaction/wip`"
- Automatically at the start of any feature work session (before invoking `backend-dev-flow`)

## Steps

Input: `<feature path>` e.g. `inventory/transaction/wip`, optional `<reference neighbor>`.

1. **Find spec.** Search `apps/api/docs/superpowers/specs/` for filenames matching the feature keyword. Read the most recent relevant spec. If not found → output: "Spec not found for this feature. Run brainstorming first, or confirm this is a minor change without a spec." and stop.

2. **Extract Prisma model.** Open `apps/api/prisma/schema.prisma`, find model(s) matching the feature prefix (e.g. `Wip*` for `wip`). Quote the full model block(s).

3. **Pick neighbor reference.** Check `docs/conventions/reference-features.md` — choose by kind:
   - Feature in `transaction/` → reference another `transaction/` feature (e.g. `transfer/fg/`)
   - Master data → `outlet/`
   - Import feature → existing import feature
   - If ambiguous, offer 2-3 candidates and ask user to pick.

   Read 4 files from neighbor: `.schema.ts`, `.service.ts`, `.controller.ts`, `.route.ts`. Quote briefly (function signatures + key patterns).

4. **Module README.** Check `apps/api/docs/application/<module>/README.md`. If present, quote relevant sections.

5. **Gotchas.** Quote `docs/conventions/gotchas.md` in full (~200 lines max).

## Output Format

Single message:

```markdown
## Feature Context: `<feature-path>`

### Spec
> Source: `apps/api/docs/superpowers/specs/<filename>.md`
> [Quote spec — focus on §Scope, §Architecture, §Data Flow]

### Prisma Model
[Quote model blocks from schema.prisma]

### Neighbor Reference: `<neighbor-path>` (kind: <kind>)
**Schema:** [key types, DTO names]
**Service:** [function signatures, transaction usage]
**Controller:** [handler names, logActivity calls, ApiResponse usage]
**Route:** [endpoint list]

### Module README
[Quote if available, else "N/A"]

### Gotchas (active)
[Full quote of docs/conventions/gotchas.md]

---

Ready to invoke `backend-dev-flow` to scaffold the feature.
```

## Fallback Behavior

- Spec missing → stop, ask user to run brainstorming first
- Model not found in schema.prisma → skip §Prisma Model with note "Model not yet defined — Task 1 in backend-dev-flow will create it"
- Neighbor ambiguous → list 2-3 candidates, ask user to pick
- gotchas.md missing → fall back to inline reminders, flag to create gotchas.md

## When NOT to Use

- Small bugfix in 1 file (<20 LOC) — overhead not worth it
- Pure rename refactor
- Doc-only changes

## Cross-references

- `backend-dev-flow` — orchestrator usually invoked after this primer
- `docs/conventions/reference-features.md` — gold-standard reference list
- `docs/conventions/gotchas.md` — anti-pattern reminders
- `docs/conventions/linter-rules.md` — rules enforced at pre-commit
