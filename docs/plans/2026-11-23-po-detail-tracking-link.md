# Plan: Link from the PO detail to Pelacakan PO

Date: 2026-11-23 · Branch: `feature/purchase-tracking-sheet-forms` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/tracking](../modules/purchase/tracking/README.md)

## Brief

- Goal: a user on the PO detail (`/purchase/po/$slug`) reaches the tracking of that PO only through the sidebar
  and a search in the tracking list.
- Expected result: the PO detail header shows `Lihat Pelacakan` for a trackable PO when the user can read
  tracking. It opens `/purchase/tracking/$poSlug` with the tab of the PO status. The topbar of the PO detail
  shows "Pesanan Pembelian (PO)" instead of "ERP".
- Non-goals: no change to `@erp/shared`, the API, or permissions. No link back from the tracking detail.

## Design

- New `apps/web/src/features/purchase/po/components/po-tracking-link.tsx`: an outline `Button asChild` with
  a router `Link` (icon `Truck`, label `Lihat Pelacakan`). It renders only when `po.status` is in
  `PURCHASE_TRACKING_STATUS` (`@erp/shared`) and `canReadTracking` (`tracking-access.ts`) passes for the
  session. Search: `{ tab: "active" }` for ORDERED and PARTIALLY_RECEIVED, `{ tab: "history" }` for RECEIVED
  and CANCELLED, so "Kembali ke Daftar" lands on the right tab.
- Place it in the header actions of the PO detail (`PurchaseOrderDetailActions`, before `Cetak PDF`) and of
  the cancelled summary. It is a secondary action (DS-B01: no second primary).
- `usePageTitle("Pesanan Pembelian (PO)")` in the PO detail page component.
- The backend `requirePerm` on `GET /purchase/tracking/:poSlug` stays the authority (FS01); the link is UX.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-tracking-link.tsx` (new), `po-detail-actions.tsx`, `po-detail.tsx`, test `apps/web/src/test/purchase/po/components/po-detail.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-detail.test.tsx` (new cases fail first: link shown for ORDERED with tracking read, history tab for RECEIVED and CANCELLED, hidden for DRAFT and PENDING_APPROVAL, hidden without tracking read) | – |
| T2 | fe | FE | docs | `docs/modules/purchase/tracking/ui.md` (screen flow: entry from the PO detail), `docs/modules/purchase/ui.md` (PO detail header action). Hand-off: commit, report to the main session for review and `frontend-verify` | `module-documentation` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`, `bun run --cwd apps/web test:ui`, `bun run --cwd apps/web build` | T1 |

## Execution Context

- Plan approved: user, 2026-11-23 ("Connected PO Detail -> Pelacakan PO … lanjutkan hingga PR")
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: codex:gpt-6-luna effort high (the user's executor for this branch, 2026-11-23)
- Code reviewer: claude:opus (this session; another model family than the executor)
- Review cap: 3
- Finish: push + PR when the tests and the QA check pass (user, 2026-11-23)
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Build | T1 | FE:codex:gpt-6-luna | `ca20c89ac` → `706977ab4` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-detail.test.tsx` | 0 | Added tests for ORDERED active, RECEIVED history, CANCELLED history, hidden DRAFT/PENDING_APPROVAL, and hidden without tracking read. |
| Build | T2 | FE:codex:gpt-6-luna | `706977ab4` → `77b3fd825` | `apps/web gate`; `apps/web test:ui`; `apps/web build` | 0 / 0 / 0 | Gate: 3,625 logic tests passed. UI: 2,602 tests passed. Build completed. |
| review | CODE r3 | claude:opus | `2342b226a` | diff review + browser :3011 | – | 1 low (search defaults and status list repeated); fixed |
| fix | r3 | codex:gpt-6-luna | `2342b226a` → `2d43402ba` | PO detail UI test, web gate | 0 | 58 tests passed |
| qa | Q1 | codex:gpt-6-luna | `2d43402ba` → `248e4ccc8` | tracking UI suite, web gate | 0 | label follows edit access; 2 tests added |
| verify | all | claude:opus | `248e4ccc8` | `frontend-verify` full gate | 0 | see Record |

## Record

Frontend verification on `248e4ccc8` (claude:opus): `check` 0 errors, 2 warn in untouched files, arch 10 passed, tsc 0; `test:logic` 413 files, 3,625 passed; `test:ui` 271 files, 2,604 passed; `build` passed; route tree clean; `verify-greps --include-ui` no hit (831 added lines); `check-parity --strict` 0 error 0 warn; `check:bun` ok; commit-msg 26 ok; `bun audit` skipped, no dependency change.

QA report: `docs/qa/2026-11-23-purchase-tracking-sheet-forms.md` (black box of the three plans on this branch, user asked for QA)

Lessons: none — round 3 and Q1 were label and DRY fixes already covered by DS-W01 and the DRY rule
