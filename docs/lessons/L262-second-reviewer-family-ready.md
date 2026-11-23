# L262 — The only cross-family reviewer ran out of quota mid-review

Date: 2026-11-23 · Area: process · Source: execution · Status: active
Keywords: reviewer, quota, 429, agy, roster, family, probe

## Symptom

During the fe CODE review of `qc-count-decision-ux`, AGY answered 429 `RESOURCE_EXHAUSTED` ("Individual quota reached … Resets in 126h") for two of three slices. AGY was the only reviewer family that differed from both builders (Claude, GPT).

## Cause

The roster named one code reviewer for the whole run and probed no fallback. Two builder families left only one valid family for a whole-branch review.

## Rule

Before a long Full run, probe a second reviewer family that differs from every builder.

## Guard

None yet. Follow-up: `orchestrator/references/roster.md` asks a fallback code reviewer and probes it in O3. This run split the branch review by author family instead (be half: Codex; fe half: Claude Opus).

## Evidence

Raw replies `/tmp/qc-count-decision-ux/code-fe-dialogs-r1-out.txt`; review record `docs/reviews/2026-11-23-qc-count-decision-ux-code-fe-r1.md`; plan Execution Context reviewer note.
