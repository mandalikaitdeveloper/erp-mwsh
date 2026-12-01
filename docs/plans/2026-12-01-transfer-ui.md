# Transfer Stock UI revision

## Brief

Clarify the existing warehouse transfer flow on desktop and mobile. Follow the planned UI revision in `docs/modules/warehouse/transfer/ui.md` and UI1–UI9 in its README. Defer frontend and backend stock validation until live stock is designed. Preserve backend, permissions, stock posting, and paged loading. Use existing `next_steps`, scoped warehouse options, and `free_qty`.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| FE | This session | T1–T5 | Screen cases and affected tests pass | ARC |
| ARC | This session | T6 | Module records match the delivered screens | QA |
| QA | This session | T7–T10 | Black-box and white-box evidence recorded | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | fe | FE | route | `apps/web/src/features/warehouse/transfer/use.transfer.ts`, transfer route and tests | frontend-route, frontend-testing | FD04, FQ01 | First fail then pass `transfer.routes.test.ts` and `use.transfer.test.tsx` for default tasks, explicit all mapped to API, filters and pagination | – |
| T2 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/transfer-list*`, `apps/web/src/features/warehouse/transfer/transfer.labels.ts`, list tests | frontend-design, frontend-ui, frontend-testing | DS-F01, DS-G01, FU05 | First fail then pass `components/transfer-list.test.tsx` for tabs, counts, status filter, every next-step code and hash target, loading before section availability, empty link and responsive priorities | T1 |
| T3 | fe | FE | form | `apps/web/src/features/warehouse/transfer/components/transfer-form*`, form tests | frontend-design, frontend-forms, frontend-ui, frontend-testing | DS-F05, FF01, FQ01 | First fail then pass `components/transfer-form.test.tsx` for wizard, scoped source selection, controlled confirmation, draft, unsaved guard and summary | T2 |
| T4 | fe | FE | ui | detail and prepare components and tests | frontend-design, frontend-ui, frontend-testing | DS-A05, DS-O01, FS01 | First fail then pass `components/transfer-detail.test.tsx` and prepare tests for conditions, next-step role, permissions and concurrent steps | T3 |
| T5 | fe | FE | form | `apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`, receipt tests | frontend-forms, frontend-ui, frontend-testing | FF01, FQ01, DS-A05 | First fail then pass `components/transfer-receive.test.tsx` for free quantity, pending quantities, partial receipt, zero lines, changed version and difference; compare UI elements and permissions | T4 |
| T6 | docs | ARC | docs | `docs/modules/warehouse/transfer/` | module-documentation | UI1–UI9 | Reconcile planned rows with delivered behavior | T5 |
| T7 | qa | QA | qa | `docs/qa/2026-12-01-transfer-ui.md` | frontend-testing | UI1–UI9 | Record black-box cases and browser evidence or unavailability | T6 |
| T8 | qa | QA | qa | `docs/qa/2026-12-01-transfer-ui.md` | frontend-code-review | UI1–UI9 | Record white-box cases for permissions, routing and quantities | T7 |
| T9 | qa | QA | self-review | `docs/qa/2026-12-01-transfer-ui.md` | none (QA checklist: docs/qa/README.md) | UI1–UI9 | Review evidence and unresolved findings | T8 |
| T10 | qa | QA | hand-off | `docs/qa/2026-12-01-transfer-ui.md` | none (hand-off) | UI1–UI9 | Record QA outcome for user | T9 |

## Ownership

| Track | May write | Must not write |
|---|---|---|
| fe | `apps/web/src/features/warehouse/transfer/`, transfer routes and tests | backend, shared contract, architecture |
| docs | `docs/modules/warehouse/transfer/`, this plan | production source |
| qa | `docs/qa/2026-12-01-transfer-ui.md` | production source |

## Execution Context

- Job: bugfix; tier: Standard, frontend-only. Team mode: solo; positions SA, ARC, FE and QA: this session; BE: n/a.
- Transport: inline; doc author: this session; Orca is used for independent review.
- Main executor: this session; Parallel executors: FE = this session, BE = none.
- Positions: SA=this session; ARC=this session; BE=n/a; FE=this session; QA=this session.
- FE executor: this session, selected by user.
- Doc reviewer and code reviewer: Claude Sonnet, effort medium.
- Review cap: until approved, user choice.
- Finish: push, draft PR, CI check. GitHub tracking: no.
- Execution mode: 1 (full execution), approved by user; Base commit: 8099370bf; Environment per track: current checkout, frontend Vitest only, no database or Redis required.
- QA report: required for changed screens and forms.
- Contract lock: not applicable; no backend or shared contract change.
- Browser verification requires separate approval under `frontend-testing`.

User deferred stock validation and the live stock model. No BE implementation is part of this plan.

## Review and final verification

The current UI has nine status tabs, a noninteractive next-step label, zero-prefilled receipts, and a single-page create form. These code paths explain the reported flow gaps. Run the frontend security gate and independent code review. Run `frontend-verify` on the final commit. Run `branch-finish` before push and draft PR. Browser evidence requires separate approval.


## Ledger

| Item | Evidence | Result |
|---|---|---|
| Discovery | `docs/modules/warehouse/transfer/README.md` | Ready 2026-12-01, user; stock validation deferred |
| Design and plan review round 1 | `docs/reviews/2026-12-01-transfer-ui-plan-r1.md` | Changes requested on `8e8a740c5`; revised |
| Design and plan review round 2 | `docs/reviews/2026-12-01-transfer-ui-plan-r2.md` | Changes requested on `0bbc1caf0`; revised |
| Design and plan review round 3 | `docs/reviews/2026-12-01-transfer-ui-plan-r3.md` | Changes requested on `ad6bad758`; stock validation deferred |
| Design and plan review round 4 | `docs/reviews/2026-12-01-transfer-ui-plan-r4.md` | Approved on `64a25f64a`; documentation notes applied |
| T1 | `e5f403c58`; baseline 49 tests passed; RED 3 expected failures; route and hook tests | 27 passed |
| T2 | `8c70444ae`; list UI suite | 23 passed |
| T3 | `bc7b847bc`; wizard UI suite | 23 passed |
| T4 | `f2b1bfd29`; detail and prepare UI suites | 60 passed |
| T5 | `63c59d8f5`; receipt UI suite | 8 passed |
| Security | `docs/reviews/2026-12-01-transfer-ui-fe-security.md` | PASS; 27 changed files |
| Code review | `docs/reviews/2026-12-01-transfer-ui-code-r3.md` | APPROVED at `977d15b90` |
| QA | `docs/qa/2026-12-01-transfer-ui.md` | User black-box sign-off pending; browser not run |
