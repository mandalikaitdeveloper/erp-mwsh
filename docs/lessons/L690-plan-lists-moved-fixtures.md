# L690 — List moved fixtures and helpers

Date: 2026-12-29 · Area: process · Source: execution · Status: active
Keywords: fixture, helper, ownership, parallel track, merge, removal, importer, N14

## Symptom

Two tracks of the Estimasi Pembelian job broke only at the merge. One track moved the shared test fixture `test/purchase/po/candidates/prodev-source.fixture.ts` to `test/fixtures/legacy-move.fixture.ts` (T34). Another track deleted the web helper `candidates.totals.ts` (T36). A test of a different track still imported each file.

## Cause

The plan ownership table named the source files of each removal track. It did not list the test fixtures and helpers that the track moves or deletes. The importers in other tracks were not known at plan time. Related: L055 covers renamed labels and removed symbols; this lesson covers moved or deleted test files.

## Rule

Before a plan moves or deletes a test fixture, grep its importers and list each in the ownership table.

## Guard

Plan review: the ownership table lists each test fixture and helper that a removal track moves or deletes, with its importers in other tracks (`rg` at plan time). Follow-up: add the same row to `.agents/skills/feature-plan/references/plan-checks.md` (next skill edit).

## Evidence

Plan `docs/plans/2026-12-29-ppic-purchase-estimate.md`, tasks T34 and T36, merge of the be-legacy and fe-estimate tracks (2026-12-30 run).
