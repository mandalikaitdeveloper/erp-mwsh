# L406 — Check every test helper caller

Date: 2026-12-02 · Area: backend · Source: verify · Status: active
Keywords: test helper, fixture, caller, contract, seedBulkFgItems, import worker

## Symptom

CI run 46900521757 passed both AC87 boundary tests but failed eight Item Stock import worker tests. The affected tests expected 501 or 502 extra items after the template fixture.

## Cause

The shared fixture helper changed from creating a template plus `count` extra rows to reaching a target live total. Worker and chunk callers still passed extra-row counts.

## Rule

Before changing a shared test helper contract, check every caller and preserve its existing semantics.

## Guard

Before changing a shared fixture helper, inspect all callers and preserve their existing semantics. The import-directory suite covers the helper callers; use a separate helper for new semantics.

## Evidence

CI run 46900521757; local RED `ci-686-r2-red-local.log` reproduced eight failures among 241 tests. The fixed import-directory suite passes all 241 tests, including chunk, retry, final-status, and AC87 cases.
