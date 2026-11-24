# DESIGN review r1 — auth-credential-hardening

- Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only` (roster answer, start-feature step 4)
- Author: Claude Code, `claude-opus-5.5`
- Reviewed commit: 3ffdc4ffe
- Target: ADR 0010, `docs/modules/auth` and `docs/modules/sso` deltas, plan `## Discovery`
- Verdict: REVISE

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] BR4 can reject a login issued after revocation because both times use millisecond `Date.now()`. The SSO design also loses revocation evidence on account deletion and does not recover role revocations lost before deployment.

Findings:

- id: F1
  severity: medium
  rule: D14
  path: `docs/plans/2026-11-24-auth-credential-hardening.md:123,145`; `apps/api/src/modules/auth/auth.service.ts:120,215`
  evidence: BR4 rejects `iat` at or before the revocation time, while AC8 requires a later login to succeed. Both login and refresh capture `issuedAt` with `new Date()` under the account lock. If a revocation and the next login occur in the same millisecond, their timestamps can match and the new token is rejected. Different API-host clock skew can also reverse the timestamp order despite the lock.
  fix: Use a revocation marker and issue ordering that cannot collide or depend on API-host clocks, then define AC8 against that ordering.

- id: F2
  severity: medium
  rule: D14
  path: `docs/modules/sso/data.md:140-148`; `apps/api/prisma/schema.prisma:2701-2703`
  evidence: The reconciler compares `SsoSession.created_at` to `Role.sso_revoked_at`. `created_at` uses the database’s `now()` at transaction start; the design only says the role time is taken after `RBAC_GRANT` and does not specify a shared clock source. If the database clock is ahead of the API clock, a session created before the role edit can have a later timestamp and survive reconciliation.
  fix: Generate both compared times from the database, with the role timestamp taken after acquiring `RBAC_GRANT`, or use an ordering marker instead of timestamps.

- id: F3
  severity: medium
  rule: D14
  path: `docs/modules/sso/data.md:145-153`; `apps/api/src/modules/application/user/user.service.ts:325-330`; `apps/api/prisma/schema.prisma:339-344`
  evidence: A suspended account can be hard-deleted before reconciliation. The delete cascades its refresh rows, while `SsoSession.subject` has no account foreign key and remains. If the end job was lost, the account marker disappears with the account and the family cause disappears with the refresh rows; the reconciler then has no cause to end the session.
  fix: Preserve revocation evidence independently until sessions end, or make account deletion complete the durable SSO end before removing that evidence.

- id: F4
  severity: medium
  rule: D14
  path: `docs/architecture/0010-durable-session-revocation.md:62`; `docs/modules/sso/data.md:135-140`; `docs/plans/2026-11-24-auth-credential-hardening.md:128,203`
  evidence: The migration has no backfill, and the new role marker only records edits after deployment. A pre-deploy role edit whose end job was lost leaves `sso_revoked_at` null; if its refresh family remains live, the first reconciler run has no matching cause. The ADR’s first-run recovery statement covers revoked families only.
  fix: Define a rollout recovery for existing open sessions affected by lost role-end jobs, or explicitly bound the guarantee to revocations after deployment.

- id: F5
  severity: medium
  rule: D13
  path: `docs/modules/auth/README.md:174`; `.agents/skills/backend-dev-flow/references/rules.md:119`
  evidence: The SOP decision replaces a database constraint with `GREATEST` in the write. D13 requires every business invariant to have a database constraint as well as a service check; a future write that omits `GREATEST` can lower the timestamp.
  fix: Add database enforcement for monotonic timestamps, or document and approve an explicit D13 exception.

- id: F6
  severity: low
  rule: J01–J03
  path: `docs/plans/2026-11-24-auth-credential-hardening.md:203`; `docs/modules/sso/flow.md:157-158`
  evidence: Q8 requires one bounded query per run, but the flow repeats batches until one contains fewer than 1,000 sessions. The batch size is bounded; the number of queries and total run time are not.
  fix: Cap batches per run and let the next minute continue, or revise Q8 to define the intended bound per batch.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; auth and SSO module delta sections; ADR 0010; Discovery sections Problem, Codebase findings, BR1–BR9, AC1–AC25, Abuse cases, Coverage, and Clarifications; required logger, middleware, auth, RBAC, OIDC, queue, lock, PASETO, and Prisma source files; backend rule catalog; backend-security-review and backend-auth checklists. Checked act-as actor versus target handling, all visible RBAC_GRANT/account-lock writers, family state across rotation, reuse, logout, OIDC logout, and cleanup, plus credential body omission and key redaction. No deadlock cycle found in the listed lock order. The plan’s future task sections were not reviewed, as instructed.

Limitations: Tests and gates were not run, as instructed. The SSO reconciler query is proposed rather than implemented, so its SQL plan and runtime cost could not be verified.```

## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F1 | medium | Accepted | BR3 and new BR4b: every compared time from `clock_timestamp()`; `iat` ≥ revocation time + 1 ms; AC26 |
| F2 | medium | Accepted | `roles.sso_revoked_at` from `clock_timestamp()` after `RBAC_GRANT`; same clock as `SsoSession.created_at` |
| F3 | medium | Accepted | BR6 cause "account no longer exists"; AC27. Same lost-job gap found in the back-channel enqueue: BR6c redelivery, AC28, AC29 |
| F4 | medium | Accepted | BR6d: guarantee bound to revocations after the deploy; Rollout note; ADR consequence |
| F5 | medium | Accepted | `BEFORE UPDATE` trigger with `GREATEST(OLD, NEW)` on both columns (D13); AC30 |
| F6 | low | Accepted | BR6b: at most 10 batches per run |

Candidate lessons: a revocation time compared with a token `iat` or a row `created_at` must come from one clock
(F1, F2); every "after the commit" enqueue needs a durable recovery path, not only the first one (F3).
