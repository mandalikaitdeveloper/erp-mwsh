# L554 — A new list column also goes on the narrow-screen card

Date: 2026-12-12 · Area: frontend · Source: browser · Status: active
Keywords: list, column, card, mobile, narrow, responsive, DataTable

## Symptom

Live QA of termin-tracking S2 at the user's pane width (741 px) showed the PO list as cards. The new column `Estimasi Selesai` was missing there. It showed only in the table at 1440 px.

## Cause

The design and the plan named only the table column. The list renders a separate card component below the table breakpoint, and nothing listed it.

## Rule

When a list gains a column, add the value to its narrow-screen card view too, and test both.

## Guard

The card shows the value on tab `Terbuka` (a69bfeb3e) with a test. Guard: none yet; fold it into `frontend-ui` (DataTable columns and their card view).

## Evidence

`docs/qa/2026-12-12-termin-tracking-s2.md` → Findings Q4 and live L1b.
