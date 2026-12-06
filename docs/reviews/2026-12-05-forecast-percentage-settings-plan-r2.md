# PLAN review r2 — forecast-percentage-settings

- Reviewed commit: cb29b98d4 (delta bfcc5e44a..cb29b98d4)
- Reviewer: AGY 1.5.24 on Orca 1.4.290, model gemini-4-neon-high, two parallel slices
- Slice A (dispatch ctx_b3bad4623ce4), Slice B (dispatch ctx_661e3291a85e); `git status --short` empty before and after.
- Author: Claude Code (claude-opus-5-5), position ARC

Verdict: REVISE (A: REVISE, B: REVISE)

### Slice A — Change brief, T1–T13, N1–N6, ownership contract and be (dispatch ctx_b3bad4623ce4)

Verdict: REVISE
Summary: Round 1 findings A1 and A3–A9 are fixed in cb29b98d4, and T7–T8 transitional forms compile cleanly. The A2 delta introduces two high findings in T10: T10 still depends on T8 instead of T9 although it deletes `resolveFgSafetyAddition`, and T10 Files omits the source and test files that define and call the two transitional symbols.

- A1 high (Depends, Verification) plan:54-55, 98-99 — T10 depends on T8 and deletes `resolveFgSafetyAddition`, which the T9 sort still uses (`forecast.read.shared.ts:12`, `:265`); T10 can run before T9. Fix: T10 depends on T9.
- A2 high (Files, Verification) plan:53, 55, 96-104 — T10 Files omits `internal/forecast.mapper.utils.ts` (defines `resolveFgSafetyAddition` `:74-83`, `resolveSafetyAddition` `:57-66`), `internal/forecast.outlet-safety-stock.shared.ts` (`:16-40`), `src/test/forecast/forecast.mapper.test.ts` (`:5`, `:205-206`, `:271`, `:342`), and `src/test/outlet/safety-stock/safety-stock.service.test.ts` (`:222-227` call the loader without the service level). Fix: add them to T10 Files and its test command, or state that T8 migrates the test calls.

### Slice B — T14–T32, N7, ownership fe, docs, qa, Execution Context (dispatch ctx_661e3291a85e)

Verdict: REVISE
Summary: Round 1 findings B1, B4, B5, B6, and A8 (in T27) are fixed, and the N7 caller list matches apps/api/src/test/ and apps/web/src/ at cb29b98d4. Two medium defects remain: the serialization left T23 handing off to ARC instead of FE and T20 to BE and FE in parallel, and T19 runs `bun run --cwd apps/api test:migration` inside a `Then from apps/api:` sequence.

- B1 medium (Task rules rule 0, flow §5, §6.1) plan:65, 68 — T23 says "next ARC for records" and T20 "next BE and FE", but T24 depends on T23 and T27 on T23 and T26. Fix: T20 hands off to BE (FE after T23); T23 hands off to FE for T24; align `## Per position`.
- B2 medium (Verification, flow §6.2 step 1) plan:64 — `bun run --cwd apps/api test:migration` inside "Then from apps/api" resolves to `apps/api/apps/api`. Fix: `bun run test:migration`, as in T4.

## Dispositions

All 4 findings are accepted. Fixes are in the next commit.

| ID | Disposition |
| --- | --- |
| A1 | Accepted. T10 depends on T9; T9 removes the `resolveFgSafetyAddition` import from `forecast.read.shared.ts`; T12 depends on T10 and T11. |
| A2 | Accepted. T10 Files and its test command add the mapper utils, the Toko loader, `forecast.mapper.test.ts`, and `safety-stock.service.test.ts`; T10 deletes `resolveFgSafetyAddition` and `resolveSafetyAddition` and its grep checks both; N2 states that T8 already passes the service level in `safety-stock.service.test.ts:222-227`. |
| B1 | Accepted. T20 hands off to BE for T21 (FE after T23); T23 hands off to FE for T24; `## Per position` matches. |
| B2 | Accepted. T19 runs `bun run test:migration` inside the `apps/api` sequence, as T4. |
