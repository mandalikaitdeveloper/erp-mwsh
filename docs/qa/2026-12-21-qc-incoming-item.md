# QA: QC Incoming item names

Date: 2026-12-21 · Branch: `feature/qc-incoming-item` · Plan: [qc-incoming-item](../plans/2026-12-21-qc-incoming-item.md)
Module: [QC Incoming item names](../modules/qc/incoming-item/README.md)
Head commit reviewed: `3ded26b8c` · Team mode: team · QA holder: Kujangga
Result: PASS for the approved non-browser scope · Sign-off: Kujangga, 2026-12-21

## Environment and checks

- No API or web server ran. API tests used `app.request` and a real isolated PostgreSQL and Redis test slot.
- Test database: `flamboyan_qciitem_contract_test`. Test Redis index: `4`. `NODE_ENV`: `test`.
- Roles: anonymous, non-system without `qc:incoming:read`, read-only, local-only, and system test actors.
- Tools: Bun test, Vitest 4.1.12, React Testing Library, and jsdom. No browser, E2E, Postman, or human check ran.
- Extra state harness: ignored `.design-board/qa/qc-incoming-item/list-states.test.tsx` and its local Vitest config.

| Check | Exit | Result | Evidence |
|---|---:|---|---|
| Serial API service and route tests | 0 | 41 passed, 0 failed | `.design-board/qa/qc-incoming-item/api.log` |
| Incoming table component | 0 | 28 passed | `.design-board/qa/qc-incoming-item/ui.log` |
| Web list service | 0 | 21 passed | `.design-board/qa/qc-incoming-item/web-service.log` |
| Shared Incoming schema | 0 | 87 passed | `.design-board/qa/qc-incoming-item/shared.log` |
| Existing list page and query tests | 0 | 2 and 10 passed | `.design-board/qa/qc-incoming-item/page.log`, `.design-board/qa/qc-incoming-item/query.log` |
| Extra loading, error, empty, and retained-filter DOM checks | 0 | 4 passed | `.design-board/qa/qc-incoming-item/list-states.log` |

Existing O7 evidence at `0c7c4c11b` passed 10,645 API tests with `--workers=2`, 2,659 shared tests, 5,155 web logic tests, and 4,665 UI tests.
The prior four-worker API attempts failed during benchmark fixture setup. The two-worker complete run passed.
O7 also passed API and web typechecks, architecture checks, strict parity, and the security scan.
Its three web warnings concern unchanged files. The ignored development Redis index is `12` per L534.
Only the plan ledger and CODE review record changed between reviewed `c9b9bb8e0` and QA input `3ded26b8c`.

## Black box

These cases inspect service results, route responses, and rendered DOM behavior. A PASS covers the stated observation only.

| ID | AC / abuse | Type | Steps | Expected and actual | Result | Evidence |
|---|---|---|---|---|---|---|
| BB1 | AC1 | Main | Receive only PO item B in two lots; list Incoming. | One preview names B; one row and two lots observed. | PASS | `incoming.service.test.ts:307` |
| BB2 | AC2 | Edge | Rename RM after PO snapshot; list and detail. | Both show the snapshot; fallback and deleted RM cases passed. | PASS | `incoming.service.test.ts:348` |
| BB3 | AC3 | Main | Render three previews with default columns. | Three ordered names appear immediately after Supplier. | PASS | `incoming-list-table.test.tsx:126` |
| BB4 | AC4 | Empty | Render zero previews and an older row without previews. | Each shows `—` without a trigger. | PASS | `incoming-list-table.test.tsx:134,141` |
| BB5 | AC5 | Boundary | Render one and three previews. | All names appear; neither row has a trigger. | PASS | `incoming-list-table.test.tsx:148` |
| BB6 | AC6 | Boundary | Render four and eight previews. | First three names and `+1` or `+5 lainnya` appear. | PASS | `incoming-list-table.test.tsx:155` |
| BB7 | AC7 | DOM interaction | Open the eight-name trigger. | Portal dialog contains all eight in order; row retains three. | PASS (DOM scope) | `incoming-list-table.test.tsx:218`. See [limits](#findings-and-limits). |
| BB8 | AC8 | DOM reachability | Open eight names; inspect the named region. | Region accepts keyboard focus and contains the last name. | PASS (DOM scope) | `incoming-list-table.test.tsx:230`. See [limits](#findings-and-limits). |
| BB9 | AC9 | DOM interaction | Open names on page two with search and status; press Escape. | Focus returns; page and filters remain; no patch runs. | PASS | `incoming-list-table.test.tsx:240`; ignored harness `list-states.test.tsx` |
| BB10 | AC10 | Permission | List as a local-only reader with an import PO. | Filtered page is empty; unfiltered page omits import names. | PASS | `incoming.service.test.ts:377` |
| BB11 | AC11 | Response | Request a readable row and parse its response. | Slug/name pairs exist; full items, lots, timeline, and attachments do not. | PASS | `incoming.routes.test.ts:67`; `incoming.schema.test.ts:377,389` |
| BB12 | AC12 | Negative search | Search for an item name unrelated to a number. | Empty page and zero total observed. | PASS | `incoming.service.test.ts:395` |
| BB13 | AC13 | Link and API | Search a PO prefix with status; inspect the number link and detail result. | Matching row, typed detail target, and matching detail number observed. | PASS | `incoming.service.test.ts:395`; `incoming-list-table.test.tsx:193` |
| BB14 | AB1 | Anonymous | Request list without a token. | HTTP 401 observed. | PASS | `incoming.routes.test.ts:67` |
| BB15 | AB2 | Denied | Request list with a non-system token without the read key. | HTTP 403 observed. | PASS | `incoming.routes.test.ts:67` |
| BB16 | AB4 | Cross-scope | Filter an import PO as a local-only reader. | Zero rows and zero names observed. | PASS | `incoming.service.test.ts:377` |
| BB17 | BR5/BR6 | Invalid query | Request page zero and take 501. | HTTP 422 observed; take 500 and default 25 passed. | PASS | `incoming.routes.test.ts:67,92` |
| BB18 | N5 | Malformed data | Parse a null preview name through the web service. | `ApiClientError(502)` observed. | PASS | `incoming.service.test.ts` (web):75 |
| BB19 | UI states | Loading, error, empty | Render each list state; activate retry in error. | Skeleton, retry alert, and empty guidance appeared; retry kept filters. | PASS | Ignored harness `list-states.test.tsx`; `incoming-list-page.test.tsx:21` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, AC1, AC2 | `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:43,319,331` | Detail order, one item per row, snapshot/fallback/empty name. | `incoming.service.test.ts:307,327,348,366` | PASS | ID tie and equal-name branches covered. |
| WB2 | BR2, AC3, AC4 | `apps/web/src/features/qc/incoming/components/incoming-list-table.tsx:28,35,108` | Zero/absent previews and one to three names. | `incoming-list-table.test.tsx:126,134,141,148,203` | PASS | Empty name preserves position. |
| WB3 | BR3, AC5, AC6 | `apps/web/src/features/qc/incoming/components/incoming-list-table.tsx:18,30,39` | Trigger only when count exceeds three. | `incoming-list-table.test.tsx:148,155` | PASS | Four and eight boundaries covered. |
| WB4 | BR4, AC7–AC9 | `apps/web/src/features/qc/incoming/components/incoming-list-table.tsx:40-57` | Portal, complete list, named region, Escape, outside click, row switch. | `incoming-list-table.test.tsx:218,230,240,252,264,281`; ignored harness | PASS | No request on open. Browser geometry remains unverified. |
| WB5 | BR5, AC10, AC11, AB1, AB2, AB4 | `apps/api/src/modules/application/qc/incoming/incoming.route.ts:67`; `incoming.service.ts:159-190`; `internal/incoming-read.shared.ts:319-350`; `packages/shared/src/qc/incoming/incoming.schema.ts:609-621` | Permission, category scope, page-only names, DTO projection, missing mapping error. | `incoming.routes.test.ts:67`; `incoming.service.test.ts:377,410,421,431`; `incoming.schema.test.ts:377-446` | PASS | One name query with one array bind; empty page skips it. |
| WB6 | BR6, AC12, AC13 | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:164-190`; `apps/web/src/features/qc/incoming/components/index.tsx:34-65`; `incoming-list-table.tsx:78` | Number prefix, status, paging, URL patch, detail link. | `incoming.service.test.ts:213,395`; `incoming-list-table.test.tsx:182,193,240`; ignored harness | PASS | Name search excluded; saved column order covered. |
| WB7 | AC11, N5 | `apps/web/src/features/qc/incoming/incoming.service.ts:27-31`; `packages/shared/src/qc/incoming/incoming.schema.ts:609-623` | Parse legacy, valid, empty, and invalid previews. | `incoming.service.test.ts` (web):51,66,75; `incoming.schema.test.ts:377-446` | PASS | Detail projection unchanged. |

The changed path is read-only. P2002, P2025, transaction rollback, and lock release do not apply.
The service throws on a missing PO item name mapping; its mapper test covers that error path.

## Security and review

| Track | Evidence file | High/medium open | Result |
|---|---|---:|---|
| be | [BE security](../reviews/2026-12-21-qc-incoming-item-be-security.md) | 0 | PASS |
| fe | [FE security](../reviews/2026-12-21-qc-incoming-item-fe-security.md) | 0 | PASS |

BE-SEC-01 is a low risk related to response size. The list includes every name for the popover.
The API documentation records the take cap and measured payload growth. The page query count stays fixed.
The integrated CODE review by `codex:gpt-6.1-sol`, high, [approved round 1](../reviews/2026-12-21-qc-incoming-item-code-branch-r1.md).
O7 strict parity and security-quality passed. Claude Opus [approved QA round 1](../reviews/2026-12-21-qc-incoming-item-qa-final-r1.md) at `96fe08158`.

## Findings and limits

No new high, medium, or low QA defect was found in the authorized checks.

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BE-SEC-01 | The response grows with all names on a bounded page. | BE/ARC | Accepted by the user, 2026-12-21. Keep the popover without an additional request. |

- Row geometry, responsive width, long-name wrapping, popover collision, touch targets, and actual scrolling were not verified visually.
- The DOM proves the last name exists in a focusable region. It does not prove scrolling reaches that name in a browser.
- The DOM link and API detail result passed. Navigation through a real router and browser was not exercised.
- Browser focus behavior, authenticated screen entry, and human usability remain unverified under the approved no-browser scope.
- The small fixture performance probe does not establish worst-case latency.

## Sign-off

- [x] Every BB and WB row passes within its stated non-browser observation.
- [x] No high or medium finding is open.
- [x] Evidence contains no password, token, cookie, or reset link.
- [x] Independent QA final review approved at `96fe08158`.

QA sign-off: Kujangga, 2026-12-21. Browser and human sign-off: not performed.
