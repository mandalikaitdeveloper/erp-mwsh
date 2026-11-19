# L193 — An OpenAPI path needs docs panel content

Date: 2026-11-19 · Area: frontend · Source: verify · Status: active
Keywords: openapi, integration-client, docs-panel, ENDPOINT_PURPOSE, PARAM_HINTS

## Symptom

`bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` failed on `origin/main`. Three tests failed. The messages were `page: expected undefined to be truthy` and `listCatalogFinishedGoodsPage: expected undefined to be truthy`. The failure predated the warehouse branch.

## Cause

A change added the finished goods page and filter-options paths to `docs/integration/openapi.v1.json`. It did not add their copy to `integration-docs.content.ts`. It also added a `catalog` endpoint with other parameters, so the shared catalog parameter group became empty. The docs panel test reads the OpenAPI file. A backend-only change did not run it.

## Rule

Run the integration-client web tests whenever docs/integration/openapi.v1.json changes.

## Guard

None yet. The test `integration-docs.test.ts` catches the gap, but only when someone runs it. Follow-up: add this rule to a backend-endpoint skill step in a `docs/` branch.

## Evidence

Branch `feature/drp-warehouse-integration`. The fix is the commit `fix(integration): document finished goods page and warehouse reads in the integration docs panel`. The failing run is in `/tmp/erp-warehouse/out-t12-erp.txt`.

Same class: permission-scope-panel.test.tsx counted four drp keys after drp:finished-goods:read (fixed 5a379896a).
