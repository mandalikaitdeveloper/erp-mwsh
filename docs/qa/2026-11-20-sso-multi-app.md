# QA: SSO per-app permission catalog

Date: 2026-11-21 · Branch: `feature/sso-multi-app` · Plan: [2026-11-20-sso-multi-app](../plans/2026-11-20-sso-multi-app.md)
Modules: [sso](../modules/sso/README.md), [rbac](../modules/rbac/ui.md)
Head commit: `64780204f` (application code after the Q1 and Q2 fixes; first QA run on `14e828994`) · Team mode: solo · QA holder: claude:claude-opus-5-5 (orchestrator session, by user choice 2026-11-21; it built no code)
Result: PASS · Sign-off: Mikael (user black box), 2026-11-21

## Environment

- API: `http://localhost:3000` (`bun src/server.ts` from this worktree). Web: `http://localhost:3001` (`vite dev`).
- Database: `flamboyan_ssomulti_contract`, the worktree development database, seeded with `bun run seed`. Redis index 8. Never the production database.
- Accounts per role: Developer (`is_system` Jabatan System · Developer) as integration admin and role admin; Purchasing · Staff as an account without `system:integration:*` and `system:role:manage`. Seed accounts; no password in this report.
- Test data created by QA: clients `ecommerce` (Ecommerce Backoffice), `drp` (DRP), `my_app` (My App), `qa_empty` (QA Kosong), `docs_app`, `purchase`, `sso`; SSO secrets labelled `qa`.
- Tools: `python3 -I /tmp/sso-multi-app/qa_api.py` (HTTP API, PKCE authorize and token exchange, ID token payload read; prints no token or secret); Orca embedded browser (split pane), viewport 797 × 979 CSS pixels; `psql` for read-only checks of `roles` and `logging_activities`.
- Screenshots: `/tmp/sso-multi-app/qa-shots/01-catalog-part.png` … `12-empty-state.png` (scratch, not committed).

## Black box

API cases ran against the live API. Screen cases ran in the Orca browser. Cases marked "automated" use a named test, because a live run would need a database state that only a migration test can build.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC37 | negative | `PUT /integration-clients/purchase/sso` and `/sso/sso` with `sso_enabled: true` | 422 field error on `sso_enabled`; SSO stays off; no access key | 422, `path: ["sso_enabled"]`; `sso_enabled=false`, key null | PASS | qa_api `BB-purchase`, `BB-sso` |
| BB2 | AC37 | negative (screen) | Atur SSO on client `purchase`, tick Aktifkan SSO, Simpan | Field error under Aktifkan SSO | "Kode client ini dipakai oleh modul ERP dan tidak dapat dipakai untuk SSO" | PASS (wording: Q1) | `10-br23-error.png` |
| BB3 | AC9b | boundary | Save SSO settings with `sso_enabled: false` on a client without a key | Key stays null (BR6) | 200, key null | PASS | qa_api `BB-ssooff` |
| BB4 | AC9b, AC37 | main | Turn SSO on for `ecommerce`, then off and on | `sso:ecommerce:access`, kept | `sso:ecommerce:access` → `sso:ecommerce:access` | PASS | qa_api `BB-key` |
| BB5 | AC9b | main (screen) | Open Atur SSO on `ecommerce` | Read-only key, no select | "KUNCI AKSES sso:ecommerce:access"; no access key field | PASS | `08-atur-sso.png` |
| BB6 | AC9b | main (screen) | Open Atur SSO on a client without a key | "Dibuat otomatis: sso:{code}:access" | "Dibuat otomatis: sso:purchase:access" | PASS (see Q2) | `09-atur-sso-new.png` |
| BB7 | AC41 | permission | Preview without a token; preview, apply, and read as Purchasing · Staff | 401; 403; 403; 403 | 401, 403, 403, 403 | PASS | qa_api `BB-perm` |
| BB8 | A-1 | negative | `GET /integration-clients/docs_app/sso/catalog` (no access key) | 404 | 404 | PASS | qa_api `BB-nokey` |
| BB9 | AC38 | main | Preview, then apply a 2-key manifest (`order:read` view; `order:refund` full, needs read) | Preview 2 added; 2 active keys | added=2; apply 200; both keys active | PASS | qa_api `BB-apply` |
| BB10 | AC38, AC43 | main (screen) | Upload katalog → pick `qa-ecommerce-v2.json` → Pratinjau → Terapkan | Counts, five lists, retire warning, toast, table updates | "1 baru · 1 tidak dipakai lagi · 0 dihapus · 0 aktif kembali · 1 berubah"; warning text as `ui.md`; toast "Katalog izin Ecommerce Backoffice diperbarui."; table shows TIDAK DIPAKAI LAGI | PASS | `02-upload-preview.png`, `03-after-apply.png` |
| BB11 | AC39 | negative | Apply a manifest with `drp:outlet:read`; with `system:role:manage`; with `sso:ecommerce:access`; with a duplicate key; with `app: drp` | 422 each; version unchanged | 422 each; version unchanged | PASS | qa_api `BB-refuse-*` |
| BB12 | AC39 | negative (screen) | Upload `qa-bad.json` (a `drp:` key) → Pratinjau | Alert with one line per key and reason | "File ditolak. Perbaiki file lalu upload lagi." + the key and its reason | PASS | `06-refused-422.png` |
| BB13 | AC40 | negative | Unknown dependency; cycle a→b→a; control character `\u0007` in a description (N9); body `not json` | 422; 422; 422; 400 | 422, 422, 422, 400 | PASS | qa_api `BB-refuse-unknown dependency`, `-cycle`, `-control character`, `BB-notjson` |
| BB14 | AC40 | negative (screen) | Pick `qa-notjson.json` | "File bukan JSON yang valid."; Pratinjau disabled | as expected | PASS | `07-not-json.png` |
| BB15 | AC42 | boundary | 201 keys; a key of 101 characters | 422; 422 | 422; 422 | PASS | qa_api `BB-refuse-201 keys`, `-101-char key` |
| BB16 | AC42 | boundary | 200 keys | Apply succeeds | automated: `sso-catalog.service.test.ts` → "AC42: 200 keys apply, 201 keys are refused (BR25)" | PASS | test (backend-verify 6487 pass @ad0136e0d; integration-client 76 pass @14e828994) |
| BB17 | AB16 | boundary | Body over 512 KiB | 413 | 413 | PASS | qa_api `BB-413` |
| BB18 | AC47 | boundary | Apply the stored manifest again | `unchanged: true`; version and log count unchanged | `unchanged=True`; 6 log rows for 6 changing applies, none for the equal one | PASS | qa_api `BB-equal`; `psql`: `logging_activities` "Katalog izin SSO: ecommerce, …" × 6 |
| BB19 | AC47 | main | Read the activity row of a changing apply | One row names the client and the counts | "Katalog izin SSO: ecommerce, +2 ubah 0 pulih 0 pensiun 0 hapus 0", actor email | PASS | `psql` read (qa_api `BB-log` queried a wrong table name; rerun by hand) |
| BB20 | AC48 | boundary | Two applies in parallel at one version | One 200, one 409; catalog equals one file | [200, 409]; keys of manifest B only | PASS | qa_api `BB-race` |
| BB21 | AC48 | negative (screen) | Pratinjau, then another apply by API, then Terapkan; then Pratinjau ulang | Alert "Katalog berubah sejak pratinjau. Pratinjau ulang sebelum menerapkan."; Terapkan disabled; new preview | as expected; the new preview lists the key added meanwhile under Dihapus | PASS | `04-conflict-409.png`, `05-repreview.png` |
| BB22 | AC52 | main | Role admin gives the access key and both catalog keys to Purchasing · Staff | 200 | 200 | PASS | qa_api `BB-grant` |
| BB23 | AC52 | permission | Direct `PUT /rbac/roles/:id/permissions` by an actor without the catalog key | 403 (delegation) | automated: `role.route.test.ts` → "a direct PUT by an actor without the catalog key is 403 …"; the seed has no non-system account with `system:role:manage` | PASS | test |
| BB24 | AC26 | negative | Save a Jabatan with `drp:unknown` | 422 | 422 | PASS | qa_api `BB-unknown` |
| BB25 | BR18 | main | Staff logs in to `ecommerce` (PKCE authorize + token) | `app_permissions` both keys | `["ecommerce:order:read", "ecommerce:order:refund"]` | PASS | qa_api `BB-claim` |
| BB26 | AC55 | main | Apply a file that drops `refund` (held) and `new:x` (unheld) | Held → retired; unheld → removed | preview `removed=["ecommerce:new:x"]`; `refund` retired | PASS | qa_api `BB-preview-lists` |
| BB27 | AC43 | main | After the retire, staff logs in again | Staff role still stores `refund`; claim `["ecommerce:order:read"]`; no session ended | as expected | PASS | qa_api `BB-retire` |
| BB28 | AC45 | negative | Add retired `refund` to Purchasing · Manager; save Purchasing · Staff unchanged | 422; 200 | 422; 200 | PASS | qa_api `BB-retired-add` |
| BB29 | AC44 | main | Apply a file that lists `refund` again; staff logs in | Claim has both keys | both keys | PASS | qa_api `BB-revive` |
| BB30 | AC46 | main | Developer (`is_system`, no `ecommerce:` key) logs in to `ecommerce` | `erp_is_system: true`, `app_permissions: []` | as expected | PASS | qa_api `BB-system` |
| BB31 | AC53 | main | Client `my_app`: SSO on, catalog `my_app:report:read`, staff holds it, logs in | Claim `["my_app:report:read"]` | as expected | PASS | qa_api `BB-underscore` |
| BB32 | AC49, AC25 | main | `GET /rbac/permissions` | One group per SSO client, access key first; DRP 8 + access | DRP 9, Ecommerce Backoffice 3, My App 2; access key first | PASS | qa_api `BB-groups` |
| BB33 | AC49, AC25 | main (screen) | Hak Akses of Purchasing · Staff → scope Ecommerce Backoffice | Scope per app, breadcrumb "Aplikasi satelit / …", description, AKSES group first, keys by manifest group, retired badge | as expected; scopes DRP 0/9, Ecommerce Backoffice 3/5, My App 2/2 | PASS | `11-hak-akses-ecommerce.png` |
| BB34 | AC46 (state) | empty (screen) | Client `qa_empty` with SSO on and no catalog | Empty state text of `ui.md` | as expected; Unduh katalog disabled | PASS | `12-empty-state.png` |
| BB35 | – (state) | loading, error (screen) | Catalog part while loading and on a load error | Skeleton; inline Alert with Coba lagi | automated: `sso-catalog-section.test.tsx` → "a load error shows Coba lagi, which reads the catalog again"; loading not provoked live | PASS | test (frontend-verify test:ui 2132 pass @ad0136e0d) |
| BB36 | AC56 | boundary | Stored catalog 990 rows + 11 new keys; + 10 new keys | 422 on preview and apply with every held retired key; 1000 rows apply | automated: `sso-catalog.service.test.ts` → "AC56: 11 new keys make 1001 rows …", "AC56: 10 new keys make 1000 rows …" | PASS | test |
| BB37 | AC54 | boundary | Apply and Jabatan save race | Key never removed while held | automated: `sso-catalog.race.test.ts` → "a Jabatan save that holds the lock and adds a key first …" | PASS | test |
| BB38 | AC36, AC50 | main | Migration on a database where Jabatan X holds `sso:drp:access`, `drp:outlet:read` | 8 DRP rows with levels and dependencies; `roles` unchanged; same claim input | automated: `sso-catalog.migration.test.ts` (`test:migration` 278 pass @7170faf3d; migrations unchanged since) | PASS | test |
| BB39 | AC51, AC28 | main | Registry and arch tests | No static `drp:` key or `sso:*:access`; `requirePerm` takes `PermissionKey` only | automated: `satellite-permission.arch.test.ts` (33 pass @2aa0604fb) | PASS | test |
| BB41 | AC37 (Q1 retest) | negative | `PUT /integration-clients/purchase/sso` with `sso_enabled: true` on the API of this worktree (`127.0.0.1:3000`) after `c283719a3` | 422 with "Kode client purchase dipakai modul ERP. Buat client dengan kode lain untuk SSO." | as expected | PASS | live API response, 2026-11-21 |
| BB42 | AC37 (Q2 retest) | negative (screen) | Atur SSO on a reserved code without a key, after `0ddd1681f` | Reserved note instead of "Dibuat otomatis" | automated: `sso-settings-dialog.test.tsx` → "a reserved code without a key shows the reserved note, not the generated key (QA Q2, BR23)" (RED → GREEN; 11 pass). Browser retest blocked: another worktree (`PO-Tracking`) held `[::1]:3000` and port 3001, so the Vite proxy reached that API (lesson L205) | PASS | test; Codex delta review APPROVED at `64780204f` |
| BB40 | AC52 | main (logic) | Tick `order:refund` → auto-add `order:read`; untick read lists refund; copy from a Jabatan with a retired key | as AC52 and BR29 | automated: `use.permission-editor.test.tsx` (16 pass @8dfcf3f27), `permission-selection.test.ts` | PASS | test |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR6 | `apps/api/src/modules/application/integration-client/integration-client.service.ts:414` | key set only when `sso_enabled` and no key yet; kept on off | `integration-client.sso.test.ts` → "sets sso:<code>:access once …", "a save with SSO off leaves a client without a key unbound …", "a request field sso_access_permission is ignored …" | PASS | |
| WB2 | BR6 | `packages/shared/src/rbac/satellite.ts` (`appPrefixOf`) | underscore code parses | `satellite.test.ts`; `token.test.ts` → "AC53 …"; `role.route.test.ts` → "AC53, BR21 …" | PASS | |
| WB3 | BR18 | `apps/api/src/modules/oidc/token/token.service.ts:201,255` | Jabatan keys ∩ active keys of the audience client | `token.test.ts` → AC23, AC24, AC34, AC35, AC43, AC44, AC46 | PASS | one indexed read per token (N2) |
| WB4 | BR19 | `apps/api/src/test/arch/satellite-permission.arch.test.ts` | no static satellite key; `PermissionKey` parameters | arch tests listed in BB39 | PASS | |
| WB5 | BR21 | `apps/api/src/modules/application/rbac/role/role.service.ts:26-30` | prefixes from client access keys; access keys; retired keys count | `role.route.test.ts` → "AC27 …", "AC53, BR21 …", "a retired key that the Jabatan drops ends the sessions too …" | PASS | |
| WB6 | BR22 | `apps/api/prisma/schema.prisma` (`IntegrationSsoPermission`), migration `20261120120000_sso_permission_catalog` | table, unique key, restrict FK, level CHECK | `sso-catalog.migration.test.ts` "catalog" block | PASS | |
| WB7 | BR23 | `integration-client.service.ts:414-418`, `satellite.ts` reserved codes | reserved code refused only when turning on | `integration-client.sso.test.ts` → "422 with a field error on sso_enabled …", "a code that is no ERP key prefix is accepted …" | PASS | message wording: Q1 |
| WB8 | BR24 | `packages/shared/src/integration/client/catalog/catalog.schema.ts`; `sso-catalog.service.ts:148` | prefix, access key, duplicate, unknown dependency, cycle, `app`, control characters | `catalog.schema.test.ts`; `sso-catalog.service.test.ts` → AC39, AC40; route 422 tests | PASS | |
| WB9 | BR25 | `catalog.schema.ts` (200 keys, 100 chars); `sso-catalog.service.ts:14,53-55,120-123` (1000 rows, hard `take`) | both sides of each cap | `sso-catalog.service.test.ts` → AC42, AC56 ×2, stored 1001 refused on read | PASS | |
| WB10 | BR26 | `sso-catalog.service.ts:78-105` (held keys, one query), `:194-210` (insert, retire, delete) | held → retired; unheld → deleted; listed retired → revived | `sso-catalog.service.test.ts` → AC43, AC44, AC55 | PASS | no session end (AC43 asserts no job) |
| WB11 | BR27 | `sso-catalog.service.ts:194-199` | added rows touch no `roles` row | `token.test.ts` → AC46; `sso-catalog.service.test.ts` → AC43 (roles unchanged) | PASS | |
| WB12 | BR28 | `sso-catalog.service.ts:178-217` | `RBAC_GRANT` → client `FOR UPDATE` → version check (409) → equal = no write → version + 1; preview on one snapshot | `sso-catalog.race.test.ts` (3 tests); route "200 … one activity row", "an equal file … no activity row", "409 …" | PASS | |
| WB13 | BR29 | `role.service.ts:52-62` (save validation after `RBAC_GRANT`); `apps/api/src/modules/application/rbac/permission/permission.service.ts:9-10` (list caps); `apps/web/src/features/rbac/` (scopes, selection, `copyFrom`) | static, access, active, held retired keys; delegation; editor metadata from the API | `role.route.test.ts` → AC26 ×2, AC45, direct PUT 403; `permission.route.test.ts` → "one item per access key and per catalog key …"; `permission-scopes.test.ts` → "two app items make two scopes …"; `use.permission-editor.test.tsx` | PASS | |
| WB14 | BR30 | migration `20261120120100_sso_drp_catalog_seed` | seed only for the client with `sso:drp:access`; no `roles` write; A-8 precondition in folder 1 | `sso-catalog.migration.test.ts` "data" block; "refuses a second client with the same access key" | PASS | Rollout: run the A-8 query of `data.md` before `migrate deploy` |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-20-sso-multi-app-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-20-sso-multi-app-fe-security.md` | 0 | PASS |

`check:security` PASS from the merge base of `origin/main` at `ad0136e0d` (backend-verify). CODE review (another model family): `codex:gpt-6-luna` high, whole branch round 3, verdict APPROVED at `14e828994`, record `docs/reviews/2026-11-20-sso-multi-app-code-branch-r3.md`. Track reviews: fe r1 APPROVED, be r3 APPROVED.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB2 | The BR23 field error says "Kode client ini dipakai oleh modul ERP dan tidak dapat dipakai untuk SSO". `ui.md` (Atur SSO dialog) names the text "Kode client {code} dipakai modul ERP. Buat client dengan kode lain untuk SSO.", which also says what to do (DS-W04). The message comes from `integration-client.service.ts:418` | BE | fixed in `c283719a3` (user decision 2026-11-21: fix now); retest BB41 PASS |
| Q2 | low | BB6 | On a client with a reserved code, the dialog still shows "Dibuat otomatis: sso:purchase:access" before the save, although the save refuses it | FE | fixed in `0ddd1681f` (user decision 2026-11-21: fix now; `ui.md` row "Reserved code note (QA Q2)"); retest BB42 PASS |

Observation (no finding): at the 797 px split-pane width the catalog table scrolls horizontally and the Status badge needs a scroll to read in full (`03-after-apply.png`); the scrollbar is visible. At a normal desktop width the table fits.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: claude:claude-opus-5-5 (QA position for Mikael, solo), 2026-11-21. Black box sign-off (solo mode): Mikael, 2026-11-21 (end stop: "ya"; Q1 and Q2 fixed and retested after the sign-off answer).
