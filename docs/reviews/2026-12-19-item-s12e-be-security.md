# Security review — item S12e parity fixes (track be, be-forecast, be-item)

Branch `bugfix/item-legacy-parity` · Plan `docs/plans/2026-12-19-item-s12e-parity-fixes.md` (T13) · Reviewer: BE self-review (claude:claude-opus-5-5); the CODE review by `codex:gpt-6-luna` follows under QA (T17).

Scope: apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts, apps/api/src/modules/application/purchase/po/po.service.ts, apps/api/src/modules/application/qc/incoming/incoming.service.ts, apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts, apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts, apps/api/src/modules/application/item/issuance/issuance.service.ts, apps/api/src/modules/application/item/issuance/issuance-report.shared.ts, apps/api/scripts/item-migration/stage-items.ts, apps/api/scripts/item-migration/stage-suppliers-recipes.ts, apps/api/scripts/item-gate/{intended-relations,intended,gap-report,index}.ts, apps/api/scripts/item-gate/intended-slices.json, and the tests of these files.
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: the checklist below on the diff `dc69952c8..HEAD`; `bun run check:security` on the committed branch (output in the ledger row `self-review BE`).
Status: PASS

## Routes reviewed

No route is added, removed, or changed. The changed reads serve existing routes with their existing guards:
- `GET /api/app/purchase/po/:slug` (`requirePerm` purchase PO read keys, unchanged).
- `GET /api/app/qc/incoming/:slug` (QC incoming read key, unchanged).
- `GET /api/app/forecast/rm`, `/:item_id`, `/:item_id/open-po` (`forecast:rm:read`, unchanged; `rm-forecast.routes.test.ts` keeps 401, 403, 404).
- `GET /api/app/item/issuance/{type}`, `/rekap`, `POST …/report/csv|print`, `…/rekap/report/csv|print` (item issuance read and export keys, unchanged; report rate limiter unchanged).
The scripts `item:migrate` and `item:gate` are operator tools (no route).

## Checked, no issue

- Business rules: BR22–BR29 each name a test (AC36–AC47, AB7; plan ledger T6–T12).
- Authorization (S01, S05): no route or key change. AB7: the old audit entry takes the SKU and unit only from the lines of the same PO (`po.service.ts`, map built from `detailItems` of that PO); test `AB7: an old entry that names a line of another PO takes no snapshot of that PO`.
- SQL (D04, D05): every new statement is a tagged template or `Prisma.sql`; ids and dates are bound parameters (`= ANY(${itemIds}::text[])`, `${itemId}`, `${monthStart}`); `Prisma.raw` only for the constant alias `"si"`. No `$queryRawUnsafe`.
- N+1 and cost (D09, D10, S22): monthly Open PO and Work Order PO gaps are one statement per page (test: equal pg query count for 1 and 3 items); the dialog is one statement plus one count on an empty page; `take` max 100 (`QueryForecastRmOpenPoSchema`); the window is fixed (24 + 12 months). The RM issuance list now lists every live RM item: `take` max 50/100 (`issuance.schema.ts`), the report path counts first and refuses above `REPORT_MAX_ROWS` (`issuance-report.shared.ts:95-97`). The FG-mode display usage reuses the batched `loadItemUsageMap` once per page.
- Input (H02, H03): no new request field; queries go through the existing `validate("query", …)` schemas.
- Data exposure (H04, E04): the Open PO dialog returns the fields of `ResponseForecastRmOpenPoSchema` (supplier name, PO number, quantities), as `main` did for the same key; the timeline returns the existing `PurchaseOrderAmendAuditSchema` shape; no secret, hash, or internal flag. Error paths unchanged (an old audit entry of neither shape still refuses, AC38).
- Integrity (S10–S14, D12–D14): no write path changed on a request route. `item:migrate` keeps its one transaction (BR13); it now copies timestamps from the source rows only (server data, no user input).
- Jobs, outbound calls, organization scope (J04, C04, S09, S21, S23): none touched.

## Coverage (owasp.md)
- Idempotency: n/a: no mutating endpoint changed; the script keeps its run-once precondition (BR12).
- Race conditions: n/a: read paths only on request routes; the script runs in one transaction.
- N+1: not found: checked the new statements (one per page; pg query count test) and the FG-mode usage read (one batched read).
- A01 Access control / API1 / API5 / API7: not found: no route or key change; AB7 scope test; no outbound URL.
- A02 Misconfiguration / API8: not found: no env, CORS, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token, password, or key code touched.
- A05 Injection: not found: tagged templates and bound parameters only; gate report cells pass through `cell()` escaping.
- A06 Insecure design / API6: not found: display-only change of BR24 proven by AC47 (planned values unchanged).
- A07 Authentication / API2: n/a: no auth path touched.
- A08 Data integrity: not found: stored audit rows are never rewritten (AC36 asserts the row is unchanged).
- A09 Logging and alerting: n/a: no log statement added.
- A10 Exceptional conditions: not found: unknown audit shape still refuses (AC38); empty pages return total 0.
- API3 Object properties: not found: response schemas unchanged.
- API4 Resource consumption: not found: `take` caps, export count cap, fixed month window.
- API9 Inventory: n/a: no route added.
- API10 Third-party APIs: n/a: none called.

## Abuse-case walk

No mutating endpoint is in scope. For the changed reads: 3 low-privilege → the unchanged `requirePerm` answers 403 (existing route tests); 4 other scope → AB7 test (another PO's line is not read); 7 CSV → the issuance exports keep the shared formula-safe serializer (`lib/table-report.ts`). Questions 1, 2, 5, 6 are n/a (no write).
