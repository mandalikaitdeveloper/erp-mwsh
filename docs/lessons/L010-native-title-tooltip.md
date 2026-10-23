# L010 — No native title tooltip in features

Date: 2026-10-20 · Area: frontend · Source: verify · Status: active
Keywords: title, tooltip, DS-N02, verify-greps, native control

## Symptom

The verify grep found a `title=` tooltip on a truncated table cell.

## Cause

A native tooltip is the fastest fix for truncated text, and the agent forgot the DS-N02 ban.

## Rule

Never use a title attribute as a tooltip in features or routes; use CSS truncation or shadcn Tooltip.

## Guard

`.agents/skills/frontend-verify/SKILL.md` step 6c (`scripts/verify-greps.ts`, test case `<span title=...>`); `.agents/skills/frontend-ui/SKILL.md` → native control ban.

## Evidence

Adopted on 2026-10-20 from an earlier project.
