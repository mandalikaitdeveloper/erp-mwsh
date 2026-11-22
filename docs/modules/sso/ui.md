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
  detail -->|"Upload katalog"| uploadDialog{{"Upload katalog izin dialog"}}
  uploadDialog -->|"Terapkan"| detail
  detail -->|"Unduh katalog"| file[/"<code>-katalog-izin.json"/]
```

Change 2026-11-20 (`feature/sso-multi-app`): the "Upload katalog" and "Unduh katalog" actions,
the generated access key in the Atur SSO dialog, and one Hak Akses group per SSO app (BR22–BR29).

Entry points: ERP user → DRP or the sidebar group "Aplikasi"; integration admin →
`/integration-client/$code`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/me/sso/authorize` (`app/(application)/me/sso/authorize.tsx`) | Finish a satellite login: issue a code and go back to the app, or show why not | any active session (self-service) | none | implemented |
| Sidebar group "Aplikasi" (app shell) | Open a satellite app the user may use | any active session; items filtered by BR6, BR7 | open app | implemented |
| `/integration-client/$code` (existing) | Client detail; new section "SSO" | `system:integration:read` | Atur SSO, Buat secret, Cabut secret (`system:integration:manage`) | implemented |
| `/integration-client/$code` → section "SSO", part "Katalog izin aplikasi" | See the app permission catalog; upload a manifest file; download the stored catalog | `system:integration:read` | Upload katalog (`system:integration:manage`); Unduh katalog (`system:integration:read`) | implemented |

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
| SSO summary | `sso_enabled`, `sso_access_permission` (generated, read-only since 2026-11-20), `sso_redirect_uris`, `sso_backchannel_logout_uri`, `sso_launch_url` | load → `GET /api/app/integration-clients/:code` | `system:integration:read` | AC9b |
| Atur SSO | – | → Atur SSO dialog | `system:integration:manage` | AC9b |
| Secret table row | `prefix`, `label`, `created_at`, `last_used_at`, `revoked_at` | load → `GET /api/app/integration-clients/:code` | `system:integration:read` | AC12 |
| + Buat secret | – | → Buat secret SSO dialog; disabled at 2 active secrets | `system:integration:manage` | AC12 |
| Cabut (row menu) | – | confirm "Cabut secret {prefix}?" → `POST /api/app/integration-clients/:code/sso/secrets/:prefix/revoke` | `system:integration:manage` | AC12 |

### Atur SSO dialog

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form | `sso_enabled`, `sso_redirect_uris` (1–5 HTTPS URLs), `sso_backchannel_logout_uri`, `sso_launch_url` | Simpan → `PUT /api/app/integration-clients/:code/sso` | `system:integration:manage` | AC9b, AC37 |
| Access key (read-only text, change 2026-11-20) | `sso_access_permission` when set; before the first save with SSO on: the text "Dibuat otomatis: sso:{code}:access" | – | `system:integration:read` | AC9b |
| Reserved code note (QA Q2, 2026-11-21) | when the client has no key and its code is reserved (BR23): the text "Kode client {code} dipakai modul ERP. Buat client dengan kode lain untuk SSO." instead of "Dibuat otomatis …" | – | `system:integration:read` | AC37 |
| Code refused (field error on `sso_enabled`) | message "Kode client {code} dipakai modul ERP. Buat client dengan kode lain untuk SSO." | – | – | AC37 |

Change 2026-11-20: the access key select is removed. The server sets the key (BR6).

### Client detail — part "Katalog izin aplikasi" (change 2026-11-20)

Floorplan: a sub-section of the existing "SSO" section of the object page, after the secret
table. It shows only when the client has an access key. The table holds the stored catalog
(at most 200 active keys plus retired keys; one request, no paging, like the secret table).

```wireframe
Section: SSO | Atur SSO
...
Katalog izin aplikasi | Unduh katalog | Upload katalog @primary
"12 aktif · 2 tidak dipakai lagi · diperbarui 20 Nov 2026 10.15" @muted
Katalog table @table
Key | Deskripsi | Grup | Level | Butuh | Status
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Summary line | count of active keys, count of retired keys, `catalog_updated_at` | load → `GET /api/app/integration-clients/:code/sso/catalog` | `system:integration:read` | AC38 |
| Catalog table row | `key`, `description`, `group`, `level`, `depends_on`, status (active, or "Tidak dipakai lagi" from `retired_at`) | load → same | `system:integration:read` | AC38, AC43, AC44 |
| Unduh katalog | – | builds the manifest file from the active rows of the loaded catalog (no new endpoint); file name `<code>-katalog-izin.json` | `system:integration:read` | AC38 |
| Upload katalog | – | → Upload katalog izin dialog | `system:integration:manage` | AC38–AC42, AC47 |
| Empty state | "Belum ada katalog izin. Upload file katalog dari aplikasi ini, atau biarkan kosong bila aplikasi mengatur izinnya sendiri." | Upload katalog | `system:integration:manage` | AC46 |

### Upload katalog izin dialog (change 2026-11-20)

Floorplan: dialog with two steps (D1). Step 1 picks one `.json` file. The browser reads the
file and sends its JSON content; ERP stores no file. Step 2 shows the preview from the server.
"Terapkan" is the one primary action.

```wireframe
Upload katalog izin — {client name} @primary
Step 1: Pilih file (.json) | Pratinjau @primary
Step 2: "4 baru · 1 tidak dipakai lagi · 1 dihapus · 0 aktif kembali · 2 berubah" @muted
Baru @table
Tidak dipakai lagi @table
Dihapus @table
Aktif kembali @table
Berubah @table
Batal | Terapkan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| File picker | file name, size | Pratinjau → `POST /api/app/integration-clients/:code/sso/catalog/preview` with the file content | `system:integration:manage` | AC38 |
| Not JSON (client check) | message "File bukan JSON yang valid." | – | – | AC40 |
| Refused file (422) | Alert with one line per reason from the error `details` (key and reason) | back to step 1 | `system:integration:manage` | AC39, AC40, AC42 |
| Preview counts | `added`, `retired`, `removed`, `revived`, `changed` counts | – | `system:integration:manage` | AC43, AC44, AC55 |
| Preview lists | per list: `key`, `description`; "Berubah" also shows the old and new `level` and `depends_on` | – | `system:integration:manage` | AC43, AC44 |
| Removed list | keys that leave the catalog because no Jabatan holds them: `key`, `description` | – | `system:integration:manage` | AC55 |
| Retire warning | Alert when `retired` > 0: "{n} izin tidak dipakai lagi. Jabatan tetap menyimpannya, tapi izin itu tidak dikirim ke aplikasi sampai aktif kembali." | – | – | AC43 |
| No change | text "Katalog sama dengan yang tersimpan. Tidak ada yang perlu diterapkan."; Terapkan disabled | – | – | AC47 |
| Terapkan | – | `PUT /api/app/integration-clients/:code/sso/catalog` with the same content and `catalog_version` of the preview; success toast "Katalog izin {client name} diperbarui." | `system:integration:manage` | AC38, AC47 |
| Catalog changed meanwhile (409) | Alert "Katalog berubah sejak pratinjau. Pratinjau ulang sebelum menerapkan." with "Pratinjau ulang" | `POST .../catalog/preview` again | `system:integration:manage` | AC48 |

### Buat secret SSO dialog

Same pattern as the existing API key create dialog: label input, then the secret shown once
with a copy button (DS-M: a dialog may show a value the user must copy once).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form | `label` | Buat → `POST /api/app/integration-clients/:code/sso/secrets` | `system:integration:manage` | AC12 |
| Result | `client_id` (client `code`), `client_secret` (once) | Tutup | `system:integration:manage` | AC12 |

### Hak Akses editor — one group per SSO app (rbac, change 2026-11-20)

Owned by `docs/modules/rbac/ui.md`. Replaces the static scopes "SSO — Aplikasi" and "DRP". Each
integration client with an access key shows as one scope, breadcrumb "Aplikasi satelit" → client
name. The scope lists the access key first ("Masuk ke {client name}"), then the catalog keys by
their manifest `group`. The level control, the auto-added dependencies, and the blocked state
(delegation) use `level`, `depends_on`, and the key list of the API response, for static and
catalog keys alike (BR29, AC52). A retired key shows with the badge "Tidak dipakai lagi": an admin can
untick it but cannot tick it (BR29). Scope description: "Izin masuk dan hak akses di dalam
{client name}. ERP mengirim izin ini ke aplikasi saat login." Data: `GET /api/app/rbac/permissions`
(extended, additive). Save: the existing role update (`system:role:manage`). AC25, AC45, AC49, AC52.

## Permission matrix

| Action (permission) | ERP user | Integration admin |
|---|---|---|
| finish a satellite login for an app whose access key the user holds (self-service + BR6) | allow | allow |
| see own app list (self-service) | allow | allow |
| read client SSO settings and secrets (`system:integration:read`) | deny | allow |
| change SSO settings, create or revoke a secret (`system:integration:manage`) | deny | allow |
| read the app permission catalog, download it (`system:integration:read`) | deny | allow |
| preview and apply a catalog upload (`system:integration:manage`) | deny | allow |

## List loading mode

No new list screen. The catalog table (change 2026-11-20) loads in one request: at most 200
active keys (BR25) plus the retired keys of one client. The secret table holds at most 2 active rows plus revoked rows of one
client, like the API key table. The sidebar group is a short menu. N/A (FD04).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Atur SSO | `sso_enabled`, `sso_redirect_uris`, `sso_backchannel_logout_uri`, `sso_launch_url` (`sso_access_permission` leaves the form, 2026-11-20) | 422 → fields | implemented |
| Upload katalog izin | the file content (manifest) and `catalog_version` | 422 → Alert list from `details`; 409 → Alert with "Pratinjau ulang" | implemented |
| Buat secret SSO | `label` | 409 (2 active secrets) → root message, 422 → field | implemented |

## States

- Authorize: loading = full-page busy state; every refusal = message state with one primary
  action "Kembali ke ERP"; no toast (the page has no other content).
- Sidebar group: hidden while loading, on error, and when empty (navigation must not show an
  error block).
- Client detail SSO section, when SSO is off: "SSO belum aktif untuk client ini." with "Atur SSO".
- Catalog part: loading = table skeleton; error = inline Alert in the part with "Coba lagi";
  empty = the empty state above.
- Upload dialog: "Pratinjau" and "Terapkan" show a busy state and block a second click.
