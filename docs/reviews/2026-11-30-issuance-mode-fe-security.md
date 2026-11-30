# Frontend security evidence — issuance mode (fe track)

Skill: frontend-security-review
Scope: apps/web (diff `093f0e29b..HEAD`: features/auth, features/me/act-as, features/inventory/issuance, features/forecast/rm/components/columns.tsx, features/forecast/settings, features/rbac/role, components/layout, app/(application)/inventory/issuance/rm)
Outcome: checkpoint. This launch (T18–T20) fixes nothing. The review found no open finding.

## Result

Findings: none.

Observations (not findings, no change made):
1. **O1 · pre-existing, outside the diff · FS02.** `apps/web/src/features/auth/auth.queries.ts:9` puts the last 12 characters of the access token in the query key `["auth.me", …]`. The key lives in memory only. The token is a PASETO `v3.local` string, so 12 characters give no use. This change reads the same key (`auth.shell.ts` `refreshMeFeatures`, `disableRmIssuance`). It does not add a new use. Suggest a follow-up that keys the cache by account id.
2. **O2 · pre-existing, outside the diff · DS-N04.** `apps/web/src/features/forecast/rm/components/columns.tsx:188` uses a `title` attribute on a planning cell. T18 did not touch that line. `verify-greps` reports no hit on added lines.

Remediation: not needed.

Re-review:
- Task commands run on this branch (HEAD before the evidence commit: `7b17efa53`):
  - `bun run --cwd apps/web test:ui src/test/forecast/rm/components`: exit 0. 24 files, 201 tests passed (T18).
  - `bun run --cwd apps/web test:logic src/test/rbac`: exit 0. 16 files, 213 tests passed (T19).
  - `bun run --cwd apps/web test:ui src/test/rbac`: exit 0. 6 files, 76 tests passed (T19).
  - `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0. Conventions 0 error, 2 warn (F003 `features/forecast/components/columns.tsx` 414 lines, F005 `integration-client-form.schema.ts`; both outside this change). Arch 4 files, 10 tests. `tsc --noEmit` clean. Logic 461 files, 4175 tests passed.
  - `bun run --cwd apps/web typecheck`: exit 0.
  - `bun run --cwd apps/web test:ui`: exit 0. 312 files, 3121 tests passed.
  - `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0. "no hit (6a-6i, 2536 added line(s))".
  - `bun run check:parity`: exit 0. enum-parity 0 error, module-parity 0 warn.
- `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` after the evidence commit: exit 0. Output: `security-quality: PASS (78 changed files, 1 security scope(s))`. The base is the local `origin/main` ref (`248b98294`); `git fetch origin main` was not run in this worktree.
- Browser verification: skipped — not requested (task constraint: no browser run).

Status: PASS

## Entry points reviewed

| Entry | Chain | Backend route and key (be track, T7, T8, T11; verify after merge) |
|---|---|---|
| RM Issuance list, rekap, import pages | route `beforeLoad` → `loadRMIssuanceList` / `loadRMIssuanceRekap` (skip the query while the flag is false) → `RMIssuanceDisabled` | `GET /api/app/inventory/issuance/rm`, `/rekap`: `inventory:rm-issuance:read`. Import: `inventory:rm-issuance:import` |
| Catat, Kunci dialogs | `BulkSaveDialog` / `LockDialog` → `useFormRMIssuance` / `useActionRMIssuance` → `issuance.service.ts` | `PUT /api/app/inventory/issuance/rm` `:write`; `POST …/lock` `:lock`; 409 `RM_ISSUANCE_DISABLED` while FG Forecast is active |
| Import preview, execute, status | `use.import.ts` → `import.service.ts` | `…/import/*` `:import`; the worker rejects with `RM_ISSUANCE_DISABLED` |
| RM picker | `RmIssuancePicker` → `rmIssuanceQueries.list` | `GET …/issuance/rm` `:read` |
| FG picker | `FgPicker` → `inventoryFgQueries.list` with `exclude_status=PENDING` | `GET /api/app/inventory/fg` `inventory:fg:read` |
| Forecast Settings save | `useFormSettingsGlobal` → `refreshMeFeatures` | `PUT` settings `forecast:settings`; `GET /api/auth/me` (authenticated only) |
| Role editor | `PermissionsDialog` → `usePermissionEditor` → `useFormRole.updatePermissions` | `PUT` role permissions `system:role:manage`; the server keeps the role's RM Issuance keys while the mode is off (be T11) |
| Forecast RM usage cell | `getForecastRmColumns` (display only) | `GET /api/app/forecast/rm` `forecast:rm:read` |

## Checked, no issue

- **Authorization (FS01).** The three UI layers hold for the RM Issuance pages: route guard `requirePermission` (`guardRMIssuanceRoute`, `guardRMIssuanceRekapRoute`, `guardRMIssuanceImportRoute`), `<Can>` on every write control (`rm/components/index.tsx:142,152,172,185`; `table/columns.tsx:138,148`), and `perm` plus `requiresRmIssuance` on the sidebar item. All keys come from `PERMISSIONS`. The flag is UX only. The API refuses a write with 409 in its own layer.
- **Flag is not an authority.** `rmIssuanceEnabledAtom` hides the menu and shows the info page. No request body carries the flag. A forged flag in the browser shows a page whose writes the server rejects.
- **Role editor (BR4, S01).** While the scope is hidden, the diff and the payload hold the loaded RM Issuance keys (`use.permission-editor.ts` `effectiveSelected`). A source key never enters the payload while hidden, or when the mode changed during a copy. The editor never adds or removes a hidden grant. The delegation check (`undelegableAdded`) reads the pinned diff, so a hidden key cannot block or bypass it. An admin who calls the API directly still meets `assertPermissionsDelegable` on the server.
- **Tokens and session (FS02, FA07).** No `localStorage`, `sessionStorage`, or `document.cookie` in the added lines. The store atoms for the `/me` sequence hold numbers, not tokens. `refreshMeFeatures` and `disableRmIssuance` read `effectiveTokenAtom` per call, so a reply for a replaced session is dropped (`generation` ticket). Server code writes nothing into `jotaiStore`.
- **Transport and errors (FS06, FS07, FS08).** Every call goes through a service and `apiFetch` or `authFetch`. The 409 reaction shows a fixed Indonesian toast (`RM_ISSUANCE_DISABLED_TOAST`), not the error object. The import panel shows a fixed message for `RM_ISSUANCE_DISABLED`. Any other `failedReason` renders as React text.
- **Redirects (FS04).** No `navigate` or `window.location` with a user value in the added lines.
- **Rendering (FS03).** No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function`. The usage tooltip renders numbers through `formatQty` and a fixed label. The info page renders fixed text.
- **Client trust and integrity (FS09–FS12).** No owner, status, or total goes into a request as an authority. The Catat dialog keeps its existing `idempotency_key` flow (`bulk-save-dialog.tsx`; only the picker and the 409 branch changed). On a 409 the dialog closes without a retry. A lost answer keeps the existing resubmit rules of ui.md.
- **URLs (FS11).** The picker sends `search`, `take`, `sortBy`, `sortOrder`. The FG picker sends `exclude_status=PENDING`. No names or personal data in a URL.
- **Env (FS05).** No `import.meta.env` in the added lines.
- **Uploads and downloads.** The import upload path is unchanged. No `exportToCSV` use.
- **Dependencies.** `apps/web/package.json` and the lockfile are not in the diff. No new package.
- **Idempotency and races (OWASP coverage).** The mode flag uses a request sequence, an applied mark, and an invalidation mark (N6). Two `/me` refetches that finish out of order keep the newer one. A late `true` after an authoritative `false` is dropped. The role editor resets pending RM Issuance changes on each mode change, so a stale bulk action cannot reach the payload. HTTP N+1: no API call per row or in a loop in the added code.

## L230 check: ui.md Elements and Permission matrix against the components

Rule L230: compare each Elements row and each Permission matrix line with the component. **matched** = the row holds.

### Elements

| # | ui.md section → row | Component (file) | Result |
|---|---|---|---|
| E1 | Sidebar → Issuance → Raw Material | `components/layout/sidebar.config.ts` `requiresRmIssuance`, `use.navigation.ts` | matched |
| E2 | Sidebar → Issuance group hidden with no child | existing `filterSidebarGroups` prune | matched |
| E3 | RM Issuance pages (flag false) → info `Alert` | `rm/components/rm-issuance-disabled.tsx` (title, description, no table) | matched |
| E4 | Catat → RM picker | `rm/components/form/rm-issuance-picker.tsx` (`take 50`, `sortBy rm_name`, `asc`; slug, barcode, name, unit) | matched |
| E5 | Catat → Periode, channel qty, Simpan | `bulk-save-dialog.tsx` (unchanged save flow) | matched |
| E6 | Catat → Save answer lost | `bulk-save-dialog.tsx:115-123` (known deviation kept) | matched |
| E7 | Catat → 409 `RM_ISSUANCE_DISABLED` | `use.issuance.ts` `useRmIssuanceDisabled.fromError` (toast, flag false, `/me` refetch); dialog closes | matched |
| E8 | Kunci → picker, action, 409 | `lock-dialog.tsx`, `use.issuance.ts` `useActionRMIssuance` | matched |
| E9 | Import → progress panel, failed | `import/components/progress-panel.tsx` (message, no restart), `use.import.ts` (flag false once per import) | matched |
| E10 | FG dialogs → FG picker without PENDING | `fg/components/form/fg-picker.tsx` (`exclude_status: "PENDING"`, `take: 50`) | matched |
| E11 | Forecast RM → month cell total | `forecast/rm/components/columns.tsx` `UsageHistoryValue` | matched |
| E12 | Forecast RM → tooltip on hover or focus | `columns.tsx` (shadcn `Tooltip` on a `Button`; "RM Issuance N", "BOM N"; only with both parts) | matched |
| E13 | Forecast RM → Safety Stok (Avg) FormulaHint | `columns.tsx` `recipe_safety_stock_avg` (formula holds "AVG(pemakaian RM: RM Issuance + BOM, N bulan terakhir)") | matched |
| E14 | Forecast Settings → toggle and Simpan | `use.settings.ts` `useFormSettingsGlobal` (`/me` refetch after a confirmed save) | matched |
| E15 | Forecast Settings → refresh failed `Alert` | `global-settings-panel.tsx` (text, "Muat Ulang") | matched |
| E16 | Role editor → scope "Inventory — RM Issuance" | `permissions-dialog.tsx` (scope hidden while the flag is false; left out of diff and count) | matched |
| E17 | Role editor → Simpan role | `use.permission-editor.ts` `save` (payload from `effectiveSelected`) | matched |
| E18 | Role editor → Salin dari role | `use.permission-editor.ts` `copyFrom` (loaded RM Issuance keys when started hidden or the mode changed) | matched |

### Permission matrix

| # | Matrix line | Component and key | Result |
|---|---|---|---|
| P1 | See Raw Material menu, flag true | sidebar `perm` `rmIssuanceRead` and `requiresRmIssuance` | matched |
| P2 | See Raw Material menu, flag false | `isItemAllowed` returns false, also for a super-admin | matched |
| P3 | Open RM Issuance URL, flag false | route guard first, then the info page (`loadRMIssuance*` skip the query) | matched |
| P4 | Catat, Kunci, Import, flag true | `<Can>` with `rmIssuanceWrite`, `rmIssuanceLock`, `rmIssuanceImport` | matched |
| P5 | Catat, Kunci, Import, flag false | no screen renders the controls; the server answers 409 | matched |
| P6 | Print and CSV RM Issuance, flag true | existing `<Can>` `rmIssuanceExport` on the list page | matched |
| P7 | Open role editor | `role-sheet.tsx:90,118` `<Can system:role:manage>` (existing) | matched |
| P8 | FG picker | `inventory:fg:read` (existing; list call unchanged except the filter) | matched |
| P9 | Read Forecast RM and tooltip | route guard `forecast:rm:read` (existing); tooltip is display only | matched |
| P10 | Open and save Forecast Settings | existing `forecast:read` and `forecast:settings` gates | matched |
| P11 | Edit role keys | `role-sheet.tsx` `<Can system:role:manage>`; server `requirePerm` is the authority | matched |
