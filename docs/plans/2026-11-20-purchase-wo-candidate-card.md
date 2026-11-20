# Plan: Purchase WO candidate card

Date: 2026-11-20 · Branch: `bugfix/purchase-wo-missing` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: Purchase shows no Work Order that is not yet in a Draft PO, and offers no WO correction.
- Expected result: the "Draf & WO" tab shows the "Kebutuhan dari WO" card (DRAFT and APPROVED WOs with remaining quantity: approve, correction, print, add to draft) above "WO Siap Dibeli".
- Non-goals: no API, contract, permission, or Forecast RM change. "WO Siap Dibeli" stays as it is.

## Design

- Symptom: on `/purchase/po`, tab "Draf & WO", period Nov 2026, no WO shows. Forecast RM shows 163 WOs (all DRAFT). Production dump `mandalika-20261120-034501.dump`.
- Evidence: `GET /purchase/po/candidates/{fragrance,general/local,general/import}` returns 13 / 62 / 88 rows for Nov 2026; `GET /purchase/po/candidates/ready` returns 0 (APPROVED only).
- Root cause: T13 (`44834e489`) removed `<PurchaseOrderCandidatesCard>` from the Draf tab (`git show 44834e489^:apps/web/src/features/purchase/po/components/index.tsx:183-190`). No screen renders it now. This also removed the WO print, against `docs/modules/purchase/flow-simplify/ui.md:68` ("Keep current WO approval and print consumers").
- Expected result source: the user, 2026-11-20 ("di purchase ada WO candidate ... yang belum masuk PO Draft ... dimana bisa dikoreksi"). Choices: restore the old card above "WO Siap Dibeli"; with "Semua kategori", one card per readable category; reviewer `codex:gpt-6-luna medium`.
- Fix: `apps/web/src/features/purchase/po/components/index.tsx` renders one `PurchaseOrderCandidatesCard` per readable category in scope (the selected one, or each readable one). The card period uses `wo_month`/`wo_year`, the same keys as "WO Siap Dibeli", so both lists show one period. The card subtitle names DRAFT and APPROVED WOs, not only approved ones (`candidates-card.tsx:57`).
- Docs: `flow-simplify/ui.md` gets the card row and the user decision.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/components/index.tsx`, `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`, `apps/web/src/test/purchase/po/components/po-list-page.test.tsx`, `docs/modules/purchase/flow-simplify/ui.md` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-list-page.test.tsx src/test/purchase/po/candidates/components` (fails first: card per readable category, card for the chosen category only, card period from `wo_month`/`wo_year`); web typecheck | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session)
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

Lessons: PENDING
