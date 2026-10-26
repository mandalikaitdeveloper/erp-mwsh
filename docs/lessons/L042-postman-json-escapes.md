# L042 — Keep the escapes of a JSON file you append to

Date: 2026-10-26 · Area: tooling · Source: execution · Status: active
Keywords: postman, json, ensure_ascii, escape, diff, collection

## Symptom

A Python script appended the "Integration Client" folder to `erp-flamboyan.postman_collection.json`. `git diff --stat` showed 59 deleted lines in folders the task did not touch.

## Cause

`json.dumps(..., ensure_ascii=False)` wrote `—` and `×` as raw characters. The file stores them as `\u2014` escapes, except two names that hold a raw `—`. A full re-dump rewrote every escaped line.

## Rule

When a script appends to a tracked JSON file, keep its escape style; the diff must only add lines.

## Guard

None yet. Dump with `indent=2, ensure_ascii=True`, then restore the raw lines that the old file held, and check `git diff ... | grep '^-'` is empty. `postman:validate` checks JSON only, not the diff.

## Evidence

Plan 2 T14 ledger row.
