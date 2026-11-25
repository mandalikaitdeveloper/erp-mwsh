# L286 — Reviewer sent only a summary

Date: 2026-11-25 · Area: review · Source: review · Status: active
Keywords: orca, codex, reviewer, worker_done, summary, findings, format, review

## Symptom

CODE review r1 of the `po-number-edit` fe track (Codex `gpt-6-luna`, Orca worker `ctx_f34aaad92d0e`) sent a `worker_done` body of one sentence: "Verdict: REVISE. Saya menemukan validasi nomor manual …". No finding had a path, severity, or evidence, so no disposition was possible.

## Cause

The review spec asked for the reply format, but the Orca worker reports through the `worker_done` body, and the spec did not say that the whole formatted reply goes there. The reviewer wrote a summary as the message.

## Rule

Tell an Orca reviewer to put the complete formatted reply in the worker_done body.

## Guard

The later review specs of this branch (`code-fe-r2`, `code-be-r1`) say: put your COMPLETE reply in the worker_done body. Follow-up: add the line to `.agents/prompt-review.md` → Prompt on a `docs/` branch.

## Evidence

`docs/reviews/2026-11-25-po-number-edit-code-fe-r1.md` (full reply from the follow-up dispatch `ctx_bf58191aa808`).
