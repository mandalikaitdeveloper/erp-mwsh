# L681 — Load new default pins before saving a mounted table

Date: 2026-12-28 · Area: frontend · Source: user · Status: active
Keywords: pinning, defaults, preferences, hydration

## Symptom

The user reported that the right pins did not work. Qty WO showed the unpinned option in FP Import.
Earlier checks opened the table with a fresh profile and missed the existing session.

## Cause

The hook checked only the storage key when deciding whether preferences were ready.
Adding defaults to a mounted table reused the old pins and wrote a marker before merging those defaults.

## Rule

Load the current table defaults before persisting the marker that suppresses their first application.

## Guard

The hook test changes the defaults without remounting. It then checks reload and deliberate release.

## Evidence

`apps/web/src/test/components/table/use-column-pinning.test.ts` — `applies WO defaults when an open table gains them and remembers later releases`.
Before the fix, the right list stayed empty. After the fix, both WO columns appeared while the optional left pin remained.
