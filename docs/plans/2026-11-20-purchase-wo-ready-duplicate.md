# Plan: Purchase WO Siap Dibeli duplicate

Date: 2026-11-20 · Branch: `bugfix/purchase-wo-ready-duplicate` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: the "Draf & WO" tab shows three sections, and every APPROVED WO with remaining quantity shows twice.
- Expected result: the tab shows two sections, "Kebutuhan dari WO" (one card per category in scope) and "Draf PO". "Buat PO dari WO" focuses "Kebutuhan dari WO".
- Non-goals: no API, contract, permission, or Forecast RM change. `GET /purchase/po/candidates/ready` and its shared schema stay; a follow-up issue decides their removal. After "Tambah ke draf" the page stays and shows the notice with the draft link, as before T13.

## Design

- Symptom: `/purchase/po`, tab "Draf & WO" renders "Kebutuhan dari WO", "WO Siap Dibeli", and "Draf PO" (`apps/web/src/features/purchase/po/components/index.tsx:202-221`).
- Cause: T13 (`44834e489`) replaced the candidate card with "WO Siap Dibeli". The bug fix `273925022` restored the card and kept "WO Siap Dibeli" as a non-goal (`docs/plans/2026-11-20-purchase-wo-candidate-card.md`). "WO Siap Dibeli" lists APPROVED WOs only (`apps/api/src/modules/application/purchase/po/candidates/ready.service.ts:47`), a subset of the card (DRAFT and APPROVED). Both use the same add-to-draft dialog.
- Expected result source: the user, 2026-11-20: "WO di isi, lalu keluar WO Candidate purchase -> bisa di correction, if approve masuk PO Draft baru Purchase proses semuanya mulai dari input biaya hingga pajak lalu termin juga - setelah itu bisa ajukan approval / if disabled langsung PO open". This is the flow before T13 (`git show 44834e489^:apps/web/src/features/purchase/po/components/index.tsx:183-190`). AC29 also names two groups.
- Reading: "if approve masuk PO Draft" means an APPROVED WO can go to a draft through "Tambah ke draf" (supplier choice). Approval does not create a draft by itself (BR1, current API).
- Fix: remove `ReadyWorkOrderSection` from the page. Wrap the candidate cards in one section with the focus id of "Buat PO dari WO". Delete the code that only that section used: the component, `useReadyWorkOrders`, `candidatesQueries.ready`, `listReadyWorkOrders`, `readyWorkOrderQuery`, the `wo_search` and `wo_page` URL keys, and their tests.
- Repro: rendering, so a written repro (above) and RED page tests in T1 (`bug-fix` §3 table, last row).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| RED | T1 | claude:sonnet-5-5 | 45ff2444f → (uncommitted) | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-list-page.test.tsx` | 1 | 3 failed, 47 passed: "WO Siap Dibeli" region still rendered; "Buat PO dari WO" did not focus "Kebutuhan dari WO"; `parsePurchaseOrderListSearch` missing |
| GREEN | T1 | claude:sonnet-5-5 | 45ff2444f → 0f759e9d8 | `test:ui src/test/purchase`; `test:logic src/test/purchase`; `bun run --cwd apps/web check` (after `prisma generate` and `apps/api build`, L024) | 0 | UI 45 files, 590 tests; logic 59 files, 568 tests; check 0 error, 2 warn, tsc clean. Cause of the first red `check`: no API dist (L024) and `candidatesKeys.ready` in `use.candidates.test.tsx` |
| GREEN | T2 | claude:sonnet-5-5 | 0f759e9d8 → 8448b475d | `rg "WO Siap Dibeli" docs/modules` | 0 | `ui.md`, `README.md`, `api.md` show two sections, `/candidates/ready` has no web consumer, decision quoted; lesson L200, `lessons.ts check` ok |
| security | T1 | claude:sonnet-5-5 | 8448b475d → see evidence file | `bun run check:security -- --base 59d5e2216 --head HEAD` | 0 | `security-quality: PASS (19 changed files, 1 security scope(s))` · `docs/reviews/2026-11-20-purchase-wo-ready-duplicate-fe-security.md` |
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/components/index.tsx`, `apps/web/src/features/purchase/po/po-list.schema.ts`, `apps/web/src/features/purchase/po/po-list-tabs.ts`, `apps/web/src/features/purchase/po/candidates/{candidates.service.ts,candidates.queries.ts,use.candidates.ts}`, delete `candidates/components/ready-work-order-section.tsx`; tests in `apps/web/src/test/purchase/po/` (`po-list-page`, `po-list-search`, `po-list-tabs`, `routes`; delete `po-ready-wo-section`, `candidates.ready.service`, `use.candidates-ready`) | `frontend-ui`, `frontend-route`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-list-page.test.tsx` fails first: no "WO Siap Dibeli", "Buat PO dari WO" focuses "Kebutuhan dari WO"; an old URL with `wo_search` or `wo_page` still opens the page; then `test:ui src/test/purchase` and `test:logic src/test/purchase` green; `bun run --cwd apps/web check` | – |
| T2 | fe | FE | docs | `docs/modules/purchase/flow-simplify/{ui.md,README.md,api.md}` | `module-documentation` | `ui.md` wireframe and rows show two sections; AC1–AC3, AC29 name "Kebutuhan dari WO"; `api.md` marks `/candidates/ready` as without a web consumer; user decision recorded. Hand-off: FE → QA (solo) | T1 |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (user choice at the Plan stop)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| CODE r1 | T1, T2 | codex:gpt-6-luna medium | 5bd2894f6 | `codex exec -s read-only` (stage CODE; attempt 1 failed to start: `timeout` missing on macOS, no review ran) | 0 | REVISE: F1 medium, security evidence `Re-review: PENDING`; accepted, fixed in 73f2f240b |
| CODE r2 | T1, T2 | codex:gpt-6-luna medium | 73f2f240b | `codex exec -s read-only`, delta only | 0 | APPROVED, no findings |

## Record

QA report: n/a — solo Bug tier

Bug: the Draf & WO tab of `/purchase/po` showed every approved WO twice, in "Kebutuhan dari WO" and in "WO Siap Dibeli".
Root cause: bug fix `273925022` restored the candidate card that T13 replaced, and kept the section T13 added — evidence: `apps/web/src/features/purchase/po/components/index.tsx` rendered both `PurchaseOrderCandidatesCard` and `ReadyWorkOrderSection`; the ready list is an APPROVED-only subset of the card.
Fix: remove the section and the code only it used; wrap the cards in one focusable section; `parsePurchaseOrderListSearch` drops `wo_search` and `wo_page` so old links open (0f759e9d8, docs 8448b475d).
Test: `po-list-page.test.tsx` → "Draf & WO shows two sections only" (3 tests), `routes.test.ts`, `po-list-search.test.ts` — failed before (3 failed, 47 passed), pass after.
Verification: `test:ui src/test/purchase` 45 files 590 tests; `test:logic src/test/purchase` 59 files 568 tests; `apps/web check` 0 error; the full gate follows in `branch-finish` §2.
Security: none — checked: route guard, per-category read, URL key handling, no new request or storage (`docs/reviews/2026-11-20-purchase-wo-ready-duplicate-fe-security.md`).
Review: `docs/reviews/2026-11-20-purchase-wo-ready-duplicate-code-branch-r1.md` REVISE (F1 medium, evidence line `Re-review: PENDING`, accepted and fixed) → `...-r2.md` APPROVED, codex:gpt-6-luna medium
Related risks: `GET /purchase/po/candidates/ready` and its shared schema stay without a web consumer; a follow-up issue decides their removal.
Lessons: L200 (user correction 2026-11-20); related L030
