# L410 — A test never trusts the SQL order of text values

Date: 2026-12-02 · Area: database · Source: execution · Status: active
Keywords: collation, locale, ORDER BY, glibc, macOS, en_US, sort, migration-test, CI

## Symptom

The CI job `backend-migration` of PR #687 failed. The test "BR21: the new tables have foreign keys to items, warehouses, and the own document table only" expected `item_stock_condition_documents` before `items`. CI returned `items` first. The same test passed locally.

## Cause

The query used `ORDER BY 1` on table names. Both databases use the locale `en_US.UTF-8`, but the libraries differ. glibc in CI ignores `_` when it sorts text; macOS sorts byte by byte. So the SQL order of text depends on the host.

## Rule

Sort text values in JavaScript before you compare a list; never assert the SQL text order.

## Guard

`apps/api/src/test/migration/item-stock.migration.test.ts` now sorts with `.sort()` before `toEqual`. none yet for other tests: the follow-up is one line in `.agents/skills/backend-testing/SKILL.md`.

## Evidence

CI run 46897725146, job `backend-migration`, `item-stock.migration.test.ts:265`. Local `test:migration` passed before the fix.
