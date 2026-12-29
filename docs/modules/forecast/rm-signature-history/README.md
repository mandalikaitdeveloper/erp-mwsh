# RM signature revocations

## Problem and impact

RM planners can see signatures in [Riwayat](../recommendation-responsive/ui.md) but cannot tell when someone revoked them.
Show one entry per recorded revocation, including prior periods. Keep the original signature visible.

## Codebase findings

- Legacy maker and approver actions store the end time, actor and reason. See `sign-off.shared.ts:207` and `sign-off.approver.shared.ts:134`.
- Both files can also record REVOKED during content replacement. Describe the result without inferring a manual click.
- `recommendation.history.shared.ts:128` excludes those ends. `recommendation.history.routes.test.ts:183` encodes that previous expectation.
- `recommendation.schema.ts:71` and `recommendation.schema.test.ts:52` declare and verify the exact event list.
- `recommendation-history-text.ts:6` maps event labels. `recommendation-history-tab.tsx:59` prefers the display name. Revocations require the recorded email.
- Practice: retain the actor, action, time and context per [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html#event-attributes).
- Practice: keep deterministic page boundaries per [PostgreSQL ordering guidance](https://www.postgresql.org/docs/current/queries-limit.html).

## Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | Show all recorded RM REVOKED ends for makers and approvers. Distinguish roles. Keep signatures and exclude REPLACED_STALE ends. | User and [signature lifecycle](../wo-signature/flow.md) |
| BR2 | Use the recorded ending actor and time. Preserve the group, period, permissions, ordering, paging and other unit histories. | User and [history contract](../recommendation-approval/api.md#history-events) |

## Acceptance criteria

| ID | Rule | Given, when, then |
|---|---|---|
| AC1 | BR1 | Given a revoked maker and approver, opening history shows both role labels once each and both original signatures. |
| AC2 | BR1 | Given REPLACED_STALE or active signatures, reading their history shows no cancellation for those rows. |
| AC3 | BR2 | Given different signing and ending actors, reading a page shows the ending email and time. The count includes each revocation once. |
| AC4 | BR2 | Given other periods, groups or non-RM units, reading history never adds their revocations to the requested RM page. Non-RM behavior stays unchanged. |

## Abuse cases

Use existing scope checks. Deny unauthorized reads. Do not expose signature image links, infer a cancellation from status or introduce writes.

## Coverage

C1–C4 clear from BR1–2. C5–C6 retain the append-only lifecycle. C7–C8 retain the paged list and its empty, error and access states.
C9 has no new integration. C10 retains the existing actor fields and page limits. C11 affects the shared event list, reader and labels.
C12 follows signature role names. C13 uses AC1–4 and affected tests.

## Clarifications

### Session 2026-12-28

- Which units and roles? → RM only. Include every REVOKED record for both roles. Exclude stale replacements.
- Execution? → Kujangga holds all positions. Codex GPT-6 inline, Claude Sonnet review up to two rounds. No issues or push. Affected tests only.

## Ready

Ready: 2026-12-28, user. Two rules, four examples and zero assumptions.

SA hand-off to ARC, Kujangga, Codex GPT-6 inline. Verified AC1–4 against BR1–2 and E1–4. User authorized continuation to ARC.

## Local implementation

Implemented in 9f7cb225cb, 3c32949a82 and b9149871a8. See the [plan](../../../plans/2026-12-28-rm-signature-history.md) and [QA report](../../../qa/2026-12-28-rm-signature-history.md).
