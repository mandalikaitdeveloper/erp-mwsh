# SSO — Flows

## Login to a satellite app

```mermaid
sequenceDiagram
    actor U as User (browser)
    participant D as DRP server
    participant W as ERP web /me/sso/authorize
    participant A as ERP API
    participant R as Redis
    U->>D: open DRP
    D-->>U: 302 to ERP /me/sso/authorize (client_id, redirect_uri, state, nonce, S256 challenge)
    U->>W: GET /me/sso/authorize?...
    W->>A: POST /api/auth/refresh (same-site; existing bootstrap)
    alt no ERP session
        W-->>U: /login?next=/me/sso/authorize?... (shell guard)
    end
    W->>A: POST /api/app/me/sso/authorize (Bearer)
    A->>A: client SSO on and ACTIVE; redirect_uri exact match; S256; account ACTIVE; access key or is_system
    A->>R: SET oidc:code:<sha256> (60 s)
    A->>A: activity log (BR8)
    A-->>W: redirect_to = redirect_uri?code&state
    W-->>U: navigate to DRP callback
    U->>D: GET /callback?code&state
    D->>A: POST /api/oidc/token (Basic client_id:secret, code, code_verifier, redirect_uri)
    A->>A: authenticate the client (SSO on, ACTIVE, secret hash) — before the code is touched
    A->>R: GETDEL oidc:code:<sha256>
    A->>A: code client = authenticated client; redirect_uri; PKCE; insert SsoSession
    A-->>D: id_token (ES256)
    D->>D: verify with JWKS; start the DRP session; DRP RBAC
```

| Step | Guard | Side effects | Status |
|---|---|---|---|
| authorize | BR1, BR2, BR3, BR6, BR7, BR16; per-account rate limit | code in Redis (`sid`, `nonce`, challenge, `redirect_uri`, account, client, `fid`); activity log row for an issued code and for a refusal (BR8) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| token | BR9, BR16 first (client authentication; a failure leaves the code in Redis, AC12); then BR4 (`GETDEL`, then the code's client, `redirect_uri`, and PKCE must match; a mismatch after `GETDEL` leaves the code consumed); per-client rate limit; global IP limiter for failed client auth | `SsoSession` insert with `sid` and `erp_family_id`; `last_used_at` on the secret | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

The code payload stores the account's ERP session family (`fid` claim of the access token).
The ID token carries `sid` of the new `SsoSession`.

## SSO session lifecycle

```mermaid
stateDiagram-v2
    [*] --> live: ID token issued (token endpoint)
    live --> ending: ERP session ends (logout, family revoked) or account suspended
    ending --> sent: satellite answers 200
    ending --> failed: retries exhausted
    sent --> [*]: deleted 30 days after ended_at
    failed --> [*]: deleted 30 days after ended_at
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| live → ending | every call site that revokes refresh tokens: `auth` logout and refresh reuse detection (by family); `user` suspend, role change, and password reset (`revokeAllTokens`, by account) | `ended_at` is null | `ended_at` set, `logout_status = PENDING`, one job per session | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| ending → sent | worker | satellite returns 200 | `logout_status = SENT` | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| ending → failed | worker | last attempt failed | `logout_status = FAILED`; error log with the client and the `sid` (BR14) | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

ERP logout ends only the sessions with the same `erp_family_id` (D3). A revocation of every
refresh family of the account (suspend, role change, password reset) ends every live session of
the account (BR13). The rule follows the refresh revocation, so a new revocation call site must
enqueue the same job (the plan adds a test that lists the call sites).

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| End SSO sessions | `SSO_SESSION_END` (new) | `auth` logout and refresh reuse detection (by `fid`); `user` suspend, role change, password reset (by account) — enqueued after the DB commit | `jobId` = `fid:<family>` or `account:<id>:<revoke time>`; the end update is a no-op for ended rows; rows are found by `subject`, which survives an account hard delete | 3 attempts, exponential | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| Back-channel logout delivery | `SSO_BACKCHANNEL_LOGOUT` (new) | one job per session from the job above | `jobId` = `sid` | 5 attempts, exponential backoff from 10 s; HTTP timeout 5 s | planned (docs/plans/2026-11-16-erp-sso-provider.md) |
| SSO session cleanup | `SSO_SESSION_CLEANUP` (new, repeatable daily, `tz: Asia/Jakarta`) | cron | single repeatable job | default | planned (docs/plans/2026-11-16-erp-sso-provider.md) |

Cross-module rule (A08): `auth` and `user` do not import an `sso` service. They enqueue the
"End SSO sessions" job through a producer in the shared queue location (ADR 0003). A logout or a
suspend never waits for a satellite and never fails because of one (BR14). When the enqueue
fails, the request still succeeds and the error is logged; the satellite session then ends at
its own expiry. The plan names the exact files.
