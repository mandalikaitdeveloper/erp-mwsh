# DESIGN review r1 — refresh token retention

- Reviewed commit: `bd8c9f7497e65765f6e09c96e7d8d6c9e12fb1f7`
- Reviewer: AGY CLI 1.5.8, model `gemini-3.8-flash-high`, effort `high`, `--mode plan --sandbox`
- Author: Claude Code (`claude-opus-5-5`)
- Reviewer smoke test: AGY 1.5.8 write probes refused (`write_file` and `command` auto-denied, no file left), 2026-11-16

## Reviewer reply

```text
Verdict: APPROVED
Summary: The design for the daily refresh token retention job is sound, comprehensive, and safely isolated from all live auth and SSO flows. The 30-day post-expiry retention window guarantees no race condition or data collision with login, refresh rotation, logout, reuse detection, or SSO sessions, and all acceptance criteria numbers and batch calculations are mathematically consistent. Only one minor rule citation typo was identified in the SOP table and flow notes.

Findings:
- id: F1
  severity: low
  rule: A02
  path: /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/README.md:168
  evidence: In [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/README.md#L168), the SOP decisions table cites `A08` for "No cross-module import: the job touches only refresh_tokens", and [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L65) cites `(ADR 0003, A08)`. According to [rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules.md#L85), rule `A02` (arch `S1`) governs "No cross-feature service import", whereas rule `A08` (arch `B1`) specifically governs "`src/lib/**` stays business-agnostic: it never imports `src/modules/**`".
  fix: Update the rule citation in [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/README.md#L168) and [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L65) from `A08` to `A02` (or `A02 / S1`).

Coverage:
- [AGENTS.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/AGENTS.md#L1-L120) (lines 1-120: monorepo orientation, communication rules, ASD-STE100 writing standard, stack)
- [product-context.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/product-context.md#L1-L120) (lines 1-120: deployment scope, vocabulary, domain boundaries, SSO/auth verification status)
- Target module docs:
  - [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/README.md#L1-L225) (in full: Problem/impact, Codebase findings, Actors/permissions, Scope, BR1-BR8, AC1-AC14, AB1-AB3, SOP decisions, Coverage, Clarifications, Ready hand-off)
  - [data.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/data.md#L1-L54) (in full: ERD, models, delete strategy D11, data rules)
  - [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L1-L66) (in full: status lifecycle, sequence diagram, jobs table, cross-module calls)
- Rule catalogs:
  - [.agents/skills/backend-dev-flow/references/rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules.md) (Sections D, J, C, S, A, G, E, H, T, checker codes R001-R011, Q1-Q4, BSEC001-BSEC005)
  - [.agents/skills/backend-dev-flow/references/rules/architecture.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules/architecture.md#L1-L160) (A01-A08)
  - [.agents/skills/backend-dev-flow/references/rules/jobs.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules/jobs.md#L1-L128) (J01-J10)
- Codebase finding source files:
  - [auth.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/auth.service.ts) (lines 40-140: `getActiveRefreshRateLimitAccount`, `login`; lines 160-335: `refresh`, `logout`, `me`)
  - [schema.prisma](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/prisma/schema.prisma) (lines 265-325: `RefreshToken`, `SuspiciousActivity`, `LoggingActivity`; lines 2200-2225: `SsoSession`)
  - [paseto.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/lib/paseto.ts#L1-L67) (in full: token encryption, decryption, `REFRESH_TOKEN_TTL_SEC`, exp verification)
  - [env.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/config/env.ts) (lines 1-115: `positiveInt`, `STOCK_ATTACHMENT_RETENTION_DAYS`, `REFRESH_TOKEN_TTL_SEC`, `ACCESS_TOKEN_TTL_SEC`)
  - [sso-cleanup.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/oidc/queue/sso-cleanup.worker.ts#L1-L32) (in full: BullMQ worker, Redis `SET NX` lock pattern, release script)
  - [sso-session.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/oidc/queue/sso-session.service.ts) (lines 1-20: batch constants; lines 265-284: `cleanupSessions` 1,000-row batch loop)
  - [sso-session.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/queues/sso-session.queue.ts#L1-L92) (in full: repeatable job bootstrap, schedule `30 3 * * *`, fixed `jobId`)
  - [activity-log.processor.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/queues/activity-log.processor.ts#L1-L67) (in full: activity log wipe schedule `0 3 1 1,7 *`)
  - [token.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/oidc/token/token.service.ts#L155-L175) (lines 155-175: `createSessionOfLiveFamily` querying `expires_at > new Date()`)
  - [sso.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/application/me/sso/sso.service.ts#L70-L90) (lines 70-90: querying `expires_at > new Date()`)
  - [queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/config/queue.ts#L1-L36) (in full: `QUEUES`, `bullConnection`)
  - [worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/worker.ts#L1-L126) (in full: worker registry and bootstrap patterns)
  - [queue.arch.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/arch/queue.arch.test.ts#L1-L76) (in full: archunit rules Q1-Q4)

Limitations:
- Review conducted strictly via file-view tools without shell command execution, as per tool instructions.
- Runtime database execution, live BullMQ scheduling, and actual test suite runs were not executed directly; all checks were performed via static source, schema, date arithmetic, and architectural verification.
```

## Dispositions

- F1 (low): accepted. `rules.md:85` (A02) owns the cross-feature import rule; `rules.md:91` (A08) covers only `src/lib/`. Fixed in `README.md` SOP decisions and `flow.md` Jobs. A low finding starts no round (`review-loop.md` step 6); the PLAN review reads the module docs at the plan commit.

Candidate lessons: none (a citation typo, no incident).
