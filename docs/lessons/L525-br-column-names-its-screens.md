# L525 — A business rule that names a column names the screens that show it

Date: 2026-12-09 · Area: docs · Source: review · Status: active
Keywords: BR, column, header, wireframe, ui.md, QA, group-table, Stok

## Symptom

The item S3b-1 QA report failed on Q1. BR8 and the `ui.md` wireframes said "One Stok column". The group tables show
the stock as "Stok: n" inside the Net Stock cell, as on staging. The Codex QA review kept the finding at medium for two rounds, and the user had to decide.

## Cause

The design wrote BR8 for the Master RM table and did not name the screens. The UI test checked one stock value, not
the header text. So the gap stayed hidden until the QA black box.

## Rule

When a business rule names a UI column, list its screens and assert that header in a UI test.

## Guard

BR8 and `ui.md` now name the screens (user decision 2026-12-09, QA Q1). None yet in `feature-design`; fold this
lesson into its BR checklist at the next fold.

## Evidence

`docs/qa/2026-12-09-item-s3b1-rm-recommendation.md` Q1; `docs/reviews/2026-12-09-item-s3b1-rm-recommendation-qa-r2.md` F1.
