# L010 — No native title tooltip in features

Date: 2026-10-20 · Area: frontend · Source: verify · Status: active
Keywords: title, tooltip, DS-N02, verify-greps, native control

## Symptom

The verify grep found a `title=` tooltip on a truncated table cell.

## Cause

A native tooltip is the fastest fix for truncated text, and the agent forgot the DS-N02 ban.

## Rule

Do not add a title attribute for a tooltip in src/features or src/app; truncate with CSS or use the shadcn Tooltip (DS-N02).

## Guard

`frontend-verify` step 6c (`verify-greps.ts`, test case `<span title=...>`); `frontend-ui` → native control ban.

## Evidence

Ported from RUST-TURBO L016 (2026-10-20).
