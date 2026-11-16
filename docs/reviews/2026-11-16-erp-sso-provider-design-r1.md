# DESIGN review r1 — erp-sso-provider

- Reviewed commit: 57bb9ef1466eea7c2fd15eabef0ba92e9e8af70e
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`
- Reviewer probe: Codex 0.169.0 read-only probe passed 2026-11-16 (write and `git log --output` refused, no file left)
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] The design has four open issues in session termination and OIDC protocol behavior. The authorization code flow and login `next` handling otherwise specify exact callback matching and a same-origin relative redirect.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/sso/flow.md:66
  evidence: The flow enqueues session termination for logout, refresh reuse, and suspend. But `user.service.ts` also revokes all refresh tokens on role change and password reset (`apps/api/src/modules/application/user/user.service.ts:206,232,252`). BR13 covers refresh-family revocation (`docs/modules/sso/README.md:178`), yet these callers have no SSO termination trigger.
  fix: Add role-change and password-reset revocation to the session termination triggers, or narrow BR13 and document the accepted session behavior.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/sso/data.md:85
  evidence: `SsoSession` rows cascade on account hard delete, while session ending and logout delivery run asynchronously after suspension (`docs/modules/sso/flow.md:66-72`). If an admin hard-deletes a suspended account before the end-session job reads its rows, the cascade removes the records needed to deliver logout.
  fix: Preserve logout delivery state across account deletion, or prevent hard delete until session termination is durably recorded and queued.
- id: F3
  severity: medium
  rule: -
  path: docs/modules/sso/flow.md:27
  evidence: The token flow runs Redis `GETDEL` before verifying the client secret (`flow.md:27-28`). AC12 says a wrong secret must leave the code unused (`docs/modules/sso/README.md:203`). A failed client-auth attempt can therefore consume a valid code and deny its legitimate exchange.
  fix: Authenticate the client before consuming the code; then atomically consume it and validate its client, redirect URI, and PKCE binding.
- id: F4
  severity: medium
  rule: -
  path: docs/modules/sso/api.md:26
  evidence: Discovery lists `backchannel_logout_supported` but omits `backchannel_logout_session_supported`. The design puts `sid` in ID and logout tokens (`api.md:55,62`); the OIDC specification defaults the omitted metadata field to `false` ([Back-Channel Logout 1.0 §2.1](https://openid.net/specs/openid-connect-backchannel-1_0.html)). A relying party may not expect session-specific logout.
  fix: Advertise `backchannel_logout_session_supported: true` and state that the discovery document includes it.

Coverage: Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; all five SSO module docs; ADR 0006 and both index rows; the listed auth, RBAC, integration, user, queue, environment, schema, login, and sidebar sources; backend/frontend rule catalogs and auth/security-review checklists; UI design rules; integration API decisions D1–D14; and the official RFC 9700, OIDC Core, and Back-Channel Logout specifications. Checked protocol bindings, permission handling, redirect safety, failure behavior, document consistency, codebase findings, acceptance-criteria coverage, and SOP decisions.

Limitations: Did not run tests, gates, or browser checks, as requested. Review is limited to the specified commit and available source files.

## Dispositions

- F1: accepted. `user.service.ts:206,232,252` call `revokeAllTokens` on role change, suspend, and password reset. BR13, AC17c, and flow.md now end every SSO session of the account on each refresh revocation by account.
- F2: accepted. `SsoSession` keeps `subject` (account id) without a FK; an account hard delete no longer removes rows whose logout is pending (data.md).
- F3: accepted. The token step authenticates the client before `GETDEL`; a wrong secret leaves the code in Redis (flow.md, AC12).
- F4: accepted. Discovery advertises `backchannel_logout_session_supported: true` (api.md).

## Candidate lessons

- A design that hooks into token revocation must list every revocation call site from the code, not from the auth module only (F1).
- A single-use secret must not be consumed before the caller is authenticated (F3).
