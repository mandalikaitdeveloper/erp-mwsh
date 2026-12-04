# DESIGN and PLAN review r1 — zPaginated list envelope (#537)

Reviewed commit: `d6f0a0c56` · Reviewer: Codex CLI via Orca worker, model `gpt-6-luna`, effort
`medium` (user choice 2026-11-29) · Slices: D (DESIGN, ADR 0022, `ctx_cbf649175030`), P (PLAN tasks
and inventory, `ctx_c96fd1dbdf04`), R (PLAN rename consumers and docs, `ctx_43457deb5a71`)

## Slice D (DESIGN) — Verdict: APPROVED

Findings: none. Coverage: ADR 0022, the plan, `types.ts`, schema examples, H01, R014 criteria, the
`items: z.array` grep, the FG/RM stock service paging fields. Limitations: no runtime Zod check.

## Slice P (PLAN) — Verdict: REVISE

- P1 · high · T3, T7: T7 depends on T6, so its planted failure cannot come before T6, but the check
  says T3 and T7 fail first. Fix: put the gate test first, or state the fail-first order.
  **Disposition: accepted.** N5: the gate is now T4, right after the helper, with a baseline of every
  current envelope. T5–T7 remove their rows first (gate exits 1), then migrate. ADR §4 updated.
- P2 · medium · inventory: `forecast/rm/anchor-group.schema.ts:120` and
  `purchase/tracking/tracking.schema.ts:416` are not in the inventory; 22+10+6=38 ≠ 35.
  **Disposition: rejected for the two files, accepted for the count text.** Both are detail objects
  with a nested `items` array and no `total`/`page` (`ResponseRmAnchorGroupSchema`,
  `ResponsePurchaseTrackingDetailSchema`); they are not paged lists. The groups overlap (a list can
  have extra fields and no `query`); F1 now says so and names the non-list objects.

## Slice R (PLAN) — Verdict: REVISE

- R1 · medium · F4: T10 does not name the web tests; AC6 names only apps/packages.
  **Disposition: accepted in part.** The grep at `d6f0a0c56` has 2 web hits, both services
  (`rm-note.service.ts`, `option.service.ts`) and no web test. T8 and T10 now name the files and
  "any other hit of the AC6 grep (tests included)". AC6 now greps `packages apps/api/src
  apps/web/src`. Historical records (`docs/reviews/2026-11-11-rm-notes-*`, `docs/superpowers/**`,
  `apps/api/docs/superpowers/**`) stay unchanged by rule (AGENTS.md → Writing standard); F4 says so.
  T12 no longer names `docs/modules/forecast/**` (no hit there).
- R2 · medium · T13 does not include `rules/api.md`. **Disposition: rejected.** T13 Files starts with
  `.agents/skills/backend-dev-flow/references/rules/api.md` (H01 list rule) at `d6f0a0c56`.
- R3 · medium · the H01 text with "No `ResponseList<F>Schema`" is in `rules/api.md`, not in T13.
  **Disposition: rejected.** Same evidence as R2; AC10 checks the "not built" phrase in
  `.agents/skills/backend-dev-flow`.

## Candidate lessons

- None new. P1 is the #550 baseline pattern (L348); the plan now uses it from the start.
