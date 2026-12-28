# Plan: RM signature revocations

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Full
Module: [Forecast](../modules/forecast/rm-signature-history/README.md)

## Change brief

Restore all recorded maker and approver revocations to RM Riwayat with actor email and end time.
Follow the [read contract](../modules/forecast/rm-signature-history/api.md) and [UI](../modules/forecast/rm-signature-history/ui.md).
Keep other units and REPLACED_STALE ends unchanged. Keep all original signatures.
No migration, writes, new permissions or backfill. Ship the consumer before or with the producer.
Use affected tests only until push. Work inline on the existing local branch. No issues, remote pushes or track PRs.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1 | Ready, UI, self-review | ARC |
| ARC | Kujangga | T2–T4, T9 | Approved contract and records | FE, BE, then QA |
| FE | Kujangga | T5–T6 | Render tests and security | ARC |
| BE | Kujangga | T7–T8 | Route tests and security | ARC |
| QA | Kujangga | T10 | Scoped review and evidence | User before push |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | D/README.md, D/ui.md | feature-discovery, frontend-design | BR1–2 | Ready confirmed. Check E1–4 and AC1–4. Hand off to ARC at 364508a95d. | – |
| T2 | docs | ARC | design | D/api.md, D/flow.md, D/data.md, approval/api.md, this plan | feature-design, feature-plan | H06 | Review the API delta, F1–3 fixes and task graph. Obtain start approval. | T1 |
| T3 | contract | ARC | shared | S/recommendation.schema.ts, S/recommendation.schema.test.ts | backend-dev-flow, backend-testing | H06, T03 | Fail the exact event list first. Add MAKER_REVOKED and APPROVER_REVOKED. Run the shared schema test. Inspect existing Prisma fields. | T2 |
| T4 | contract | ARC | self-review | This plan | feature-execute | H06 | Record SHA and hand off to FE and BE. Expect missing labels in recommendation-history-text.ts:6 until T5. Defer the shared gate, parity and full gates to push. Run app type checks after wiring. | T3 |
| T5 | fe | FE | ui | W/recommendation-history-text.ts, W/recommendation-history-tab.tsx, U/recommendation-unit-tabs.test.tsx | frontend-ui, frontend-testing | FS01, FU04 | Fail both labels and recorded email assertions first. Test name precedence, WIB time, notes and paging in the tab suite. Run web typecheck. | T4 |
| T6 | fe | FE | self-review | FE evidence | frontend-security-review | FS01, FS03 | Check text rendering and unchanged grants. Hand off locally to ARC. | T5 |
| T7 | be | BE | service | A/recommendation.history.shared.ts, B/recommendation.history.routes.test.ts | backend-dev-flow, backend-testing | S05, D09, T03 | Fail the RM end-event expectation first. Retain the stale exclusion. Test both roles, scope, actor, count, time, pagination and non-RM exclusion. Run API typecheck. | T4 |
| T8 | be | BE | self-review | BE evidence | backend-security-review | S01, S05 | Check read guards, tagged SQL and constant query count. Hand off locally to ARC. | T7 |
| T9 | docs | ARC | records | D, PRD, this plan | module-documentation | H06 | Record the integrated diff, design and contract status. Hand off locally to QA. | T6, T8 |
| T10 | qa | QA | review | docs/qa/, docs/reviews/ | frontend-verify, backend-verify | AC1–4, BR1–2 | Record one white-box row per BR and one black-box case per AC. Review security, targeted tests and the code diff. Check local history without business writes. Defer full gates until push. | T9 |

## Ownership

- D = docs/modules/forecast/rm-signature-history. Approval docs = docs/modules/forecast/recommendation-approval.
- S = packages/shared/src/forecast/recommendation. A = apps/api/src/modules/application/forecast/recommendation. B = apps/api/src/test/forecast/recommendation.
- W = apps/web/src/features/forecast/recommendation/components. U = apps/web/src/test/forecast/recommendation.

## Execution Context

- Execution mode: 1 (inline). User approved full inline delivery through local QA without pauses on 2026-12-28. Only affected tests before push.
- Transport: inline. Reviews use Orca.
- Orchestrator: none
- Doc author: codex:gpt-6
- Doc reviewer: claude:sonnet-5-6 medium
- Main executor: codex:gpt-6
- Parallel executors: none. SA, contract, FE and BE use this session.
- Code reviewer: claude:sonnet-5-6 medium
- Review cap: 2
- Finish: stop before push
- GitHub tracking: no
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: docs/qa/2026-12-28-rm-signature-history.md
- Contract SHA: 9f7cb225cb

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T1 | codex:gpt-6 | acbc9c5d15 → 364508a95d | BR and AC mapping | 0 | Ready passed. User authorized ARC. |
| DESIGN | T2 | claude:sonnet-5-6 | abd5b7a5e9 | Read-only review | 0 | [Approved with three low findings](../reviews/2026-12-28-rm-revocation-design-r1.md). Addressed all three. |
| PLAN | T2 | claude:sonnet-5-6 | 3524dda723 | Read-only review | 0 | [Approved](../reviews/2026-12-28-rm-revocation-plan-r1.md). Addressed F1 and F2. |
| self-review ARC | T2 | codex:gpt-6 | 3524dda723 | Read mapping and ownership | 0 | Both role events map to a consumer. The existing endpoint and Prisma fields suffice. |
| contract | T3–T4 | codex:gpt-6 | 5f25b59016 → 9f7cb225cb | Shared recommendation schema test | 0 | Exact event list failed then passed. Existing role, end time, actor and reason suffice. FE receives the two missing label keys. |
| self-review FE | T5–T6 | codex:gpt-6 | f1374a4173 → 3c32949a82 | Web test:ui recommendation-unit-tabs and recommendation-unit-panel | 0 | Two red cases then 75 passed. Web typecheck passed. React text only. |
| self-review BE | T7–T8 | codex:gpt-6 | 3c32949a82 → b9149871a8 | Bun test recommendation.history.routes.test.ts | 0 | Two red cases then 26 passed. Checked scope, authorization and query count. |
| security | T6, T8 | codex:gpt-6 | d24d1e977a | check:security from 1e432c81ec | 0 | [Both scopes passed](../reviews/2026-12-28-rm-revocation-security.md). |
| CODE | T9 | claude:sonnet-5-6 | d24d1e977a → b01ef4a408 | [Approved](../reviews/2026-12-28-rm-revocation-code-r1.md) | 0 | Added the requested Prodev exclusion test. All 27 route tests passed. |
| records ARC | T9 | codex:gpt-6 | b01ef4a408 | Local hand-off | 0 | Standalone records for both roles. Same holder continues to QA under the approved inline mode. |
| QA | T10 | codex:gpt-6 | b01ef4a408 | [QA report](../qa/2026-12-28-rm-signature-history.md) | 0 | All 128 affected tests passed. Checked both widths in Chrome and all seven local records. |
| Type checks | T10 | codex:gpt-6 | b01ef4a408 | Web typecheck, affected API and shared files | 0 | Full API typecheck stopped under memory pressure (143). Changed files passed with their package configs. Full verification remains due before push. |
