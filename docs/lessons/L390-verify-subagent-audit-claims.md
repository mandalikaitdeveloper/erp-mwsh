# L390 — Verify subagent audit claims before editing

Date: 2026-12-04 · Area: process · Source: execution · Status: active
Keywords: audit, subagent, claim, explore, stale, skills

## Symptom

Four read-only subagents audited all skills. Three of their claims were false at HEAD: `FormulaHeader` and
`listPageCount` exist, and the skill line on `config/prisma` imports matched arch D1.

## Cause

A subagent reads excerpts and greps with narrow patterns. A miss reads as "does not exist". Its report
uses the same confident tone for a checked fact and a missed search.

## Rule

Before you edit from a subagent audit, check each claim against the code at HEAD.

## Guard

The plan Design step 1 and the ledger record each wrong claim. No skill line yet: none yet.

## Evidence

`docs/reviews/2026-12-04-skills-audit.md` (B8 and F8 corrections), ledger rows T1 and T2 of
`docs/plans/2026-12-04-skill-guidance-fixes.md`.
