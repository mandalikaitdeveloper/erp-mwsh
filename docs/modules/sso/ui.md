# SSO — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/me/sso/` (new) and
`apps/web/src/features/integration-client/` (extended). Routes:
`apps/web/src/app/(application)/me/sso/` (new) and `apps/web/src/app/(application)/integration-client/`
(extended). QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-erp-sso-provider.md`.

## Screen flow

Two roles. An ERP user reaches DRP through the authorize screen. An integration admin turns on
SSO for a client on the existing client detail page.

```mermaid
flowchart LR
  drp(["DRP (satellite app)"]) -->|"redirect: authorize request"| authz["/me/sso/authorize"]
  sidebar["Sidebar: Aplikasi"] -->|"DRP"| drp
  authz -->|"no ERP session"| login["/login?next=/me/sso/authorize..."]
  login -->|"Masuk"| authz
  authz -->|"code issued"| drp
  authz -->|"refused"| refused["/me/sso/authorize: message state"]
  refused -->|"Kembali ke ERP"| home["/"]

  detail["/integration-client/$code"] -->|"Atur SSO"| ssoDialog{{"Atur SSO dialog"}}
  ssoDialog -->|"Simpan"| detail
  detail -->|"+ Buat secret"| secretDialog{{"Buat secret SSO dialog"}}
  secretDialog -->|"Tutup (secret shown once)"| detail
```

Entry points: ERP user → DRP or the sidebar group "Aplikasi"; integration admin →
`/integration-client/$code`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/me/sso/authorize` (`app/(application)/me/sso/authorize.tsx`) | Finish a satellite login: issue a code and go back to the app, or show why not | any active session (self-service) | none | implemented |
| Sidebar group "Aplikasi" (app shell) | Open a satellite app the user may use | any active session; items filtered by BR6, BR7 | open app | implemented |
| `/integration-client/$code` (existing) | Client detail; new section "SSO" | `system:integration:read` | Atur SSO, Buat secret, Cabut secret (`system:integration:manage`) | implemented |

## Elements

### Authorize `/me/sso/authorize`

Floorplan: initial page with one message region (no table, no form). The page is a busy state
in the normal case and redirects without a click. It is inside the `(application)` shell, so the
shell guard sends a user without a session to `/login?next=...` (existing open-redirect guard).

```wireframe
Sidebar @sidebar | Masuk ke aplikasi @primary
Spinner "Mengarahkan ke aplikasi…" @muted
Alert: message state (only when refused) @warning
Kembali ke ERP @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Busy state | none (generic text; the query is not trusted before the server answers) | on load → `POST /api/app/me/sso/authorize` with the query parameters | self-service | AC1, AC14, AC21 |
| Redirect | `redirect_to` | navigate to the satellite callback | self-service | AC1, AC8, AC10 |
| Message state: invalid request | error code (no client data when the client is unknown) | "Kembali ke ERP" → `/` | self-service | AC2, AC3 |
| Message state: no access | client `code` (server-confirmed) | "Kembali ke ERP" → `/` | self-service | AC9 |
| Message state: app not active | client `code` (server-confirmed) | "Kembali ke ERP" → `/` | self-service | AC20 |
| Login redirect | – | shell guard → `/login?next=/me/sso/authorize?...` | – | AC15, AC22 |

Message texts (DS-W04, what happened and what to do):
- invalid request: "Permintaan login dari aplikasi tidak valid. Hubungi admin aplikasi tersebut."
- busy: "Mengarahkan ke aplikasi…"
- no access: "Anda tidak punya akses ke {code}. Minta admin ERP menambahkan akses ke Jabatan Anda."
- not active: "{code} sedang tidak aktif di ERP. Hubungi admin ERP."

The authorize response carries no client name (api.md); the two refusal states name the app by its client `code`, which the server returns only for an existing client (fe security review 2026-11-16, finding 1).

### Sidebar group "Aplikasi"

Floorplan: navigation group in the existing app shell. The group is hidden when the list is
empty. Each item opens the app's launch URL in a new tab.

```wireframe
Sidebar @sidebar
Dashboard
...
— Aplikasi @muted
↗ DRP
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Group items | client `name`, `sso_launch_url` | load → `GET /api/app/me/sso/apps`; click → open `sso_launch_url` in a new tab | self-service (BR6, BR7 at the server) | AC16 |

### Client detail `/integration-client/$code` — section "SSO"

Floorplan: object page (existing); a new section after "API Key". Create and edit of the SSO
settings use a dialog (5 fields, one group, no line items: DS-F04 dialog test).

```wireframe
Client name @primary | Ubah | Tangguhkan
Section: Detail
Section: API Key @table
Section: SSO | Atur SSO
Status | Kunci akses | Redirect URI | Logout URI | URL aplikasi
Secret SSO table @table | + Buat secret
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| SSO summary | `sso_enabled`, `sso_access_permission`, `sso_redirect_uris`, `sso_backchannel_logout_uri`, `sso_launch_url` | load → `GET /api/app/integration-clients/:code` | `system:integration:read` | AC9b |
| Atur SSO | – | → Atur SSO dialog | `system:integration:manage` | AC9b |
| Secret table row | `prefix`, `label`, `created_at`, `last_used_at`, `revoked_at` | load → `GET /api/app/integration-clients/:code` | `system:integration:read` | AC12 |
| + Buat secret | – | → Buat secret SSO dialog; disabled at 2 active secrets | `system:integration:manage` | AC12 |
| Cabut (row menu) | – | confirm "Cabut secret {prefix}?" → `POST /api/app/integration-clients/:code/sso/secrets/:prefix/revoke` | `system:integration:manage` | AC12 |

### Atur SSO dialog

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form | `sso_enabled`, `sso_access_permission` (select from registry keys of module `sso`), `sso_redirect_uris` (1–5 HTTPS URLs), `sso_backchannel_logout_uri`, `sso_launch_url` | Simpan → `PUT /api/app/integration-clients/:code/sso` | `system:integration:manage` | AC9b |

### Buat secret SSO dialog

Same pattern as the existing API key create dialog: label input, then the secret shown once
with a copy button (DS-M: a dialog may show a value the user must copy once).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form | `label` | Buat → `POST /api/app/integration-clients/:code/sso/secrets` | `system:integration:manage` | AC12 |
| Result | `client_id` (client `code`), `client_secret` (once) | Tutup | `system:integration:manage` | AC12 |

### Hak Akses editor — scope "DRP" (rbac, implemented)

Owned by `docs/modules/rbac/ui.md` (row "scope DRP"). The four `drp:` keys show in their own
scope, not in "Lainnya". Data: `GET /api/app/rbac/permissions` (existing). Save: the existing role
update (`system:role:manage`). AC25.

## Permission matrix

| Action (permission) | ERP user | Integration admin |
|---|---|---|
| finish a satellite login for an app whose access key the user holds (self-service + BR6) | allow | allow |
| see own app list (self-service) | allow | allow |
| read client SSO settings and secrets (`system:integration:read`) | deny | allow |
| change SSO settings, create or revoke a secret (`system:integration:manage`) | deny | allow |

## List loading mode

No new list screen. The secret table holds at most 2 active rows plus revoked rows of one
client, like the API key table. The sidebar group is a short menu. N/A (FD04).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Atur SSO | `sso_enabled`, `sso_access_permission`, `sso_redirect_uris`, `sso_backchannel_logout_uri`, `sso_launch_url` | 422 → fields | implemented |
| Buat secret SSO | `label` | 409 (2 active secrets) → root message, 422 → field | implemented |

## States

- Authorize: loading = full-page busy state; every refusal = message state with one primary
  action "Kembali ke ERP"; no toast (the page has no other content).
- Sidebar group: hidden while loading, on error, and when empty (navigation must not show an
  error block).
- Client detail SSO section, when SSO is off: "SSO belum aktif untuk client ini." with "Atur SSO".
