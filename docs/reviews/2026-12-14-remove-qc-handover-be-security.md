# Security review: be track of remove-qc-handover

Date: 2026-12-14
Branch: refactor/remove-qc-handover
Diff: `git diff 0f476e92fceddd2942308c717bf865873fb17cc6..HEAD -- apps/api/src/ apps/api/prisma/migrations/` (T5 ca8af815f, T6 cd81bc46d, T7 2fc061653)
Position: BE
Checkpoint: T8 of docs/plans/2026-12-14-remove-qc-handover.md

Scope: apps/api (qc handover module removal, attachment owners, warehouse guards, incoming responses, role-permission data migration)
Skill: backend-security-review
Findings: 2 found, 0 must-fix. Severity count: High 0, Medium 0, Low 2 (informational).
- BE-SEC-01 Low: the warehouse archive and stock-role guards no longer read handover rows (BR6). A warehouse that only an unfinished handover references could now be archived. This is the deploy prerequisite BR8 (no handover other than RECEIVED, REJECTED, CANCELLED, REVERSED in production). `warehouse.service.ts` (`assertStockRoleChangeable`, `assertNoActiveQcDocuments`, `qcReferenced`).
- BE-SEC-02 Low: stored files of old handover attachments stay in object storage with no route that serves them. No data leak (the route needs an owner key and the owner type is refused), only orphans. `attachment.service.ts`.
Remediation: dispositions (BE, 2026-12-14).
- BE-SEC-01 risk accepted: user decision to leave the tables (BR7) and to own the deploy; the plan and the QA report carry the rollout note BR8. The `hasDownstream` guard still reads the dormant `handed_over_qty` column, so an old lot that was handed over keeps its correction block.
- BE-SEC-02 risk accepted: the later schema cleanup change removes the rows and can purge the files.
Re-review: HEAD of the review record: `bun run check:security -- --base 0f476e92fceddd2942308c717bf865873fb17cc6 --head HEAD` (result in the plan ledger).
Status: PASS

## Scope of the walk

Routes removed: every route under `/api/app/qc/handover` (AC1 test: 404 for a token with every permission). No route added or widened. `attachment.route.ts` and `attachment.service.ts` now allow two owners (INCOMING, ISSUE); the owner type is validated by the shared schema before the permission lookup (AC6 test: 4xx for HANDOVER, never 2xx).

Data migration `20261214120000_remove_handover_role_permissions`: one `UPDATE roles`, static SQL, no interpolation, no schema change. It only removes keys, so it cannot raise a grant. Idempotent (test: second run changes nothing).

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR1, AC1 | `qc.handover-removed.test.ts` "AC1" (5 routes answer 404) |
| BR2, AC3, AC4 | `incoming.direct-receive.test.ts` (AC33 KT to FG, AC4 missing pair refused) |
| BR4, AC6 | `qc.handover-removed.test.ts` "AC6", `attachment.schema.test.ts` |
| BR5 | `incoming.schema.test.ts` "BR5 (remove-qc-handover)" |
| BR6, AC8 | `warehouse.service.test.ts` archive tests, `issue.service.test.ts` allocation test |
| D2 | `remove-handover-role-permissions.migration.test.ts` |

## Abuse-case walk

Removed endpoints: tamper, repeat, low-priv, other scope, amount, posted, file: n/a (404). Attachment endpoints: an owner type other than INCOMING or ISSUE is refused before any lookup. A role that still held a removed key grants nothing (the key is not in the registry) and the migration clears it.

### Coverage (owasp.md)

- Idempotency: unchanged paths; the removed commands took their keys with them.
- Race conditions: no new write path; the PO and lot lock order is unchanged.
- N+1: none added (two guard queries removed).
- A01 / API1 / API5: fewer routes; no widened scope. A02: n/a. A03: no dependency change. A04: n/a. A05: static migration SQL. A06: BE-SEC-01. A07: n/a. A08: contract narrowed, parity check green. A09: the audit event kinds stay in the enum. A10: n/a. API3: the response lost one field. API4, API9, API10: n/a (routes removed).
