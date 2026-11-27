# Frontend security evidence — item FG Builder (plan 1a, T6)

Skill: frontend-security-review
Scope: apps/web
Plan: docs/plans/2026-11-27-item-fg-builder.md, task T6 (security checkpoint, track fe)
Diff reviewed: ce60f033f..HEAD (apps/web only; tasks T3 7be372a1b, T4 03c343a3e, T5 db907c4ec)
Backend routes checked by hand: apps/api/src/modules/application/item/fg/fg.route.ts (POST :73, PUT /:id :74-80, GET /:id :72)
Checkpoint launch: db2196e70 (Status: FAIL, F-1 open). Continuation launch: fix e907f3839, then this evidence commit.

Findings:
1. F-1 (Medium, FS09 / D12 lost update) — fixed in e907f3839. Was: apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:83 sent `item.version` from the latest prop, while the field values came from the mount-time snapshot (:41). A refetch with a newer version let a save overwrite another user's change without STALE_VERSION. Same pattern in apps/web/src/features/item/rm/components/rm-item-form-dialog.tsx:83. Confidence was [Kemungkinan Besar] from code reading; the fix commit adds RED tests that failed with version 4 before the fix. Evidence for the refetch trigger: `staleTime` 15 min and `refetchOnWindowFocus: false` (apps/web/src/lib/query.ts:7, :15); the detail key is invalidated after a write (apps/web/src/features/item/fg/use.fg.ts:41).
2. F-2 (Low, FS12 lost answer, create path) — accepted as is, with the reason under Remediation. Evidence: `RequestCreateFgItemSchema` has no `idempotency_key` (packages/shared/src/item/item.schema.ts:59). If the create commits but the response is lost, a retry answers SKU_TAKEN and the form shows "SKU sudah dipakai item lain" for a saved item (apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:61-62, :85).

Remediation:
- F-1: fixed in commit e907f3839 "fix(item): plan 1a T6 F-1 edit sends the loaded version".
  - FG Builder (fg-builder-form.tsx): `const [loadedItem] = useState(item)` takes the item and its version once at mount. `save` sends `loadedItem.version` and never reads the prop at submit.
  - RM dialog (rm-item-form-dialog.tsx): same pattern with `loadedItem`. The RM list stores the row at click (rm-item-list.tsx:48), so the live exposure there is lower. The fix applies anyway, as the brief asks.
  - Shared message: `STALE_VERSION_MESSAGE` moved to apps/web/src/features/item/item-messages.ts. Both forms import it. The duplicate constant is removed.
  - Tests (RED first, then GREEN):
    - apps/web/src/test/item/ui/fg-builder.test.tsx, "edit version (D12, F-1)": renders version 3, rerenders with version 4, submits. Expects the update body version 3 and the STALE_VERSION message on a 409. RED: `expected 4 to be 3`.
    - apps/web/src/test/item/rm/rm-item-form-dialog.test.tsx, "sends the version the dialog opened with...": rerenders with version 4, submits. Expects version 3. RED: `expected 4 to be 3`.
    - GREEN: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web test:ui src/test/item`: 7 files, 84 tests passed.
- F-2: accepted as is, Low. Reason: the item create contract has no `idempotency_key` by design (docs/modules/item/api.md). The double click is blocked by `useSingleFlight`. The unique SKU key prevents a duplicate row. No integrity or authorization impact. A real fix needs a shared contract change, which is outside this fe track.
- Checked, no issue:
  - Route guard (apps/web/src/app/(application)/item/fg/builder/index.tsx:9-13): create needs `item:fg:write` (POST /api/app/item/fg, fg.route.ts:73). Edit with `id` needs `item:fg:read` (GET /:id, fg.route.ts:72) and `item:fg:write` (PUT /:id, fg.route.ts:74-80). The keys come from `PERMISSIONS`.
  - UI gates: the Tambah link (fg-item-list.tsx:36-41) uses `<Can perm={fgWrite}>`. The Ubah row action is passed only when `canWrite` is true (item-list-screen.tsx:171, keyed on `fg.write`).
  - Client trust: the create body is built field by field (builder.utils.ts:21-31), so `type` is never sent. The edit body drops `sku` (builder.utils.ts:34-36). The version comes from the server detail response, not from user input. SKU read-only on edit is UX only; the backend enforces BR20.
  - Search param `id`: validated by `ParamItemSchema.shape.id` (z.guid) in builder-search.ts:7-9. An invalid value opens create mode. No redirect uses a user value; the save navigates to the fixed route `/item/fg`.
  - XSS in the Review step: values render as React text (fg-builder-step-review.tsx:19-30). No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `window.location` in the diff. `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: no hit (6a-6i, 6621 added lines).
  - Double submit: `useSingleFlight` wraps `save` (fg-builder-form.tsx), and the Simpan button is disabled while pending. The guard is a ref, so a second click before the next render sends nothing.
  - Error leakage: messages come from `ApiClientError.message` (backend text) or fixed Indonesian strings. No stack, no raw object dump.
  - Storage and env: no `localStorage`, `sessionStorage`, cookies, or `VITE_*` in the diff.
  - Dependencies: none added.

Re-review:
- Web gate on e907f3839: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error, 2 warn in forecast and integration-client files that this change does not touch; arch 4 files, 10 tests passed; tsc; logic 468 files, 4167 tests passed).
- `bun run check:parity`: exit 0, 0 error, 0 warn.
- Scan on the fix commit e907f3839, before this evidence commit: `bun run check:security -- --base ce60f033f --head HEAD` exit 1, output `EVIDENCE Evidence must contain exact Status: PASS` and `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The committed evidence file still said `Status: FAIL` at that point, so this is expected.
- Scan after the evidence commit: recorded in the worker_done report. The file cannot hold it without a third commit, as in docs/reviews/2026-11-27-item-foundation-fe-security.md.
- `bun run check:audit`: not run; no dependency changed.

Section result: PASS

## Re-review after T13–T17

Task: T19, track fe. Skill: frontend-security-review.
Diff reviewed: db907c4ec..e3342ca0c (apps/web, 61 files), including `apps/web/src/components/ui/table/list-report-toolbar.tsx`.
Permission matrix: `docs/modules/item/ui.md` → Permission matrix.
Backend routes checked by hand: `apps/api/src/modules/application/item/fg/fg.route.ts`, `rm/rm.route.ts`, `import/import.route.ts`, `import/import.service.ts`.

Findings:
1. F-1 (Medium, FS09 / D12 lost update) — `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:152-160`; RM twin `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx:135-143`.
   Evidence: `reloadItem` sets only `loadedItem` and the outcome. The form values stay from mount. No `reset(` exists in the FG or RM form code. After STALE_VERSION and Muat Ulang, Simpan sends the old field values with the new version. The PUT then overwrites another user's change in every field this user did not edit. The test `apps/web/src/test/item/ui/fg-save-outcome.test.tsx:233-249` checks only that `reload` was called. Confidence: [Pasti] for the code path, [Kemungkinan Besar] for the impact.
   Proposed fix: after a successful reload, reset the form to the reloaded values (`toFgBuilderFormValues`, `toRmItemFormValues`). Add a RED test: after Muat Ulang, the form shows the reloaded values, and the next PUT sends the new version with those values.
2. F-2 (Low, DS-M07 wording) — `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:103-106`; RM twin `rm-item-form-sheet.tsx:95-98`; text in `apps/web/src/features/item/item-messages.ts:6`.
   Evidence: a resend of an edit that answers STALE_VERSION shows "Data sudah diubah pengguna lain". The first send may have saved the user's own change and moved the version. The text names another user, and the UI cannot prove that. Confidence: [Kemungkinan Besar].
   Proposed fix: on a resend that answers STALE_VERSION, show neutral text, for example "Data sudah berubah. Muat Ulang untuk memeriksa data." Keep the current text for a first-send 409.
3. F-3 (Low, DS-M07 / DS-O05) — `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:72` and `apps/web/src/features/item/use-item-panel-guard.ts:22-26`.
   Evidence: the guard blocks only when `isDirty` is true. An uncertain edit with no changed field is not dirty. The Back button and the tab close then leave the panel with no question, and the uncertain warning is lost. Confidence: [Kemungkinan Besar].
   Proposed fix: pass `dirty: form.formState.isDirty || uncertain` to `useItemPanelGuard`. Add a test for Back with an uncertain edit.
4. F-4 (Low, FS02 / client state across sessions) — `apps/web/src/features/item/item-refresh-notice.tsx:11`; logout in `apps/web/src/features/auth/use.auth.ts:140-145`.
   Evidence: `itemRefreshFailureAtom` holds the SKU and name of a saved item. Logout clears `auth.me` and the personal caches only. A user who signs in again in the same tab, without reload, can see the previous user's SKU in that list. Confidence: [Kemungkinan Besar], not reproduced in a browser.
   Proposed fix: set `itemRefreshFailureAtom` to null in the `finally` block of logout. Add a test for logout and the notice.

Remediation:
- F-1: fixed in commit d969ef4ba. `reloadItem` in fg-builder-form.tsx and rm-item-form-sheet.tsx calls `form.reset` with the reloaded values and the reloaded version. Tests (RED first): "F-1 Muat Ulang resets the form" in apps/web/src/test/item/ui/fg-save-outcome.test.tsx and apps/web/src/test/item/rm/rm-save-outcome.test.tsx.
- F-2: fixed in commit d969ef4ba. A resend that answers STALE_VERSION shows `STALE_RESEND_MESSAGE` (item-messages.ts). A first-send 409 keeps `STALE_VERSION_MESSAGE`. Tests: "F-2 stale text by send" in both files.
- F-3: fixed in commit d969ef4ba. Both forms pass `isDirty || uncertain` to `useItemPanelGuard`. Tests: "F-3 guard while the save outcome is uncertain" in both files; Back is the router `shouldBlockFn`.
- F-4: fixed in commit d969ef4ba. Logout clears `itemRefreshFailureAtom` in its `finally` block (apps/web/src/features/auth/use.auth.ts). Test: apps/web/src/test/auth/use.auth.logout-item-notice.test.tsx. Superseded by the T20 change below; the test file is deleted.
- F-4 (T20, fixed in commit 5d8038cf7): the atom is removed. The list container owns the notice in React state (`useItemRefreshNotice`, apps/web/src/features/item/item-refresh-notice.tsx). Logout unmounts the list, so the notice goes with it. The F-4 lines of use.auth.ts are reverted, which also removes the feature cycle auth → item (FA03, FT07). Tests: apps/web/src/test/item/ui/item-refresh-notice.test.tsx (save path and remount case).

Checked, no issue:
- Authorization, FG Builder panel: create needs `item:fg:write` (`apps/web/src/app/(application)/item/fg/index.tsx:12`). Edit needs `item:fg:read` and `item:fg:write` (`index.tsx:11-12`), also from a URL `panel=edit&id=`. Backend: POST `fg.route.ts:73` (fgWrite), GET `:id` `:72` (fgRead), PUT `:id` `:74-76` (fgWrite).
- Authorization, redirect route: `apps/web/src/app/(application)/item/fg/builder/index.tsx:6-13` has no own guard. Its target `/item/fg` runs the guards above. The `to` value is fixed.
- Authorization, entry points: FG Tambah `<Can>` on fgWrite (`fg-item-list.tsx:46`). Ubah only when `canWrite` (`item-list-screen.tsx:185`). RM Tambah `<Can>` on rmWrite (`rm-item-list.tsx:53`). RM panel has no URL state and opens only from those entry points.
- Authorization, mass edit: entry only when `canWrite && !isTrash` (`item-list-screen.tsx:205-210`). Backend PATCH status and others use fgWrite or rmWrite (`fg.route.ts:28-40`, `rm.route.ts:28-40`).
- Authorization, Sampah: row Pulihkan and Hapus Permanen gated by `canDelete` (`table/row-actions.tsx:72-82`). Backend restore, permanent delete, trash, and clean trash use the delete key (`fg.route.ts:27, 82-89`, `rm.route.ts:27, 82-89`).
- Authorization, Periksa Data: shown only with the read key (`fg-builder-form.tsx:66, 184`; `rm-item-form-sheet.tsx:64, 167`). Backend list GET needs the read key.
- Authorization, import: execute gated by `<Can>` on write (`import-execute-section.tsx:48`). Backend execute uses write (`import.route.ts:28, 38`). Preview and status use read (`import.route.ts:27, 29`).
- Authorization, report: CSV and Cetak gated by `<Can>` on read (`item-list-screen.tsx:212-224`). Backend report POST routes use read (`fg.route.ts:49-62`).
- Open redirect: no redirect or navigate target comes from user input. `panel` and `id` pass `validateFgPanelSearch` (`builder-search.ts:14-21`, z.guid for id).
- Client trust: create body built field by field, no `type` (`builder.utils.ts:20-32`). Update body drops SKU, and version comes from the loaded server row (`builder.utils.ts:34-38`; `rm-item-form.schema.ts:35-38`). Import `mode` is a client choice; backend checks it (`import.service.ts` IMPORT_MODE_MISMATCH).
- XSS: no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `window.location`, or `console.` in the added lines of the diff. Values render as React text. Print uses `renderCanonicalPrintHtml` (`apps/web/src/lib/utils/print-report.ts:21, 49-69`), which escapes every cell.
- Guard: `useItemPanelGuard` covers Batal, Esc, outside click (Sheet `onOpenChange`), history navigation (`useBlocker`), and tab close (`enableBeforeUnload`). Only a confirmed save or "Buang" lifts it.
- Uncertain outcome: no save is claimed before `mutateAsync` resolves (`fg-builder-form.tsx:134-146`). The form is read-only while uncertain (`:200`). Kirim Ulang sends the same payload and version (`:135, 222`). A SKU_TAKEN resend stays uncertain (`:107-109`).
- Error leakage: texts are fixed Indonesian strings or `ApiClientError` text (`item-messages.ts`). Import hides server text for execute (`use.import.ts:18-22`).
- Uploads: `accept=".csv"` and the file name are UX only (`import-upload-section.tsx:32`). Backend limits the size to 5 MiB (`import.controller.ts:18`, `import.route.ts:24, 34`). Execute has a `SET NX` lock (`import.service.ts:194-204`). Preview is scoped to the actor (`import.service.ts`, `readPreview(..., actorEmail)`).
- Double submit: `useSingleFlight` wraps FG save, RM send, and mass-edit apply. Import execute has no client single-flight, but the backend `SET NX` lock is the guard (FS10).
- Storage and env: no `localStorage`, `sessionStorage`, cookie, or `VITE_*` in the added lines.
- Dependencies: none added.

Re-review:
- `bun scripts/check-security-quality.ts --base db907c4ec --head HEAD` (same as `bun run check:security -- --base db907c4ec --head HEAD`), run before this commit: exit 0, output `security-quality: PASS (73 changed files, 1 security scope(s))`.
- The first-pass PASS read the T6 line `Status: PASS`. That line now reads `Section result: PASS`, so the scanner no longer reads it as a verdict.
- Continuation check on fix commit d969ef4ba, before the evidence commit:
  - `bun run --cwd apps/web gate`: exit 0 (conventions 0 error, 2 warn; arch 10 tests passed; tsc; logic 469 files, 4181 tests passed).
  - `bun run --cwd apps/web test:ui src/test/item`: exit 0 (13 files, 174 tests passed).
  - `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, no hit.
  - `bun run check:parity`: exit 0, 0 error, 0 warn.
  - `bun run check:security -- --base db907c4ec --head HEAD`: exit 0, `security-quality: PASS (75 changed files, 1 security scope(s))`.
- Scan after the evidence commit: recorded in the T19 continuation report, because this file cannot hold its own commit's scan.
- T20 re-review on commit 5d8038cf7 (F-4 list-owned notice, DS-M01 toasts):
  - `bun run --cwd apps/web gate`: exit 0 (conventions 0 error, 2 warn; arch 4 files, 10 tests passed; tsc; logic 468 files, 4180 tests passed).
  - `bun run --cwd apps/web test:ui`: exit 0 (312 files, 3089 tests passed).
  - `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: no hit (9628 added lines).
  - `bun run check:parity`: exit 0, 0 error, 0 warn.
  - `bun run check:security -- --base 93903b7bbef237fadd170377a8c28f41cf6ca4a7 --head HEAD`: exit 0, `security-quality: PASS (197 changed files, 2 security scope(s))`.
  - Scan after the evidence commit: recorded in the T20 report.

Section result: FAIL, fixed below

Status: PASS
