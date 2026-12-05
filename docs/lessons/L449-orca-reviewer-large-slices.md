# L449 — Large CODE slices go to the cli reviewer row

Date: 2026-12-06 · Area: review · Source: execution · Status: active
Keywords: orca, codex, luna, medium, reviewer, BLOCKED, unread, slice size, cli, saved diff

## Symptom

On S7f the Orca codex gpt-6-luna medium CODE reviewer answered BLOCKED four times (two slices, two rounds each) on 30–56 file slices. It ran an empty command or read one file, then stopped. The same model and effort on the cli row (`codex exec -s read-only`) with a saved diff per slice of 12–34 files returned a full verdict every time.

## Cause

The Orca structured worker ends the turn early on a large read set. The first spec also lost `$itemId` and `$slug` from its file list to an unquoted heredoc (L119), which made the scope unclear.

## Rule

Send a CODE slice above about 15 files straight to the cli reviewer row with a saved diff per slice; keep Orca reviewer workers for docs and small deltas.

## Guard

`.agents/skills/orchestrator/references/transports.md` → L343 note covers the retry; this lesson moves the switch to the first round. Fold into `review-loop.md` step 2 in a skills job.

## Evidence

Plan ledger rows `review-CODE fe r1 (orca)` and `r1 (cli)`, `docs/plans/2026-12-05-item-stock-s7f-outlet.md`; records `docs/reviews/2026-12-05-item-stock-s7f-code-fe-r1.md`, `…-code-be-r1.md`.
