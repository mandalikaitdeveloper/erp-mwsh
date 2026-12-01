# Transfer Stock UI revision

## Brief

Clarify the existing warehouse transfer flow on desktop and mobile. Follow the planned UI revision in `docs/modules/warehouse/transfer/ui.md` and UI1–UI9 in its README. Add backend stock validation for draft saves. Preserve permissions, stock posting, and paged loading. Use existing `next_steps`, scoped warehouse options, and `free_qty`.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| BE | Claude Haiku | B1–B2 | Stock validation tests pass | FE |
| FE | This session | T1–T5 | Screen cases and affected tests pass | ARC |
| ARC | This session | T6 | Module records match the delivered screens | QA |
| QA | This session | T7–T10 | Black-box and white-box evidence recorded | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| B1 | be | BE | service | `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts`, `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts`, `apps/api/src/test/warehouse/transfer/` | backend-dev-flow, backend-database, backend-testing | D12, D14, S10, T07 | First fail then pass create and every-edit stock checks for Good and Reject, Decimal precision, absent balances, scope, same-key replay and save racing with send | – |
| B2 | be | BE | tests | `apps/api/src/test/warehouse/transfer/` | backend-testing, backend-security-review | S10, T07, T11 | First fail then pass prepared quantity send after stock falls, 401 and 403, large quantities, replay conflict and concurrent saves; check existing ledger and lock order | B1 |
| T1 | fe | FE | route | `apps/web/src/features/warehouse/transfer/use.transfer.ts`, transfer route and tests | frontend-route, frontend-testing | FD04, FQ01 | First fail then pass `transfer.routes.test.ts` and `use.transfer.test.tsx` for default tasks, explicit all mapped to API, filters and pagination | – |
| T2 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/transfer-list*`, list tests | frontend-design, frontend-ui, frontend-testing | DS-F01, DS-G01, FU05 | First fail then pass `components/transfer-list.test.tsx` for tabs, counts, status filter, every next-step code, empty link and responsive priorities | T1 |
| T3 | fe | FE | form | `apps/web/src/features/warehouse/transfer/components/transfer-form*`, form tests | frontend-design, frontend-forms, frontend-ui, frontend-testing | DS-F05, FF01, FQ01 | First fail then pass `components/transfer-form.test.tsx` for wizard, scoped source selection, controlled confirmation, draft, stock validation, stale or unavailable item options, server field errors, unsaved guard and summary | T2 |
| T4 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/transfer.labels.ts`, detail and prepare components and tests | frontend-design, frontend-ui, frontend-testing | DS-A05, DS-O01, FS01 | First fail then pass `components/transfer-detail.test.tsx` and prepare tests for conditions, next-step role, permissions, concurrent steps and insufficient-stock send error | T3 |
| T5 | fe | FE | form | `apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`, receipt tests | frontend-forms, frontend-ui, frontend-testing | FF01, FQ01, DS-A05 | First fail then pass `components/transfer-receive.test.tsx` for free quantity, pending quantities, partial receipt, zero lines, changed version and difference; compare UI elements and permissions | T4 |
| T6 | docs | ARC | docs | `docs/modules/warehouse/transfer/` | module-documentation | UI1–UI9 | Reconcile planned rows with delivered behavior | T5 |
| T7 | qa | QA | qa | `docs/qa/2026-12-01-transfer-ui.md` | frontend-testing | UI1–UI9 | Record black-box cases and browser evidence or unavailability | T6 |
| T8 | qa | QA | qa | `docs/qa/2026-12-01-transfer-ui.md` | frontend-code-review | UI1–UI9 | Record white-box cases for permissions, routing and quantities | T7 |
| T9 | qa | QA | self-review | `docs/qa/2026-12-01-transfer-ui.md` | none (QA checklist: docs/qa/README.md) | UI1–UI9 | Review evidence and unresolved findings | T8 |
| T10 | qa | QA | hand-off | `docs/qa/2026-12-01-transfer-ui.md` | none (hand-off) | UI1–UI9 | Record QA outcome for user | T9 |

## Ownership

| Track | May write | Must not write |
|---|---|---|
| be | `apps/api/src/modules/application/warehouse/transfer/`, transfer backend tests | frontend, architecture |
| fe | `apps/web/src/features/warehouse/transfer/`, transfer routes and tests | backend, shared contract, architecture |
| docs | `docs/modules/warehouse/transfer/`, this plan | production source |
| qa | `docs/qa/2026-12-01-transfer-ui.md` | production source |

## Execution Context

- Job: bugfix; tier: Full (frontend and backend). Team mode: solo; positions SA, ARC, FE and QA: this session; BE executor: Claude Haiku.
- Transport: orca; Orchestrator and doc author: this session.
- FE executor: this session, selected by user. BE executor: Claude Haiku, high effort, USD 10 cap.
- Doc reviewer: Claude Sonnet, effort medium. FE code reviewer: Claude Sonnet, effort medium. BE code reviewer and fallback: PENDING.
- Review cap: until approved, user choice.
- Finish: push, draft PR, CI check. GitHub tracking: no.
- Execution mode: PENDING; Base commit: PENDING; Environment per track: PENDING.
- QA report: required for changed screens and forms.
- Contract lock: inspect the existing contract first. No change is assumed; record the lock before BE and FE execution.
- Browser verification requires separate approval under `frontend-testing`.

## Review and final verification

Run backend and frontend security gates and independent code review after their tracks. Run `backend-verify` and `frontend-verify` on the integrated final commit. Run `branch-finish` before push and draft PR. Browser evidence requires separate approval.

The stock check and item options must use consistent current-month, location, item, and condition semantics. Do not force reuse of the paged search query for validation. Inspect the existing validation-error envelope before contract lock. No new shared schema is assumed. An exceeded Claude cost cap stops the worker and returns to the user.

## Ledger

| Item | Evidence | Result |
|---|---|---|
| Discovery | `docs/modules/warehouse/transfer/README.md` | Ready 2026-12-01, user; stock revision approved for design |
| Design and plan review round 1 | `docs/reviews/2026-12-01-transfer-ui-plan-r1.md` | Changes requested; revised for expanded scope |
