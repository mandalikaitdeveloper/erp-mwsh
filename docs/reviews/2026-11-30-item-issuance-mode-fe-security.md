# Frontend security evidence — item issuance mode (fe)

Skill: frontend-security-review
Scope: apps/web (diff `224d234e6..52ee247a7`, 38 files, 5 commits: features/auth, features/item/issuance, features/item/rm, features/item/components, features/inventory/issuance/rm, features/rbac/role, components/layout/sidebar.config.ts, and the matching tests)
Findings: 1 finding, Low. No high or medium finding. Four verify-after-merge items (V1 to V4) wait for the backend track.
- F1 — Low — `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx:226` with `apps/web/src/features/item/rm/rm-item-form.schema.ts:34` (FS09, ui.md Elements "Form checkbox Others").
Remediation: F1 is fixed in `9a88bc794`. No other change is needed.
Re-review: the verification commands of T22 ran on `52ee247a7fe6e8e8f69cb0198bfa10af3d56cf8b` and all exited 0 (section "Commands run"). After the F1 fix, the new head is `9a88bc794`. These commands ran on it and all exited 0: `bun run --cwd apps/web test:ui src/test/item/ui/rm-item-form.test.tsx`, `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`, `bun run --cwd apps/web test:ui src/test/item src/test/rbac src/test/inventory/issuance`, `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`, `bun run check:parity`. The new test failed first (RED: `is_others` was `true`, expected `false`) and passed after the fix (section "Re-review commands"). A sink grep on the added lines found no new sink. `bun run check:security` was not run here; the orchestrator runs it and records its output.

## Commits and method

- Range: `224d234e6..52ee247a7` (contract SHA = fork SHA = `224d234e6`). Five commits touch `apps/web`: `6a0249ad9`, `2ce048f29`, `a82257c2c`, `e78b2123d`, `52ee247a7`. 38 files changed, 1,044 lines added, 127 removed.
- Read in full: `.agents/skills/frontend-security-review/SKILL.md`; `docs/ai-development-flow.md` §7; `docs/modules/item/issuance-mode/ui.md` (Elements, Permission matrix), `flow.md` (Web flag handling, Role editor, Others), `api.md`; format reference `docs/reviews/2026-11-30-item-ui-revisions-fe-security.md`.
- Read the diff of every non-test source file in the range, and the current file for: `use.rm-issuance-disabled.ts`, `rm-issuance-mode.ts`, `rm-issuance-disabled.tsx`, `issuance-import-page.tsx`, `use.import.ts`, `import.queries.ts`, `catat-panel.tsx` (save path), `permissions-dialog.tsx`, `permission-selection.ts`, `permission-scopes.ts`, `sidebar.config.ts` (filter), the three RM route files.
- Tests: the 38 changed files include 17 test files. They were checked by running the suites (V1 and V2 below) and by case names. A line-by-line read of the test bodies was not done.
- Sink grep on the added lines of the diff: `dangerouslySetInnerHTML|innerHTML|document.write|localStorage|sessionStorage|document.cookie|window.location|window.open|eval(|new Function|import.meta.env|console.|VITE_|fetch(|idempotency|href=|target=|navigate(`. The only hits are `refetch(` calls and the word "any" in a comment. No sink is added.
- No change in the range to: `package.json`, `bun.lock`, `.env.example`, `src/app/`, `src/lib/`, `auth.service.ts`, `auth.guard.ts`, `api.ts`.
- Backend: the worktree has no `be` track code yet (`role.service.ts` still has the single prefix `inventory:rm-issuance:`; the item module has no `rm-issuance-mode.shared.ts`). Route-side items are marked "verify after merge".

## Commands run

| # | Command | Exit | Result |
|---|---|---|---|
| 1 | `bun run --cwd apps/web test:logic src/test/item src/test/auth src/test/rbac src/test/inventory/issuance src/test/layout` | 0 | 91 files, 1,139 tests passed |
| 2 | `bun run --cwd apps/web test:ui src/test/item src/test/rbac src/test/inventory/issuance` | 0 | 49 files, 599 tests passed |
| 3 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | 0 | `tsc --noEmit` clean |
| 4 | `bun run --cwd apps/web check:conventions` | 0 | 0 error, 2 warn (`forecast/components/columns.tsx` F003, `integration-client-form.schema.ts` F005; both outside the diff) |
| 5 | `bun run check:parity` | 0 | enum-parity 0, enum-inline 0, module-parity 0 |

## Re-review commands

Run on `9a88bc794` (the F1 fix).

| # | Command | Exit | Result |
|---|---|---|---|
| R1 | `bun run --cwd apps/web test:ui src/test/item/ui/rm-item-form.test.tsx` | 1 before the fix, 0 after | RED: new case failed (`is_others` true, expected false). GREEN: 6 tests passed |
| R2 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | 497 files, 4,624 tests passed |
| R3 | `bun run --cwd apps/web test:ui src/test/item src/test/rbac src/test/inventory/issuance` | 0 | 49 files, 600 tests passed |
| R4 | `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 0 | no hit (1,065 added lines) |
| R5 | `bun run check:parity` | 0 | 0 error, 0 warn |

## Findings

### F1 — Low — `rm-item-form-sheet.tsx:226` and `rm-item-form.schema.ts:34` (FS09, ui.md "Form checkbox Others")

- Scenario: `ui.md` says the form "keeps the loaded value" and `PUT /api/app/item/rm/:id` "sends the loaded `is_others`" while the flag is false. The code hides the checkbox (`showOthers`, line 226) but the form value stays editable until the flag turns false. A user opens the form while the flag is true, changes Others, and the flag turns false (another tab saves FG Forecast; a 409 elsewhere). The checkbox disappears. The save then sends the changed value, not the loaded one ([Certain] from the code path; the timing window is narrow).
- Risk: No authority or integrity impact ([Certain]). The API does not gate `is_others` (user Q2, `flow.md` → Others), and the user holds `item:rm:write`. The deviation is a mismatch with the `ui.md` wording only.
- Proposed fix: in `RmItemFormSheet`, when `showOthers` is false, send the loaded value: `is_others: showOthers ? values.is_others : (loadedItem?.is_others ?? false)` in the submit step (or call `form.resetField("is_others")` in an effect when `showOthers` turns false). Add one case to `src/test/item/ui/rm-item-form.test.tsx`. The alternative is to change the `ui.md` row to "sends the current form value"; the code fix is smaller than a doc change that needs a doc review.
- Disposition: fixed in `9a88bc794`. `send` in `rm-item-form-sheet.tsx` builds the request input with `is_others: loadedItem?.is_others ?? false` while `showOthers` is false (create: `false`). Both submit paths use `send`, the form submit and "Kirim Ulang". The new case "sends the loaded is_others when the flag turns false after the user ticked Others (security F1)" in `rm-item-form.test.tsx` fails before the fix and passes after it.

Observations (not findings, no change proposed):

- O1: "Ubah Others" (`item-list-screen.tsx:236-238`) is hidden for RM while the flag is false. A mass-edit side panel that was already open when the flag turned false can still submit. The same API rule as F1 applies: `PATCH /item/rm/others` is not gated by design. UX only.
- O2: `useItemIssuanceImportStatus` (`use.import.ts:96-100`) sets `refetchOnMount: "always"` and `staleTime: 0` for RM. This adds one status GET per mount of the progress panel, by design (FT05, `use.import.ts:86-91`). No risk.

## Verify after merge

These items need the `be` track. The whole-branch CODE review checks them against the real routes.

- V1: the RM write routes answer 409 `RM_ISSUANCE_DISABLED` for save (`PUT /item/issuance/rm`), lock (`POST …/rm/lock`), import preview and execute, as `api.md` says. The FE reacts only to `error.status === 409 && code === RM_ISSUANCE_DISABLED` (`rm-issuance-mode.ts:17`). The route permission keys stay `item:rm-issuance:{write,lock,import}` (`issuance.route.ts:56,58`, unchanged).
- V2: `GET …/import/status/:import_id` returns `failed_code` (`RM_ISSUANCE_DISABLED` or `null`) with HTTP 200. The contract is in `packages/shared/src/item/issuance/import/import.schema.ts:172` at the contract SHA.
- V3: `PUT /api/app/rbac/roles/:id/permissions` keeps the stored `item:rm-issuance:*` keys while the flag is false. The FE keeps the loaded keys in the payload and hides the scope (`permission-selection.ts:25-41`), but the server is the authority (`flow.md` → Role editor). The worktree still has the single-prefix check at `role.service.ts:188`.
- V4: the server rejects an RM save in active mode before any period, channel, or item check (`api.md` → Error cases). The FE has no pre-check that could skip it.

## ui.md check (L230)

Each row was checked against the component that renders it. All rows match. Flag source: `useRmIssuanceEnabled` (`features/auth/use.auth.ts:40`) reads `rmIssuanceEnabledAtom` (`auth.store.ts:72`), true only for `features.rm_issuance_enabled === true`. A missing or not loaded flag counts as false, as `ui.md` says.

### Screens table (route guard unchanged)

| ui.md row | Component | file:line | Result |
|---|---|---|---|
| `/item/issuance/rm` guard `item:rm-issuance:read`; flag false → info page, no list query | `IssuanceListPage` switches to `RMIssuanceDisabled`; `IssuanceListContent` (all hooks) mounts only when enabled | `issuance-list-page.tsx:20-21`; guard `app/(application)/item/issuance/rm/index.tsx:9` | match |
| `/item/issuance/rm/rekap` guard read; info page, no rekap query | `IssuanceRekapPage` | `issuance-rekap-page.tsx:20-23`; guard `rm/rekap.tsx:9` | match |
| `/item/issuance/rm/import` guard `item:rm-issuance:import`; info page; started job keeps the read-only progress panel | `IssuanceImportPage` holds `submittedId`; `readOnly` hides upload, preview, execute; info page only when no job started | `issuance-import-page.tsx:41-46`, `:134-160`; guard `rm/import.tsx:9` | match |
| `/item/issuance/fg*` none | FG branch: every switch tests `type === "rm"` | `issuance-list-page.tsx:21`, `issuance-rekap-page.tsx:21`, `issuance-import-page.tsx:44`, `use.issuance.ts:96,103,120,129`, `use.import.ts:44,47,56,59,92` | match |
| `/item/rm` form and list | see "Item RM form and list" below | – | match |
| `/item/fg` "Ubah Others" stays | `canBulkOthers = type === "fg" \|\| rmIssuanceEnabled` | `item-list-screen.tsx:113-114` | match |
| Role editor scope hidden | see "Role editor" below | – | match |

### Elements — Sidebar

| ui.md row | Component | file:line | Result |
|---|---|---|---|
| Issuance → Raw Material, shown only while the flag is true, key `item:rm-issuance:read` | `perm: PERMISSIONS.item.rmIssuanceRead` and `requiresRmIssuance: true`; the filter drops the entry unless `rmIssuanceEnabled === true`; `use.navigation.ts` passes the flag | `sidebar.config.ts:508-509`, `:743-744`; `use.navigation.ts:22,31` | match |
| Issuance → Finish Goods unchanged | no `requiresRmIssuance`; entry not in the diff | `sidebar.config.ts:500-502` | match |

### Elements — Item RM issuance pages (flag false)

| ui.md row | Component | file:line | Result |
|---|---|---|---|
| Title: page title of the route ("Issuance Raw Material", "Rekap …", "Import …") | `title={ISSUANCE_TITLE.rm}` (`issuance-labels.ts:13`), `Rekap ${…}`, `Import ${…}`; `usePageTitle(title)` and `<h1>{title}</h1>` | `issuance-list-page.tsx:21`, `issuance-rekap-page.tsx:22`, `issuance-import-page.tsx:45`; `rm-issuance-disabled.tsx:10,14-16` | match |
| Info `Alert`, fixed text, no action | `<Alert>` with `AlertTitle` "RM Issuance nonaktif karena FG Forecast aktif." and `AlertDescription` "Kebutuhan RM dihitung dari FG Forecast dan BOM." No button, no table, no toolbar | `rm-issuance-disabled.tsx:17-21` | match |

### Elements — Item RM issuance writes (flag true, then rejected)

| ui.md row | Component | file:line | Result |
|---|---|---|---|
| Panel Catat → Simpan; 409 → toast, flag false, info page; key `item:rm-issuance:write` | `useFormItemIssuance`: `onMutate` reads the session for RM, `onError` calls `fromError` (toast only for the live session, then `disableRmIssuance` and `refreshMeFeatures`). `CatatPanel` calls `save.mutateAsync` | `use.issuance.ts:96,103`; `use.rm-issuance-disabled.ts:76-94`; `catat-panel.tsx:66,137` | match |
| Panel Kunci → Kunci / Buka; same 409 handling; key `item:rm-issuance:lock` | `useActionItemIssuance` lock: same `onMutate` and `onError` | `use.issuance.ts:120,129`; `issuance-lock-panel.tsx:42` | match |
| Import → Pratinjau, Proses; same 409 handling; key `item:rm-issuance:import` | `preview`: `onError` returns after `fromError` (no second toast); `execute`: same | `use.import.ts:44-49`, `:56-61` | match |
| Import progress: `failed_code = RM_ISSUANCE_DISABLED` → "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.", flag false | The status `queryFn` calls `fromWorker` once per import id; the progress section picks the message by `failed_code`, not by the reason text | `use.import.ts:96-100`; `import-progress-section.tsx:55-56`; text `rm-issuance-mode.ts:11` | match |

### Elements — Item RM form and list (flag false)

| ui.md row | Component | file:line | Result |
|---|---|---|---|
| Form checkbox Others not rendered; save sends the loaded `is_others` | `showOthers` gates `CheckboxForm`; form default is the loaded value (`item.is_others ?? false`), create default `false`; `toRmItemRequest` sends `values.is_others` | `rm-item-form-sheet.tsx:69,226`; `rm-item-form.schema.ts:34,55,67` | match, with F1 (Low) for a mid-edit flag change |
| Selection menu "Ubah Others" not rendered for RM; FG unchanged | `canBulkOthers` wraps the menu item inside `selectionMenu={canWrite && !isTrash && …}` | `item-list-screen.tsx:113-114,233-238` | match (O1) |
| Column and filter Others unchanged | not in the diff | `table/columns.tsx:46-53`, `item-filter-dialog.tsx:92-94` | match |

### Elements — Role editor (flag false)

| ui.md row | Component | file:line | Result |
|---|---|---|---|
| Scope of `item:rm-issuance:*` hidden; the save body keeps the role's loaded keys of that prefix; copy source keys of either prefix dropped | `RM_ISSUANCE_KEY_PREFIXES` has both prefixes; `isRmIssuanceKey` and `pinRmIssuanceKeys` use it; `PermissionsDialog` filters scopes whose keys all match; `item-rm-issuance` is its own scope (prefix `item:rm-issuance:`, so the `every` filter hides it); the editor pins the keys in `effectiveSelected` and in the copy and mode-change reducers | `permission-selection.ts:25-41`; `permissions-dialog.tsx:45-52`; `permission-scopes.ts:35`; `use.permission-editor.ts:53,57,141,276` | match (server side: V3) |

### Permission matrix

| ui.md line | Layer | file:line | Result |
|---|---|---|---|
| Holder of `item:rm-issuance:*`, flag true: read, open pages, save/lock/import, see Others (with `item:rm:write`), grant (with `system:role:manage`): allow | route guards unchanged; the flag-true branch renders the unchanged screens; Others checkbox renders; scope visible | `rm/index.tsx:9`, `rm/rekap.tsx:9`, `rm/import.tsx:9`; `rm-item-form-sheet.tsx:226`; `permissions-dialog.tsx:48` | match |
| Holder, flag false: read (API) allow; open pages deny (info page); save/lock/import deny (409); Others deny (hidden); grant deny (hidden, stored grants kept) | info page replaces the screen; no write control renders in it; write hooks handle the 409; Others hidden; scope hidden, keys pinned | `issuance-list-page.tsx:21`; `use.issuance.ts:96-129`; `use.import.ts:44-61`; `rm-item-form-sheet.tsx:226`; `permission-selection.ts:37-42` | match (409 and API read: V1, V3) |
| No `item:rm-issuance:*` key: read deny 403; open pages deny (route guard); save/lock/import deny 403; Others per `item:rm:write`; grant per `system:role:manage` | `requirePermission(context.store, PERMISSIONS.item.rmIssuance*)` runs before the component, so the info page shows only to a user who passes it; Others follows the form and list write gates (unchanged); role editor save follows its own gate (unchanged) | `rm/index.tsx:9`, `rm/rekap.tsx:9`, `rm/import.tsx:9` | match (403: V1) |

The permission keys in all three guards and in the sidebar entry come from `PERMISSIONS` (`@/shared/permissions`). No raw key string is added.

## Checklist (frontend-security-review, sections 1 to 10)

### 1. Authorization (FS01)

Section result: pass, with verify-after-merge item V1.

- No new screen or route. The three RM routes keep `requirePermission` in `beforeLoad` (read, read, import). The info page is not a bypass: it shows only after the guard passes, and it has no data and no action.
- The sidebar entry keeps `perm` and gains `requiresRmIssuance`. The flag is UX only; the backend `requirePerm` is the authority (V1).
- No write control is added or moved. The existing `<Can>` gates of the Catat and Kunci controls are unchanged. They sit inside the screen that the info page replaces.
- No new super-admin logic. The flag is read from `rmIssuanceEnabledAtom`; no inline bypass.
- Hiding is not protection: the 409 rejection comes from the server, and the FE only reacts to it.

### 2. Tokens and session (FS02, FA07)

Section result: pass. The diff does not touch `auth.service.ts`, `auth.guard.ts`, `accessTokenAtom`, or Web Storage. The new hook `use.rm-issuance-disabled.ts` moves #609 code unchanged: it calls `disableRmIssuance` and `refreshMeFeatures` through the store of the caller and binds the reaction to the session that started the request (N6, `isCurrent()`). It writes the flag only from a client hook (`useStore()`), never from server code ([Certain]).

### 3. Transport and auth errors (FS07, FS08, FD03)

Section result: pass.

- No new `fetch`. The new calls use the existing services (`importService.getStatus`, `preview`, `execute`, `issuanceService.save`, `lock`).
- The 409 `RM_ISSUANCE_DISABLED` is not a session event: it does not clear the session or log out. `fromError` returns true only for `status === 409` and that code (`rm-issuance-mode.ts:17`); every other error goes to the old handler (`use.import.ts:47-49,59-61`).
- The status `queryFn` override keeps `retry: false` and the poll interval of the factory (`...statusQuery`). The 401/403/429 stop rule of `statusPollInterval` stays.
- A failed `/api/auth/me` read after the 409 keeps the false value (`use.rm-issuance-disabled.ts:79`, `.catch(() => undefined)`): no silent logout, no loop.

### 4. Env and bundle (FS05)

Section result: pass. No `import.meta.env`, no `VITE_*` value, no `.env.example` change.

### 5. Rendering untrusted content (FS03)

Section result: pass. No `dangerouslySetInnerHTML`, no print builder, no `href` or `src` from user data, no `target="_blank"`, no `eval`. The import `failed_reason` still renders as React text (`import-progress-section.tsx:53-57`); the new branch shows a fixed constant.

### 6. Redirects (FS04)

Section result: pass. No `next` value, no `navigate`, no `window.location` in the diff. The info page has no link.

### 7. Errors (FS06)

Section result: pass. The 409 toast is a fixed Indonesian constant (`RM_ISSUANCE_DISABLED_TOAST`); the import message is a fixed constant. No stack trace, no `console.*`, no token in a log.

### 8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12)

Section result: pass, with F1 (Low), fixed in `9a88bc794`.

- Authority: the flag is display and UX state. The FE sends no mode, no flag, no owner, no status, and no total. The write gate is the server (BR3).
- Idempotency: the item issuance save is an absolute `PUT`. `packages/shared/src/item/` has no `idempotency_key`, so FS10 does not apply. The lock, preview, and execute requests carry no key either. The Catat resend path is unchanged (`catat-panel.tsx`, same body on resend, single flight).
- Uncertain outcome (FS12): `onError` of the save and lock calls `fromError`; a lost answer is not a 409, so the Catat uncertain state (`classifyMutationOutcome`) is untouched.
- N6: a rejection that belongs to a gone session shows no toast and does not turn the flag false (`use.rm-issuance-disabled.ts:89`, `:78`). A 409 of account A cannot disable the flag of account B after a switch.
- URL: no new search param, no personal data.
- Destructive actions: none added.

### 9. Uploads and downloads

Section result: pass. The import upload path and the template download are unchanged. In read-only mode (`readOnly`) the upload section is not rendered, so no new file can start while the mode is off.

### 10. Dependencies

Section result: pass. No `package.json` or lockfile change in the range ([Certain]). `check:audit` is not required and was not run.

## Coverage (owasp.md)

- Idempotency: not found. The item issuance save is an absolute PUT with no `idempotency_key` in its shared schema; a resend keeps the first body (`catat-panel.tsx` single flight). The mode reaction adds no write. FS10 does not apply.
- Race conditions: not found. The mode race (a settings save during an RM write) is server side (`flow.md` → RM item issuance write gate; V1). The FE reacts to the 409 once per request, bound to the session, and re-reads `/api/auth/me` once per rejection. The status handler fires once per import id (`disabledImportId`, `use.import.ts:98`).
- N+1: not found. No call in a loop. The status query adds no extra request except one GET per progress-panel mount (O2). The info page runs no query: the list, rekap, and import hooks mount only in the enabled branch (`issuance-list-page.tsx:21`, `issuance-rekap-page.tsx:21`; the import page keeps its hooks for the read-only progress panel).
- A01 Access control / API1 / API5 / API7: not found in the browser layer. Guards, sidebar `perm`, and the info page match `ui.md`. The server `requirePerm` and the 409 gate: V1, V3.
- A02 Misconfiguration / API8: not found. No header, CSP, or config change. The known gap (no CSP in `apps/web`, FS08) is unchanged.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No token or key change.
- A05 Injection: not found. No HTML sink and no query built from input.
- A06 Insecure design / API6: not found. The FE adds no authority. The server decides the mode. F1 is a Low mismatch with the doc, with no integrity effect.
- A07 Authentication / API2: n/a. No auth flow change. The session-bound reaction (N6) is kept.
- A08 Data integrity: not found. No new client write path. `is_others` is not gated by the API by design (user Q2).
- A09 Logging and alerting: n/a. No logging change.
- A10 Exceptional conditions: not found. Fixed toasts; a failed `/me` read keeps the false value; no stack trace is rendered.
- API3 Object properties: not found. Request bodies come from user input and fixed values (F1 notes `is_others`, a user-editable field).
- API4 Resource consumption: not found. One request per user action; the status poll is the existing 1 s poll that stops at a terminal state.
- API9 Inventory: n/a. No new route.
- API10 Third-party APIs: n/a.

## Checked, no issue

- Authorization: three RM guards unchanged and in `ui.md`; sidebar entry has `perm` and `requiresRmIssuance`; keys come from `PERMISSIONS`; the info page has no action.
- Tokens: no Web Storage, no server-side store write, no change to auth files.
- Integrity: no authority field in a request; the 409 reaction is bound to the starting session (N6); no `idempotency_key` applies.
- Rendering: no HTML sink; fixed constants for the new messages.
- Role editor: both prefixes hidden and pinned on the FE; the server keeps the stored keys (V3).
- Moved #609 code (`rm-issuance-mode.ts`, `use.rm-issuance-disabled.ts`, `rm-issuance-disabled.tsx`): rename and move only; the RM Issuance (Inventory) callers import the new paths and keep their titles ("Pengeluaran RM").

Status: PASS
