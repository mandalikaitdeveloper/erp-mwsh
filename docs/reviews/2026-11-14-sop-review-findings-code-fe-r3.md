# CODE review r3 (track fe, fix after branch-finish): sop-review-findings

Reviewed commit: `313533b6c` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Builder: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE  
Summary: Fix restores QueryClient retry defaults for purchase readers and limits the override to exchange-rate screen. Two high findings remain: changed loader still uses deprecated prefetch method, and new hook branch lacks direct test.

Findings:
- id: F1
  severity: high
  rule: FD05
  path: apps/web/src/app/(application)/master/exchange-rate/index.tsx:18
  evidence: Changed loader still calls `ensureQueryData`; FD05 requires changed loaders to use `queryClient.query({ ...opts, staleTime: "static" })`.
  fix: Use `queryClient.query` with the required options while preserving 503 handling.
- id: F2
  severity: high
  rule: FQ01
  path: apps/web/src/features/master/exchange-rate/use.exchange-rate.ts:10
  evidence: New `onScreen` branch sets `skipRetryWhenNoRate`, but changed hook has no direct test. Added test checks only that shared query factory leaves `retry` undefined.
  fix: Test `useExchangeRates({ onScreen: true })` with 503 and confirm default `useExchangeRates()` inherits QueryClient retry settings.

Coverage: Read AGENTS.md frontend rules, frontend rule catalog, review checklist, full diff, and all four changed files. Checked every `useExchangeRates` and `exchangeRateQueries` reader in `apps/web/src`: purchase readers omit retry overrides; no inventory readers found.  
Limitations: Did not run Git, tests, or gates as instructed. Author reported targeted tests passed; full gate, UI tests, and build were still running, so their results remain unverified.

## Dispositions

- F1 accepted (severity overstated: FD05 is a rule on changed loaders, no behavior defect). The loader now calls `queryClient.query({ ...rates(), retry: skipRetryWhenNoRate, staleTime: "static" })` and keeps the 503 handling.
- F2 accepted. `use.exchange-rate.test.tsx` "useExchangeRates retry scope": the screen reader calls the service once on a 503; a default reader keeps the QueryClient retry (3 calls). Both passed at once (behavior guard, not RED).
- Verify at `313533b6c`: web gate exit 0 (2648), full test:ui 1808 pass, build ok, check:security PASS (73 files), verify-greps no hit.
