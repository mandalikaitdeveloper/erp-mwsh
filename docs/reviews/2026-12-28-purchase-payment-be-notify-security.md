# Security Review — Purchase Payment, track be-notify (T24)

Scope: apps/api/src/modules/application/me/notification/notification.service.ts, apps/api/src/test/me/notification/notification.reminder.test.ts, apps/api/src/test/me/notification/notification.reminder-read.routes.test.ts
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: bun run --cwd apps/api test src/test/me/notification/ (44 pass, 0 fail); NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate (exit 0)
Status: PASS

## Backend Security Review — notification service (apps/api)

The change adds no route, no permission key, no migration, no queue, and no request field. It changes one scope filter and one response projection in `me/notification`.
- Scope filter (S05, S09): `scopeWhere` adds `type: { not: "PO_PAYMENT_TERM_REMINDER" }` for a token without `purchase:payment:read` that is not a system position. The list, the total, the unread count, and mark read share this filter. A hidden reminder row answers 404 on mark read and keeps `read_at` null (AB4).
- Own rows only: `account_id` stays in the same `where`. Another account's reminder answers 404 (AB2).
- Category scope: the existing readable-category filter (BR32) still applies to a reminder row. A holder of the payment key without the PO category key sees nothing (AB4).
- Response projection (API3): `payment_term_reminder` holds the snapshot of the term only (slug, number, due date, offset, remaining amount, currency, flag). No account, no document, and no supplier field leaves the API.
- No raw SQL, no interpolation. The select is a fixed Prisma `select` (S10, D12).
- Mark read keeps the atomic `updateMany` with `read_at: null`; a repeat changes nothing.

### Coverage (owasp.md)
- A01 Access control / API1 / API5: not found — the key filter is applied on all three reads and tested for each (list, count, mark read).
- Idempotency: not found — mark read is unchanged.
- Race conditions: not found — no new check-then-act.
- N+1: not found — the reminder joins the existing single `findMany`.
- A03 Supply chain: n/a — no dependency change.
- A05 Injection: not found — no SQL or shell input added.
- API3 Object properties: not found — the new field is read-only and holds no secret.
- API4 Resource consumption: not found — pagination is unchanged.
- Other lines: n/a — no config, auth flow, or third-party call changed.
