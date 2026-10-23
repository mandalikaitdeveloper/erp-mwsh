# L032 — Write the lesson at the incident

Date: 2026-10-23 · Area: process · Source: user · Status: active
Keywords: lesson, branch-finish, incident, review, finding

## Symptom

On `feature/po-negotiated-rate` the agent met 11 accepted review findings, one user correction, and two blocked commands, but wrote no lesson until branch-finish. The user asked: "kenapa lessonsnya harus ditulis terpisah?"

## Cause

`feature-execute` step 6 and flow §8 already say "write the lesson now". The agent treated the step as optional while it fixed findings, and `branch-finish` §3 only checks afterwards. Nothing blocked a fix commit without its lesson.

## Rule

Write the lesson in the same commit as its fix, never batched at branch-finish.

## Guard

Existing: `feature-execute` step 6, flow §8, and `branch-finish` §3 (backstop only). None yet blocks a fix commit without its lesson. Follow-up (docs branch): make the lesson part of each fix and review-disposition step in `feature-execute` and `prompt-review.md`.

## Evidence

`docs/reviews/2026-10-23-po-negotiated-rate-code-branch-r1.md` (11 accepted findings, no lesson); this lesson's commit.
