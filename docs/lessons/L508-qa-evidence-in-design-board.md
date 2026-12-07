# L508 — Save QA evidence under .design-board from the start

Date: 2026-12-07 · Area: process · Source: review · Status: active
Keywords: qa, evidence, screenshot, design-board, white box, test title, report

## Symptom

QA final review r1 of F2 asked for exact test titles in the white box rows and for the evidence under `.design-board/qa/<topic>/`; the report pointed to `/tmp` and `/var/folders` screenshots.

## Cause

The QA run saved its screenshots and scripts where the tools put them and wrote titles from memory with an ellipsis.

## Rule

Save QA screenshots and scripts under .design-board/qa/<topic>/; quote exact test titles in white box rows.

## Guard

This lesson; `docs/qa/README.md` already names the folder.

## Evidence

`docs/reviews/2026-12-07-item-fg-builder-recipe-qa-final-r1.md`
