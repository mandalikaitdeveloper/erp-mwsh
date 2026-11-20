# Frontend security evidence — sso-multi-app (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/integration-client (T12, T13), apps/web/src/features/rbac (T14); commits 6973e4d5a, d1b9add61, 727952846
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 0a028dbbd --head HEAD` at 026eb1cf5 → `security-quality: PASS (27 changed files, 1 security scope(s))`, exit 0. With `--base` = merge-base of `origin/main` the scan fails with `Evidence is missing backend-security-review`: the range holds the T1 contract commit (apps/api, packages/), whose backend evidence belongs to ARC and BE, not to this track.
Status: PASS

## Frontend Security Review — sso-multi-app, fe track

Self-review of the FE position (flow §5). The `be` routes of the catalog do not exist in this worktree. Every route-side item is marked "verify after merge" for the whole-branch CODE review.

Entry points reviewed: 5
- Catalog read: `SsoCatalogSection` → `useIntegrationSsoCatalog` → `service.ssoCatalog` → `GET /api/app/integration-clients/:code/sso/catalog` (`system:integration:read`, verify after merge).
- Preview: `SsoCatalogUploadDialog` → `useFormIntegrationSsoCatalog().preview` → `service.previewSsoCatalog` → `POST .../sso/catalog/preview` (`system:integration:manage`, verify after merge).
- Apply: same dialog → `.apply` → `service.applySsoCatalog` → `PUT .../sso/catalog` (`system:integration:manage`, verify after merge).
- Download: `SsoCatalogSection` → `downloadSsoCatalogFile` (no request; builds a file from the loaded catalog).
- Hak Akses editor: `PermissionsDialog` → `usePermissionEditor` → `GET /api/app/rbac/permissions`, `PUT /api/app/rbac/roles/:id/permissions` (existing keys, BR29 checks on the server).

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency and race conditions: not found. Apply carries the `catalog_version` of its preview (BR28), so a double click or a parallel upload gets a 409 from the server. The dialog blocks a second click while a request runs (`busy`). A 409 disables "Terapkan" until "Pratinjau ulang" returns a new version. Neither mutation has an `idempotency_key` field in the shared schema.
- N+1: not found. One read, one preview, one apply per action; no request per row or in a loop (FD06).
- A01 Access control / API1 / API5 / API7: UI layers only. "Upload katalog" sits in `<Can perm={PERMISSIONS.system.integrationManage}>`; "Unduh katalog" needs only the read the page already needs. The editor's `delegable` and the retired-key lock are UX; the server rules of BR29 and #111 BR5 decide on save (verify after merge: `requirePerm` on the three catalog routes).
- A02 Misconfiguration / API8: n/a: no config, env, or `VITE_*` change.
- A03 Supply chain: n/a: no dependency change, so no `bun audit`.
- A04 Cryptography / A07 Authentication / API2: n/a: no token or session code touched.
- A05 Injection: not found. The file is read with `file.text()` and `JSON.parse`, then checked by the shared Zod schema; the code uses no `innerHTML` or `dangerouslySetInnerHTML`. Server messages, keys, and file values render as React text only.
- A06 Insecure design / API6, A08 Data integrity: not found. The request holds the parsed manifest and `catalog_version`; the client sends no owner, status, or total. The 512 KiB check is UX; the server answers 413 (AB16).
- A09 Logging and alerting: n/a: no `console.*` added.
- A10 Exceptional conditions: not found. A non-JSON file, an oversize file, a 422, a 409, and any other error each show a fixed or server text in the dialog. No stack is rendered.
- API3, API4, API9, API10: n/a: no DTO, query, or third-party call change; the shared DTOs are imported, not copied (FT02).

### ✅ Checked, no issue
- Tokens: no Web Storage, no store writes added. The catalog code appears only as a path segment and a query key; no token and no personal data in a URL (FS11).
- File read: no `innerHTML`; the parsed manifest lives in dialog state and is cleared on close. The file name shown is the picked name as text and never used as a path or key (upload section 9).
- Download: `downloadBlob` builds an object URL, clicks a temporary anchor, and revokes the URL. The download name is `<code>-katalog-izin.json` from the client code (`[a-z0-9_]+`), never the uploaded file name.
- Native controls: the file input is hidden and triggered by a `Button` (DS-N03).
- Canonical greps 6a-6i: no hit (1330 added lines).
- Web gate, `test:ui` for `integration-client` and `rbac`, and `check:parity` green at 727952846.
