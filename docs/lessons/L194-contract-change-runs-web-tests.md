# L194 — Shared contract change runs web tests

Date: 2026-11-19 · Area: process · Source: verify · Status: active
Keywords: openapi, permission, drp, integration-docs, web, main, red

## Symptom

After the Purchase branch merged `origin/main` `79c87c4f7`, the web gate failed 5 logic tests and the UI suite failed 2 tests. The same 7 tests failed on `origin/main` itself.

## Cause

Commit `03bf46caf` added two endpoints to `docs/integration/openapi.v1.json`, and PR #354 added a fifth `drp:` key. Neither ran the web tests that read those sources. CI was blocked, so nothing caught it before the merge.

## Rule

After an OpenAPI or permission key change, run the web logic and UI suites before merge.

## Guard

The existing web tests detect the drift when someone runs them. The CI `frontend` jobs run them once billing works. No local check forces them: none yet.

## Evidence

`integration-docs.test.ts`, `integration-docs.panel.test.tsx`, `permission-scope-panel.test.tsx`; fix `a1850465f`; review `docs/reviews/2026-11-19-purchase-flow-simplify-code-branch-r7.md`.
