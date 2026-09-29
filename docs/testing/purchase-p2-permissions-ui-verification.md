# Purchase P2 Permissions UI Verification

## Scope and status

- Inspected: 2026-09-28
- Working tree: `/Users/mandalika/Documents/ERP-FLAMBOYAN`
- Scope: Purchase capability dependencies, source-scoped Supplier lookup,
  retired Supplier-options route, ETA/terms amend behavior, and RBAC
  permission navigation.
- Execution mode: FULL EXECUTION, inline workspace.
- Browser UAT: **NOT RUN**, per user instruction. No API/web server, worker,
  browser, database reset, or fixture creation was performed in this task.
- Real-role fixture inventory: **BLOCKED**; Task 14 local reset/seed was not
  authorized for this continuation. No reset, seed, backup, or fixture mutation
  was attempted.
- Read-only API environment probe resolved `localhost:5432/flamboyan`. Prisma
  `migrate deploy` applied the two pending Supplier index migrations. A
  follow-up `migrate status` reports the schema up to date, and a read-only
  Prisma query confirms the partial Supplier source/name index definition. Host
  Redis answered `PONG`; no service was started, flushed, or changed.

## Automated evidence

| Layer | Command/result | Status |
|---|---|---|
| Shared | `packages/shared bun run gate` — 312 tests, 822 assertions | PASS |
| Monorepo gate | `bun run gate` — shared, API, and web gates completed successfully | PASS |
| API architecture/type | `apps/api bun run gate` — 21 architecture tests, conventions and TypeScript | PASS |
| API focused PO service | `bun test --serial src/test/purchase/po/po.service.test.ts` — 128 pass | PASS |
| API full integration | `apps/api bun run test` on host — 2,229 tests / 4,728 assertions | PASS |
| Web type/architecture | `apps/web bun run check` | PASS |
| Web logic | `apps/web bun run test:logic` — 710 pass | PASS |
| Web UI | `apps/web bun run test:ui` — 645 pass | PASS |
| Web build | `apps/web bun run build` | PASS |
| Root checks | workflow, parity, script tests (74), script TypeScript | PASS |
| Security static gate | `bun run check:security` — 0 findings, evidence file untracked | BLOCKED |

## Prepared real-role/browser matrix

Each row is intentionally marked before runtime. A PASS requires a fresh
fixture, role snapshot, browser/network evidence, and cleanup record; no
historical browser evidence is carried forward.

| ID | Preconditions and role snapshot | Action/assertions | Viewport/evidence | Status |
|---|---|---|---|---|
| AUTH-01 | Buyer with complete category draft bundle; fresh Supplier/RM/warehouse fixtures | Open each category create form; only permitted Supplier family/source and active RM warehouse appear | Desktop + 390px, request log and sanitized role snapshot | BLOCKED — no Task 14 fixture |
| AUTH-02 | Buyer with category permission but no Supplier read | Open list/form and direct master GET; FE makes no lookup and API returns 403 | Desktop, network trace | BLOCKED — no Task 14 account |
| AUTH-03 | Buyer without Warehouse read, then without RM read | List remains readable; create/edit fails closed; corresponding master GET is 403 | Desktop, network trace | BLOCKED — no Task 14 account |
| AUTH-04 | Read-only category role with Supplier read and no write | List/detail/filter work; create/edit and Warehouse/RM lookup unavailable | Desktop, network trace | BLOCKED — no Task 14 account |
| AUTH-05 | Wrong-category non-system role | Deep link, sidebar, landing page and first readable bundle follow exact category guard | Desktop, URL/console capture | BLOCKED — no Task 14 account |
| AUTH-06 | Supplier fixtures with mixed sources and multiple pages | Local/Import filter and count/page are correct; Fragrance includes both sources | Desktop, request payload/result | BLOCKED — no Task 14 fixture |
| FLOW-01 | Buyer role and fresh manual PO fixture | Create, edit, submit; pending status has no number and one version progression | Desktop, API/timeline snapshot | BLOCKED — no Task 14 fixture |
| FLOW-02 | Same actor as FLOW-01 | Attempt approval; SoD denial leaves status, number, audit unchanged | Desktop, 403/network snapshot | BLOCKED — no Task 14 account |
| FLOW-03 | Distinct approver and correction-enabled fixture | Request correction, buyer edits/resubmits, second submission visible | Desktop, timeline snapshot | BLOCKED — no Task 14 fixture |
| FLOW-04 | Distinct approver with approval permission | Approve after validation; ORDERED number issued and WO reservation remains | Desktop, API/data snapshot | BLOCKED — no Task 14 fixture |
| AMD-01 | Ordered fixture, authorized order role | ETA null→date→date→null; each event has actual before/after and survives reload | Desktop, timeline/network snapshot | BLOCKED — no Task 14 fixture |
| AMD-02 | Ordered fixture with unpaid terms | Change due date only; ETA stays unchanged and slug persists | Desktop, timeline snapshot | BLOCKED — no Task 14 fixture |
| AMD-03 | Ordered fixture with unpaid term | Change ETA and term; two events, one version increment | Desktop, timeline/version snapshot | BLOCKED — no Task 14 fixture |
| AMD-04 | Ordered fixture with unchanged ETA/terms | Submit same values or reason only; 422 and no PO/version/event/activity change | Desktop, API and before/after snapshot | BLOCKED — no Task 14 fixture |
| AMD-05 | Two authorized contexts and same ordered fixture | Stale version returns 409; dialog stays open until explicit reload | Desktop, request sequence | BLOCKED — no Task 14 account |
| AMD-06 | Ordered fixture with PAID term | Attempt paid term change; guard rejects without partial write | Desktop, API/data snapshot | BLOCKED — no Task 14 fixture |
| OPS-01 | Payment role and ordered fixture | Pay→unpay(reason)→pay persists audit; non-pay role sees hidden action and 403 | Desktop, network/timeline | BLOCKED — no Task 14 account |
| OPS-02 | Order role and separate outstanding fixture | Cancel remainder; remainder/status/distribution correct and unauthorized action denied | Desktop, API/data snapshot | BLOCKED — no Task 14 fixture |
| OPS-03 | Receive/reverse role and isolated stock fixture | Receipt/reversal preserves stock boundaries and history at desktop/mobile | Desktop + 390px, stock/network capture | BLOCKED — no Task 14 fixture |
| UI-01 | Non-system RBAC admin role | Open dialog; FG/RM nested scopes and each catalog key once, shared channel once | Desktop + 390px keyboard capture | NOT RUN — browser skipped |
| UI-02 | Same admin role with catalog loaded | Search, scope navigation and bulk actions preserve unrelated dirty choices | Desktop + 390px screenshot/state capture | NOT RUN — browser skipped |
| UI-03 | Admin with Purchase write but missing masters | Dependency checklist appears; navigation works; no auto-grant; incomplete save remains possible | Desktop, sanitized selection diff | NOT RUN — browser skipped |
| UI-04 | Admin and mock failed-save/refetch state | Save/reopen diff correct; dirty selection survives refetch; pending/no-change/error disables save | Desktop, network/console capture | NOT RUN — browser skipped |
| UI-05 | Own non-system admin position | Removing `system:position:manage` requires explicit confirmation; cancel is safe | Desktop + keyboard, screenshot | NOT RUN — browser skipped |
| UI-06 | System and non-system positions | Bypass/readiness explanation, focus labels, loading/retry/error and no overflow | Desktop + 390px keyboard capture | NOT RUN — browser skipped |

## Review notes

- The retired `/supplier-options` endpoint is present only as an authenticated
  404 tombstone. FE production consumers use the Supplier/Fragrance master
  query hook.
- Security review found no application findings. The static security command
  cannot treat this report as committed evidence while the report remains
  untracked and no commit was authorized.
- This report is evidence of preparation and automated verification, not a
  production sign-off, deployment approval, or browser UAT completion.
