---
name: feature-context-load
description: Use when starting work on an existing or new feature in apps/api/src/modules/ (backend) or apps/web/src/features/ (frontend) — loads the design spec, relevant contract (Prisma model for BE, @erp/shared Zod schema for FE), a neighbor reference, module context, and gotchas into context BEFORE coding begins. Reduces AI hallucination and SOP drift by anchoring to actual project artifacts.
---

# Feature Context Load (Primer Skill)

Load all relevant context before writing code for a feature. Reduces hallucination by anchoring to real project artifacts. Works for both backend (BE) and frontend (FE) tracks — steps below branch where the artifact differs.

## Triggers

- Explicit request: "load context for feature `inventory/transaction/wip`" (BE) or "load context for frontend feature `purchase/po`" (FE)
- Automatically at the start of any feature work session (before invoking `backend-dev-flow` or `frontend-dev-flow`)

## Steps

Input: `<feature path>` e.g. `inventory/transaction/wip` (BE) or `purchase/po` (FE), optional `<reference neighbor>`. Determine the track from the request or path: `apps/api/src/modules/...` → BE, `apps/web/src/features/...` → FE.

1. **Find spec.** Search, in this order, and read the most recent relevant match:
   - Root `docs/superpowers/specs/` — cross-cutting/full-stack specs (a contract or fork-point spec here can override a per-app one)
   - `apps/api/docs/superpowers/specs/` (BE track) or `apps/web/docs/superpowers/specs/` (FE track)

   If not found in any of these → output: "Spec not found for this feature. Run brainstorming first, or confirm this is a minor change without a spec." and stop.

2. **Extract the contract.**
   - **BE:** Open `apps/api/prisma/schema.prisma`, find model(s) matching the feature prefix (e.g. `Wip*` for `wip`). Quote the full model block(s).
   - **FE:** Open `packages/shared/src/<path>/<feature>.schema.ts` (the `@erp/shared` contract). Quote the 4 exported pairs (`Request/Response/Query/Param` Schema+DTO). If it doesn't exist yet → note "Contract not yet committed by the backend track — confirm with backend-dev-flow status before proceeding" and stop (per the Contract-First Fork Point, FE has nothing to import against yet).

3. **Pick neighbor reference.** Check `docs/conventions/reference-features.md` — choose by kind:
   - Feature in `transaction/` → reference another `transaction/` feature (e.g. `transfer/fg/`)
   - Master data → `outlet/`
   - Import feature → existing import feature
   - If ambiguous, offer 2-3 candidates and ask user to pick.
   - If `reference-features.md` itself is missing → list sibling feature directories directly (`ls apps/api/src/modules/application/<domain>/` for BE, `ls apps/web/src/features/<domain>/` for FE) and offer candidates from that listing; flag to create `reference-features.md`. If the immediate domain has no siblings (e.g. `purchase/po` is the only feature under `purchase/`), broaden the listing to the full `apps/api/src/modules/application/` (BE) or `apps/web/src/features/` (FE) tree and pick by closest shape (similar layer set, similar lifecycle actions), not by domain name match.

   Read from the neighbor:
   - **BE:** `.schema.ts`, `.service.ts`, `.controller.ts`, `.route.ts`. Quote briefly (function signatures + key patterns).
   - **FE:** `.schema.ts`, `.service.ts`, `.queries.ts`, `use.<module>.ts`, one representative file under `components/`. Quote briefly (hook names, queryOptions key, service method signatures).

4. **Module docs.** `<feature-path>` here is the full path mirroring the input (e.g. `purchase/po`, `inventory/rm`), not just its top segment.
   - **BE:** Check `apps/api/docs/application/<feature-path>/README.md`. If present, quote relevant sections.
   - **FE:** No per-module README convention exists under `apps/web`. Use the BE docs at `apps/api/docs/application/<feature-path>/` instead — every BE module directory has both `README.md` and a **`frontend-integration.md`** sibling. Prefer `frontend-integration.md` when present (it's written for FE consumption); still skim `README.md` for the endpoint/permission table, but cross-check it against the spec/schema found in Steps 1-2 — these READMEs can go stale (e.g. still listing an endpoint the schema/spec has already removed) and the schema/spec is the newer source of truth. Label the section "Module README (BE — consumed by FE)". If neither file exists → "N/A".

5. **Gotchas.** Quote `docs/conventions/gotchas.md` in full (~200 lines max). Shared across BE/FE.

## Output Format

Single message:

```markdown
## Feature Context: `<feature-path>` (<BE|FE>)

### Spec
> Source: `<spec path found>`
> [Quote spec — focus on §Scope, §Architecture, §Data Flow]

### Contract
[BE: Quote Prisma model blocks from schema.prisma]
[FE: Quote the 4 Request/Response/Query/Param pairs from `packages/shared/src/<path>/<feature>.schema.ts`]

### Neighbor Reference: `<neighbor-path>` (kind: <kind>)
[BE] **Schema:** [key types, DTO names] **Service:** [function signatures, transaction usage] **Controller:** [handler names, logActivity calls, ApiResponse usage] **Route:** [endpoint list]
[FE] **Schema:** [imported DTOs] **Service:** [method signatures] **Queries:** [queryOptions keys] **Hook:** [use.<module> exports] **Component:** [representative component pattern]

### Module README
[Quote if available — FE prefers frontend-integration.md over README.md, flag if README looks stale vs. spec/schema, else "N/A"]

### Gotchas (active)
[Full quote of docs/conventions/gotchas.md, or note if missing]

---

Ready to invoke `<backend-dev-flow|frontend-dev-flow>` to scaffold the feature.
```

## Fallback Behavior

- Spec missing → stop, ask user to run brainstorming first
- BE: Model not found in schema.prisma → skip §Contract with note "Model not yet defined — Task 1 in backend-dev-flow will create it"
- FE: Contract not found in `packages/shared` → stop, note "Contract not yet committed by backend track — see Contract-First Fork Point"
- Neighbor ambiguous → list 2-3 candidates, ask user to pick
- `reference-features.md` missing → fall back to directory listing of sibling features (broaden to the full tree if the immediate domain has no siblings), flag to create `reference-features.md`
- gotchas.md missing → fall back to inline reminders, flag to create gotchas.md

## When NOT to Use

- Small bugfix in 1 file (<20 LOC) — overhead not worth it
- Pure rename refactor
- Doc-only changes

## Cross-references

- `backend-dev-flow` — orchestrator usually invoked after this primer (BE track)
- `frontend-dev-flow` — orchestrator usually invoked after this primer (FE track)
- `docs/conventions/reference-features.md` — gold-standard reference list
- `docs/conventions/gotchas.md` — anti-pattern reminders
- `docs/conventions/linter-rules.md` — rules enforced at pre-commit
