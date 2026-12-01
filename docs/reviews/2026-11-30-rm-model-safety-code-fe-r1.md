# CODE review fe r1 — rm-model-safety

- Reviewed commit: `e0f60b8a5` (track `bugfix/rm-model-safety-line-fe`); diff `cc963c0da..e0f60b8a5`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_ebc6891753f4`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `e0f60b8a5`; `git status --short` empty before and after
- Builder: Claude Code worker `claude:sonnet` (dispatch `ctx_0905291b847e`)
- Verdict: REVISE (7 medium, 2 low)

Summary (verbatim): [Certain] Saya meninjau e0f60b8a5 dan mencocokkan seluruh diff dengan T12–T13. T1 tidak dapat dibuka melalui rute produksi, dan bantuan Forecast FG memberi rumus yang keliru untuk data AC9d. Tuntaskan temuan berikut sebelum mengulang review CODE FE.

## Dispositions

| ID | Sev | Finding (short) | Evidence checked | Disposition and fix |
|---|---|---|---|---|
| C1 | medium | T1 (Master RM hint) is not reachable: with FG Forecast active the route redirects to FFO and the sidebar hides Master RM; the column shows only with FG Forecast active; the wireframe mixes Master RM and Recommendation columns | `rm/planning-navigation.ts:6-7`; `sidebar.config.ts:745`; `rm/components/columns.tsx:231`; `rm/master-columns.ts:3` | Accepted. ui.md records that T1 is not reachable today and keeps the T2 text so no screen states the old rule; the wireframe is labeled as the Recommendation view; AC13 checks T1 at the column. No route change (out of scope). Fix dispatch: a test that opens T2 from the Recommendation entry point |
| C2 | medium | Under a Percentage global method, a Model M1 row (AC9 d) sees the Percentage hint "Safety Stock RM = Safety Stock FC × resep BOM", which is false for that row | `components/index.tsx:117`, `:138`; `components/columns.tsx:24`, `:354` | Accepted. ui.md adds T6, the Percentage hint text that names the Model case; AC13 adds its statement. Fix dispatch: change `RM_SAFETY_ACTIVE_TEXT` and test it |
| C3 | medium | Keyboard tests call `trigger.focus()`; a trigger with `tabIndex=-1` would still pass | four test files | Accepted. Fix dispatch: reach each trigger with `userEvent.tab()` and assert it is in the tab order |
| C4 | medium | Tests check "minimal 0" once and miss the anchor clause; T5 is tested with `FORECAST` only | the four test files | Accepted. Fix dispatch: assert each AC13 sentence in full, both zero bounds and the anchor clause; open T5 with `FORECAST` and `AVG_SALES` and a distinct window value |
| C5 | medium | Master RM computes Need Purchase on the client; Recommendation derives the shortage status on the client; README FA10 says the web computes nothing | `rm/components/columns.tsx:293` and `recommendation-state.ts:12-29` at the fork `cc963c0da` | Rejected as a fix in this change, with evidence: both computations exist at the fork SHA and are not in the T12 diff; changing them needs a server field and is outside the approved scope. Accepted as a doc fix: README SOP FA10 now says this change adds no client computation, and Open questions records both |
| C6 | medium | The T5 trigger in `material-summary.tsx` is a raw `<button>`; DESIGN.md asks to fix it when the file is touched | `docs/DESIGN.md:879-888` (debt table names this file) | Accepted. Fix dispatch: use the shadcn `Button` for the trigger, same accessible name, look, and focus |
| C7 | medium | `components/columns.tsx` is 413 lines, above the 400-line advisory (F003 warning on a changed file) | `f003-component-line-limit.ts:13-20` | Accepted. Fix dispatch: move the Forecast FG safety hint texts to `components/forecast-safety-hints.ts` (plan amendment) |
| C8 | low | T2 copies the T1 description | `recommendation-columns.tsx:189`, `rm/components/columns.tsx:242` | Accepted (cheap, with this batch). Fix dispatch: one shared text in `rm/components/rm-safety-hint.ts` (plan amendment) |
| C9 | low | The fe security record calls 248b98294 "the track base commit"; the fork is cc963c0da | `docs/reviews/2026-11-30-rm-model-safety-fe-security.md:7` | Accepted. Fix dispatch: name 248b98294 as the scan base and cc963c0da as the track fork |

Coverage (reviewer): six production files, seven tests, the T13 record; AGENTS.md, CLAUDE.md, product
context, the five module docs, T12–T13, frontend catalog, both review checklists, UX writing, DESIGN
DS-W01–W05, testing policy; every Elements and permission matrix line traced to routes, sidebar,
components, hooks, services, and API routes. T1–T5 texts match ui.md. AC5 and AC12 render controls
checked. OWASP block: idempotency, races, N+1 n/a; A01–A10 and API1–API10 not found or n/a with reasons.

## Candidate lessons

- Before a design names a help text on a screen, trace the route and the sidebar that show the
  screen in the mode the rule applies to (C1).
- A column-level help text cannot know the method of a row; when the column shows a method-specific
  formula, the text must name the other method's case (C2).
