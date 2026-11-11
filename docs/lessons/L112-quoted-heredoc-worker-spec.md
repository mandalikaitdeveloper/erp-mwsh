# L112 — Quote the heredoc of a worker spec

Date: 2026-11-11 · Area: shell · Source: execution · Status: active
Keywords: heredoc, backtick, spec, worker, orchestrator, EOF

## Symptom

The orchestrator wrote the T1 phase B spec with `cat <<EOF`. The shell printed `command not found: currency` and `command not found: supplier_currency`, and the spec lost every backtick word ("add  as an OPTIONAL").

## Cause

An unquoted heredoc runs command substitution on backticks. The spec quoted code names in backticks and needed two database URLs from shell variables, so the author left the delimiter unquoted.

## Rule

Write a worker spec with a quoted heredoc and fill variables in a separate Python step.

## Guard

none yet. Follow-up: add the rule to `orchestrator/references/worker-spec.md` in the next lessons fold.

## Evidence

Plan ledger row `implement-B (aborted)` (T1); the worker was stopped before any edit; specs after it use `<<'EOF'` plus a Python replace.
