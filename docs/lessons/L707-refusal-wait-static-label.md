# L707 — A wait on a refusal text ends at a static label

Date: 2027-01-01 · Area: frontend · Source: verify · Status: active
Keywords: findByText, refusal, alert, label, flaky, waitFor, idempotency, vitest

## Symptom

CI shard `frontend-ui (2)` failed once on PR #1251 in test T24.3 of `incoming-decision-dialog.test.tsx`.
The message was `expected '<key>' not to be '<key>'`. The same test passed 5 of 5 runs locally (issue #1252).

## Cause

The test waited with `findByText("Diperiksa")` for a 422 refusal with the message "Diperiksa". The lot shows the label
"Diperiksa" from the start, so the wait ended before the refusal was shown. When the dialog closed in that gap, the reopen
kept the attempt as a draft. The unchanged retry then reused the key by design (`acknowledge`, `use-command-outcome.ts:397-410`).

## Rule

Wait for a server refusal inside its alert; a label with the same text ends the wait early.

## Guard

`.agents/skills/frontend-testing/references/patterns.md` → Component: the wait line cites L707. T24.3 now answers its
refusal after 50 ms, so the old wait fails at once.

## Evidence

Plan `docs/plans/2027-01-01-qc-decision-key-flake.md`; commit 6478776c0; scratch probe: label count before the refusal = 1;
a refusal released after the old wait failed 3 of 3 runs with the CI message.
