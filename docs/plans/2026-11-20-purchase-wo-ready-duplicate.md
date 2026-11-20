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

## Record

QA report: n/a — solo Bug tier

Lessons: PENDING — candidate: a fix that restores a removed section must remove or merge the section that replaced it (user correction 2026-11-20)
