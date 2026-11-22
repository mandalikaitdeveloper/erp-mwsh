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
    A->>R: consume script: GET code, SET used marker, DEL code
    A->>A: code client = authenticated client; redirect_uri; PKCE; insert SsoSession
    A-->>D: id_token (ES256)
    D->>D: verify with JWKS; start the DRP session; DRP RBAC
```

| Step | Guard | Side effects | Status |
|---|---|---|---|
| authorize | BR1, BR2, BR3, BR6, BR7, BR16; per-account rate limit | code in Redis (`sid`, `nonce`, challenge, `redirect_uri`, account, client, `fid`); activity log row for an issued code and for a refusal (BR8) | implemented |
| token | BR9, BR16 first (client authentication; a failure leaves the code in Redis, AC12); then BR4 (one Lua script (`GET` the code, `SET` a used-code marker with the account and `sid`, then `DEL` the code); a replay takes the account lock and ends the session of the first use; then the code's client, `redirect_uri`, and PKCE must match; a mismatch after the consume script leaves the code consumed); per-client rate limit; global IP limiter for failed client auth | `SsoSession` insert with `sid` and `erp_family_id`; `last_used_at` on the secret | implemented |

The code payload stores the account's ERP session family (`fid` claim of the access token).
The ID token carries `sid` of the new `SsoSession`.

## Logout started by a satellite (RP-Initiated Logout, BR20, implemented)

```mermaid
sequenceDiagram
    actor U as User browser
    participant D as DRP API
    participant A as ERP API
    participant Q as ERP worker
    U->>D: POST /api/auth/logout (DRP ends its own session)
    D-->>U: end_session_url
    U->>A: GET /api/oidc/logout?id_token_hint&post_logout_redirect_uri&state
    A->>A: check id_token_hint (ES256 + kid, iss, aud = known client, iat ≤ 24 h; exp may be past)
    A->>A: SsoSession by sid, same client and sub → revoke refresh family erp_family_id; activity log
    A->>Q: BR13 logout tokens for every live session of that family
    A-->>U: 302 post_logout_redirect_uri?state (origin = sso_launch_url origin) or ERP /login
    Q-)D: POST back-channel logout (DRP answers 200; its session already ended)
```

A token for a `sid` that already ended still redirects to the DRP URL and changes nothing; the
endpoint is idempotent. An invalid hint ends nothing and redirects to the ERP web `/login`. A
`post_logout_redirect_uri` without the client's origin never redirects outside ERP (open redirect).

## SSO session lifecycle

```mermaid
stateDiagram-v2
    [*] --> live: ID token issued (token endpoint)
    live --> ending: ERP session ends (logout, family revoked) or account suspended
    ending --> sent: satellite answers 200 or 204
    ending --> failed: retries exhausted
    sent --> [*]: deleted 30 days after ended_at
    failed --> [*]: deleted 30 days after ended_at
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| live → ending | every call site that revokes refresh tokens: `auth` logout and refresh reuse detection (by family); `user` suspend, role change, and password reset (`revokeAllTokens`, by account) | `ended_at` is null | `ended_at` set, `logout_status = PENDING`, one job per session | implemented |
| ending → sent | worker | satellite returns 200 or 204 (OIDC Back-Channel Logout §2.8 allows 204) | `logout_status = SENT` | implemented |
| ending → failed | worker | last attempt failed | `logout_status = FAILED`; error log with the client and the `sid` (BR14) | implemented |

ERP logout ends only the sessions with the same `erp_family_id` (D3). A revocation of every
refresh family of the account (suspend, role change, password reset) ends every live session of
the account (BR13). The rule follows the refresh revocation, so a new revocation call site must
enqueue the same job (the plan adds a test that lists the call sites).

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| End SSO sessions | `SSO_SESSION_END` (new) | `auth` logout and refresh reuse detection (by `fid`); `user` suspend, role change, password reset (by account); `rbac/role` edit of a Jabatan's key list that adds or removes a satellite key or an `sso:*:access` key (by each account of the Jabatan, BR21; the ERP sessions stay) — enqueued after the DB commit | `jobId` = `fid:<family>` or `account:<id>:<revoke time>`; the end update is a no-op for ended rows; rows are found by `subject`, which survives an account hard delete | 3 attempts, exponential | implemented |
| Back-channel logout delivery | `SSO_BACKCHANNEL_LOGOUT` (new) | one job per session from the job above | `jobId` = `sid` | 5 attempts, exponential backoff from 10 s; HTTP timeout 5 s | implemented |
| SSO session cleanup | `SSO_SESSION_CLEANUP` (new, repeatable daily, `tz: Asia/Jakarta`) | cron | single repeatable job | default | implemented |

Cross-module rule (A08): `auth` and `user` do not import an `sso` service. They enqueue the
"End SSO sessions" job through a producer in the shared queue location (ADR 0003). A logout or a
suspend never waits for a satellite and never fails because of one (BR14). When the enqueue
fails, the request still succeeds and the error is logged; the satellite session then ends at
its own expiry. The plan names the exact files.

## Catalog upload (change 2026-11-20, BR22–BR28)

```mermaid
sequenceDiagram
    actor A as Integration admin
    participant W as ERP web (Upload dialog)
    participant P as ERP API
    participant DB as Postgres
    A->>W: pick <code>-katalog-izin.json
    W->>W: read file, parse JSON (refuse non-JSON)
    W->>P: POST /:code/sso/catalog/preview (manifest)
    P->>P: BR24, BR25 checks (prefix, access key, duplicates, depends_on, cycle, limits)
    P->>DB: read catalog + sso_catalog_version
    P-->>W: diff lists, unchanged flag, catalog_version
    A->>W: Terapkan
    W->>P: PUT /:code/sso/catalog (manifest, catalog_version)
    P->>DB: tx: RBAC_GRANT; lock client row; version check (409); held? (roles.permissions); insert added, retire held, delete unheld, clear retired_at, update changed; version + 1
    P->>DB: activity log row with the counts (only when changed)
    P-->>W: counts, new catalog_version
```

| Step | Guard | Side effects | Status |
|---|---|---|---|
| preview | `system:integration:manage`; body limit 512 KiB; client has an access key (A-1); BR24, BR25 | none | implemented |
| apply | the same checks again; `RBAC_GRANT`, then the client row lock and the version check (BR28) | catalog rows (retire held, delete unheld: BR26); `sso_catalog_version`, `sso_catalog_updated_at`; activity log (BR28). No Jabatan change (BR27), no session end (BR26) | implemented |

## Effect of the catalog on login and on the Hak Akses editor (change 2026-11-20)

| Point | Before | After | Rule |
|---|---|---|---|
| ID token `app_permissions` | Jabatan keys ∩ static registry keys with the audience prefix | Jabatan keys ∩ active catalog keys of the audience client (one indexed read per token) | BR18 |
| Role save validation | static registry only | static keys, client access keys, active catalog keys, retired keys the Jabatan already holds; read after `RBAC_GRANT`, so it never races a catalog apply | BR28, BR29 |
| Hak Akses editor metadata | static `permission-levels.ts`, `permission-dependencies.ts`, `isValidPermissionKey` | `level`, `depends_on`, and the key list from `GET /rbac/permissions` | BR29 |
| Role save session end | keys with a prefix of a static `sso:<app>:access` key | keys with the prefix of any client access key, and every access key | BR21 |
| Turn SSO on | admin picks a static access key | server sets `sso:<code>:access` once; code must not be an ERP key prefix | BR6, BR23 |
| Release | – | migration moves the DRP keys into data with the same strings; DRP needs no change | BR30 |

