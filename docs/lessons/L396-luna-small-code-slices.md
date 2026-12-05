# L396 — Small slices for gpt-6-luna

Date: 2026-12-05 · Area: review · Source: review · Status: active
Keywords: luna, gpt-6-luna, context limit, BLOCKED, slice, codex

## Symptom

A whole-branch CODE slice of five files on codex gpt-6-luna (medium) answered "Verdict: BLOCKED" twice: "Batas waktu konteks menghentikan review" and "session truncation".

## Cause

gpt-6-luna has a smaller working context than gpt-6.2-sol. The slice asked it to read the agent docs, the rule catalogs, and five diffs.

## Rule

Give a gpt-6-luna CODE reviewer at most two files per slice; five files hit its context limit.

## Guard

Split the slice into sub-slices of one or two files with a scoped read list; all three passed (`docs/reviews/2026-12-05-forecast-percentage-settings-code-branch-r1.md`). Related: L333 (rerun on the cli row). Guard: none yet.

## Evidence

Dispatches ctx_f578341dec78 and ctx_14865e7a3804 (BLOCKED), then ctx_03bcbb9b7c1b, ctx_f98e0d4d6017, ctx_25e5b983cd5f (APPROVED).
