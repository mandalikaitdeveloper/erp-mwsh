# L517 — Count the cells of a generated markdown table

Date: 2026-12-08 · Area: docs · Source: review · Status: active
Keywords: qa, report, table, pipe, markdown, generated

## Symptom

The QA final review answered REVISE twice for broken BB rows: a header row parsed as BB1, and rows split by `\|` escapes and raw pipes in agent text.

## Cause

The QA report table was built by a script from agent tables. The orchestrator script printed `bad rows 1`, and the commit went ahead.

## Rule

Before you commit a generated QA table, check every row has the header cell count.

## Guard

Before a QA report commit, a script counts the cells of every BB and WB row and stops on a mismatch. Guard: none yet in a skill; this lesson.

## Evidence

`docs/reviews/2026-12-08-item-s8-forecast-fg-qa-final-r1.md` (F2), `-r2.md` (F1), `-r3.md` (F1).
