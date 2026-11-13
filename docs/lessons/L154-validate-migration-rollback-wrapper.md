# L154 — Validate migration rollback wrappers

Date: 2026-11-13 · Area: database · Source: review · Status: active
Keywords: rollback, savepoint, COMMIT, CRLF, migration

## Symptom

The migration transition test replaced exact BEGIN and COMMIT lines without checking the result.
CRLF or a trailing comment could leave COMMIT executable inside the rollback test.

## Cause

The test assumed that source formatting made both replacements reliable.
An unmatched COMMIT could commit reconstructed schema changes and fixtures.

## Rule

Validate rewritten transaction boundaries before executing migration SQL inside a rollback test.

## Guard

`apps/api/src/test/migration/supplier-material-currency.migration.test.ts` validates the rewritten SQL in `migrationWithinSavepoint` before execution.
Tests cover CRLF, whitespace, unsupported transaction starts, and a commented boundary.
The helper validates both savepoint boundaries as whole lines.

## Evidence

`docs/reviews/2026-11-13-supplier-currency-guard-code-branch-r1-slice1.md`, F2.
The new wrapper tests failed before the guard and passed after it.
