# L407 — A route test parses the response schema the web parses

Date: 2026-12-02 · Area: backend · Source: review · Status: active
Keywords: response-schema, envelope, route-test, safeParse, document, contract, WA-F1, item-stock

## Symptom

The whole-branch CODE review found WA-F1. `GET /fg/reject/:slug` sent the bare document. The web service parses `ResponseItemStockRejectSchema`, which is `{ document }`. Every Dokumen reject page would fail to parse. All tests were green.

## Cause

The route test at `reject.routes.test.ts:172` parsed the response with the document schema. The web test mocked `{ document }`. Each side matched its own assumption. No test used the one schema that both sides share.

## Rule

Parse each route response in a backend test with the exact @erp/shared response schema that the web service parses.

## Guard

`apps/api/src/test/warehouse/item-stock/reject/reject.routes.test.ts` now parses create, reverse, and detail with `ResponseItemStockRejectSchema` (lines 83, 173, 209). A follow-up adds one line to `.agents/skills/backend-testing/SKILL.md`. A second line goes in the Contract-ready gate of `.agents/skills/module-documentation/SKILL.md`. Both name the schema that the web service parses, envelope included.

## Evidence

`docs/reviews/2026-12-02-item-stock-fg-reject-code-branch-r1.md`, rows WA-F1 and WB-F1. Related: L275 (web fixtures parsed by the shared schema).
