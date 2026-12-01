# Transfer Stock UI revision

## Brief

Clarify the existing warehouse transfer flow on desktop and mobile. Follow the planned UI revision in `docs/modules/warehouse/transfer/ui.md` and UI1–UI9 in its README. Preserve backend, shared contracts, permissions, business rules, and paged loading. Use existing `next_steps`, scoped warehouse options, and `free_qty`.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| FE | This session | T1–T5 | Screen cases and affected tests pass | ARC |
| ARC | This session | T6 | Module records match the delivered screens | QA |
| QA | This session | T7–T10 | Black-box and white-box evidence recorded | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | fe | FE | route | `apps/web/src/features/warehouse/transfer/use.transfer.ts`, transfer route and tests | frontend-route, frontend-testing | FD04, FQ01 | First fail then pass transfer route and hook tests for default tasks, explicit all, filters and pagination | – |
| T2 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/transfer-list*`, list tests | frontend-design, frontend-ui, frontend-testing | DS-F01, DS-G01, FU05 | First fail then pass list UI tests for tabs, status filter, all next-step links and responsive priorities | T1 |
| T3 | fe | FE | form | `apps/web/src/features/warehouse/transfer/components/transfer-form*`, form tests | frontend-design, frontend-forms, frontend-ui, frontend-testing | DS-F05, FF01, FQ01 | First fail then pass wizard, scoped source selection, confirmation, draft and summary tests | T2 |
| T4 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/transfer.labels.ts`, detail and prepare components and tests | frontend-design, frontend-ui, frontend-testing | DS-A05, DS-O01, FS01 | Run affected UI tests for conditions, next-step role, permissions and concurrent steps | T3 |
| T5 | fe | FE | form | `apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`, receipt tests | frontend-forms, frontend-ui, frontend-testing | FF01, FQ01, DS-A05 | First fail then pass receipt tests for free quantity, partial receipt and calculated difference; compare every revised UI element and permission row | T4 |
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

- Team mode: solo; positions SA, ARC, FE and QA: this session; BE: n/a.
- Transport: inline; Orchestrator: none; Doc author: this session.
- FE executor: this session, selected by user.
- Doc reviewer and code reviewer: Claude Sonnet, effort medium.
- Review cap: until approved, user choice.
- Finish: push, draft PR, CI check. GitHub tracking: no.
- Execution mode: PENDING; Base commit: PENDING; Environment per track: PENDING.
- QA report: required for changed screens and forms.
- Contract lock: not applicable; no contract change.
- Browser verification requires separate approval under `frontend-testing`.

## Ledger

| Item | Evidence | Result |
|---|---|---|
| Discovery | `docs/modules/warehouse/transfer/README.md` | Ready 2026-12-01, user |
