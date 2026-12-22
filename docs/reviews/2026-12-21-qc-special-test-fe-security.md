# Security review: QC special test, fe track (T25)

Date: 2026-12-22
Branch: feature/qc-special-test-fe
Plan: docs/plans/2026-12-21-qc-special-test.md (T25)
Position: FE (self-review, team mode; holder Kujangga). This is a self-review: the cross-family CODE review is still due.
Diff reviewed: `git diff ef0f48778..028f855d4 -- apps/web` (T19 fad379706, T20 0758e6e8c, T21 0558720f2, T22 4adaf7c1b,
T23 ebf33f584, F-T23a 0b5c9f3fe, T24 028f855d4). 55 files, 30 source files.

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/issue, apps/web/src/features/qc/sampling-standard, apps/web/src/features/qc/components/qc-reason-dialog.tsx
Skill: frontend-security-review
Findings: none (no high, medium, or low finding in apps/web). Route-side items are marked "verify after merge" below.
Remediation: none needed
Re-review: 2026-12-22, after the fixes of CODE review fe r1 (F1–F10, F12–F17; F11 rejected): `git diff 61d0f151d..ba7641923 -- apps/web`
(11 source files, 8 test files). No new finding. Added lines have no `dangerouslySetInnerHTML`, Web Storage, `console.*`, `eval`,
`window.location`, or `href`. The re-checked items are in sections 1, 5, 7, and 8 (marked "r1"). `bun run check:security -- --base
ed062d6ffcab31fd7ddd37e3079fb702c8ebce69 --head HEAD` on ba7641923 → `security-quality: PASS (96 changed files, 1 security scope(s))`.
Re-review: 2026-12-22, after the fixes of CODE review fe r2 (F11 reopened, F18–F22): `git diff a12d04c9a..41cae595c -- apps/web`
(5 source files, 5 test files). No new finding. Added lines have no `dangerouslySetInnerHTML`, Web Storage, `console.*`, `eval`,
`window.location`, `href`, `import.meta.env`, or `apiFetch`. FS12: a fresh "Balik Pengeluaran" follows the REVERSED status of the
reload, an unknown resend keeps its key and payload, and a stored reversal locks the competing loan writes until its read (F19, F20).
FS10/FD09: the hidden cards of a restored draft and the stored tests of a later check never reach the request body (F11, F18).
`bun run check:security -- --base ed062d6ffcab31fd7ddd37e3079fb702c8ebce69 --head HEAD` on 41cae595c → `security-quality: PASS
(96 changed files, 1 security scope(s))`.
Re-review: 2026-12-22, after the fixes of CODE review fe r3 (F23) and fe r4 (F24, F25): `git diff 548334e84..498f715cb -- apps/web`
(2 source files, 2 test files). No new finding. Added lines have no `dangerouslySetInnerHTML`, Web Storage, `console.*`, `eval`,
`window.location`, `href`, `import.meta.env`, or `apiFetch`. A restored card reads its SPECIAL plan only in the restore and in the
handlers of the tick and "Tampilkan Rencana Terbaru", not in an effect (FT05). Hidden cards read nothing and never hold "Simpan"
(FS10/FD09, F18). FS12: the restore waits while an outcome is uncertain, and the tick is off on the read-only form.
`bun run check:security -- --base ed062d6ffcab31fd7ddd37e3079fb702c8ebce69 --head HEAD` on 498f715cb → `security-quality: PASS
(97 changed files, 1 security scope(s))`.
Re-review: 2026-12-22, after the fix of CODE review fe r5 (F26): `git diff 259389e58..0501f72c5 -- apps/web` (1 source file,
1 test file). No new finding. Added lines have no `dangerouslySetInnerHTML`, Web Storage, `console.*`, `eval`, `window.location`,
`href`, `import.meta.env`, or `apiFetch`. A kept card settles its version against the Default Uji Khusus of the lot that the handler
shows (the restore, the tick, "Tampilkan Rencana Terbaru"), still in handlers only, not in an effect (FT05). The request body is
unchanged: a kept choice still sends its slug, its reason, and the plan key of its own read (FS10/FD09). FS12 is not touched.
`bun run check:security -- --base ed062d6ffcab31fd7ddd37e3079fb702c8ebce69 --head HEAD` on 0501f72c5 → `security-quality: PASS
(97 changed files, 1 security scope(s))`.
Re-review: 2026-12-22, after the FE fixes of the whole-branch CODE review r1 (C1–C5, C8 tests, C11): `git diff 4c82342e1..acb9c1b0a --
apps/web packages/shared` (8 source files, 11 test files, the shared photo cap message). No new finding. Added lines have no
`dangerouslySetInnerHTML`, Web Storage, `console.*`, `eval`, `window.location`, `href`, `import.meta.env`, `apiFetch`, or `fetch`.
FD05: a lot movement and a decision correction invalidate the Goods Issue details by the factory keys (C1). FS12: the page's own detail
still reads through `refreshQueryKeys`, so a failed refresh keeps its notice; the other details only go stale. FF05/FD09: the sample
bound (C2) and the payload size (C5) are UX checks; the API checks both again. C5 runs before `command.submit`, so no key is taken and
a resend sends the same body. C3 keeps the copy on the line it was picked for; no file name becomes a path. C4 renders stored test names
as React text and sends nothing new. `bun run check:security -- --base ed062d6ffcab31fd7ddd37e3079fb702c8ebce69 --head HEAD` on
acb9c1b0a → `security-quality: PASS (160 changed files, 2 security scope(s))`.
Status: PASS

## Entry points reviewed

Entry points reviewed: 7

| Screen | Component → hook → service | Backend route (api.md) | Keys |
|---|---|---|---|
| Version page, "Jadikan Default Uji Khusus" (new) | `SamplingStandardActions` / `SpecialDefaultConfirm` → `useActionSamplingStandardSetSpecialDefault` → `setSpecialDefault` | `POST /qc/sampling-standard/:slug/set-special-default` | `qc:sampling-standard:publish` (`<Can perm={publish}>`, `has(writeKey(...))`) |
| Version page, "Arsipkan" (changed) | same page → `useActionSamplingStandardArchive` → `archive` | `POST /qc/sampling-standard/:slug/archive` | `qc:sampling-standard:publish` (unchanged) |
| Sampling standard list (pill) | `sampling-standard-list-table.tsx` (read only) | `GET /qc/sampling-standard` | `qc:sampling-standard:read` (unchanged route guard) |
| Cek Kualitas, special test cards (new) | `SpecialTestSection` → `useIncomingDecisionForm` → `useIncomingDecide` → `decide` | `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category; a chosen version also `qc:incoming:sampling-choose` |
| Cek Kualitas, "Ubah Standar" of a card (new) | `SpecialTestCard` → `useIncomingSamplingPlans(..., "SPECIAL")` → `samplingPlans(..., purpose)` | `GET /qc/incoming/:slug/sampling-plans?standard&purpose` | `qc:incoming:sampling-choose` + `qc:sampling-standard:read` (`canChoose`, `incoming-decision-dialog.tsx:66`) |
| Riwayat, Hold follow-up, BA print, Laporan Kualitas (changed) | `incoming-decision-history.tsx`, `decision-hold-panel.tsx`, `ba-hold-print.ts`, `quality-report-print.ts` | `GET /qc/incoming/:slug`, `GET .../defect-photos` | `qc:incoming:read` + PO category (unchanged) |
| Goods Issue detail "Balik Pengeluaran", list mark (changed) | `IssueDetailView` → `QCReasonDialog` (recovery) → `useIssueReverseCommand` → `issueService.reverse(..., isCurrent)` | `POST /qc/issue/:slug/reverse` | `qc:issue:reverse` (`has(PERMISSIONS.qc.issueReverse)`, unchanged) |

## Checklist

### 1. Authorization (FS01)

- No new route, sidebar entry, or permission key. Every key comes from `PERMISSIONS`; no raw string.
- "Jadikan Default Uji Khusus" sits inside `<Can perm={publish}>`; its confirm renders only with `has(writeKey("set-special-default"))`
  (`sampling-standard-page.tsx:309`), the key of api.md. UI test: action hidden without `qc:sampling-standard:publish` (T20).
- "Ubah Standar" of a card shows only with `canChoose` (`special-test-card.tsx:157`). Without `canChoose` the card reads no SPECIAL
  plan (`useIncomingSamplingPlans(..., canChoose, "SPECIAL")`), and a restored draft drops its chosen slugs before the reads
  (`use.incoming-decision-form.ts:205-208`), so a user without the key never sends `sampling_standard_slug` (AC16, AB3 is the 403).
  r1: the restore keeps a chosen slug and reason only with `canChoose` (F3); the reads per card do not change this.
- "Balik Pengeluaran" keeps `has(PERMISSIONS.qc.issueReverse)`. `reversal_blocked === "LOT_DECIDED"` only disables the button; the
  server refuses with `QC_SPECIAL_SAMPLE_LOT_DECIDED` under the lot lock (BR23).
- Verify after merge: `requirePerm` and the extra `qc:incoming:sampling-choose` check on the be routes (api.md rows 11, 15, 16, 19).
- No super-admin logic added.

### 2. Tokens and session (FS02, FA07)

- No token handling changed. No new `localStorage`, `sessionStorage`, or cookie use (verify-greps 6a-6i: no hit).
- The Cek Kualitas draft goes through the existing `useQCDraft` → `@/lib/draft-store`, one key per account, form, and lot
  (`qcDraftKey`). The new fields are test names, reasons, numbers, and photo selections; no token, no personal data.
- The SPECIAL plan reads use `useAuthScope` and `scopedRead`, so a session change retires them with the scoped detail key.

### 3. Transport and auth errors (FS07, FS08, FD03)

- Every new call goes through a service and `apiFetch` (FA02): `setSpecialDefault`, `samplingPlans(..., purpose)`, `reverse(..., isCurrent)`.
- No new `fetch`, no refresh call, and no change to the 401, 403, or 429 handling.

### 4. Env and bundle (FS05)

- No `VITE_*` value added.

### 5. Rendering untrusted content (FS03)

- No `dangerouslySetInnerHTML`, `eval`, `new Function`, `href`, or `target="_blank"` added.
- BA print (`ba-hold-print.ts`): the special test name, the version name, the reasons, and the photo captions go into section titles,
  rows, and captions. `renderDocumentPrintHtml` escapes each of them (`print-report.ts:413-421`, `:373-377`). Test:
  `ba-hold-print.test.ts` → "FS03 escapes the name of a special test" (`&lt;img src=x onerror=alert(1)&gt;`).
- Laporan Kualitas (`quality-report-print.ts`): the rows of "Uji khusus" and the source "Uji khusus <nama>" are table cells, escaped by the
  same `table()` helper. Test: `quality-report-print.test.ts` → "AB9 the second table escapes its title and text". r1 (F12): a replaced
  check now adds rows; they use the same cells and helper.
- r1 (F4, F13): a Balik refusal with the dialog closed and a photo-limit message on a special test line render
  `ApiClientError.message` as React text (`QCFormError`, `decision-defect-lines.tsx`), not as HTML.
- Photo `src` in the BA stays behind `isPrintableImage` (http or https only) and `isSafeFileUrl` in the service.

### 6. Redirects (FS04)

- No redirect, `navigate` with a user value, or `window.location` added.

### 7. Errors (FS06)

- No `console.*` and no stack in the UI. Refusals show `ApiClientError.message` through `showQCApiError` or a fixed Indonesian text
  (`standardNotice.isSpecialDefault`, the `DESTRUCTIVE_REFUSALS` texts).

### 8. Client trust and integrity (FF05, FS09–FS12)

- No quantity from the client (AB1). `toSpecialTest` (`incoming-decision-forms.ts:368-382`) sends `name`, `destructive`,
  `sampling_plan_key`, `total_issue_qty` (the defect count), the optional chosen version and reason, and the defect lines. It never
  sends the destroyed units or a Goods Issue line: the server posts n unit of the plan. The form schema extends the strict shared
  `QCSpecialTestFieldsSchema`, so an extra quantity field fails the parse. Tests: `incoming-decision-form.schema.test.ts` → "the card
  schema extends the shared item … (AB1)" and "AB1 the request sends each card without a quantity or a Goods Issue line".
- `sampling_plan_key` of a card is the plan that the card showed, not an authority: the server rebuilds the plan and answers 409 on a
  difference (AC10, AB7; verify after merge).
- `special_test_blockers`, `full_inspection`, and `reversal_blocked` drive only hints and disabled controls; the server checks each
  again under the lot lock (BR12, BR23). The decision hook adds their codes as post-replay codes, so a refusal after a lost answer
  resolves the attempt (`use.incoming-decide.ts:24`).
- `isCurrent` on the moved reversal (special-test N9). `useIssueReverseCommand` is a page-owned `useQCCommand`
  (`use.issue.ts:86-98`). It passes `isCurrent` to `issueService.reverse`, which then calls `apiFetch` with
  `throwOnUnknownOutcome: true` (`issue.service.ts:20-21,58-60`). A lost answer keeps the key, the reason, and the body. The reason
  dialog shows the kept reason read-only with "Kirim Ulang" (`qc-reason-dialog.tsx:69-106,127-158`). Only the four N9 codes unlock
  the form after a replay. An identity change sends nothing more. Tests: `use.issue.test.tsx` → the N9 codes, 429, generic 422, and
  `IDEMPOTENCY_CONFLICT` stay uncertain, "an identity change sends nothing more" (`:254`); `issue-detail.test.tsx` and
  `qc-reason-dialog.test.tsx` → read-only kept reason, no reset on reopen, close during a pending send keeps the attempt.
- While the reversal is uncertain or in flight, the other writes of the document wait (`issue-detail.tsx:44-45`: `locked` covers
  `isSaving` too, and Catat Pengembalian waits for a pending reversal; r1 F5).
- r1 (F8): the reason dialog renews its `idempotency_key` on a fresh open only when no attempt is kept and none is saving
  (`qc-reason-dialog.tsx:84`). A kept attempt keeps its key and body (FS10, FS12).
- r1 (F5, F6): a late answer of an older dialog session cannot close the new one (`startRequest()` → `isCurrent()`). A fresh send waits
  while the lot is decided or a reversal is saved; the button shows the reason (DS-O04). The server guard stays the authority (BR23).
  The old `useIssueReverse` (key per payload) is gone; no caller is left.
- "Jadikan Default Uji Khusus" uses the existing `useStandardTransition` outcome layer with the page slot: one key per attempt, the
  post-replay codes of `set-default` (`use.sampling-standard.ts:45`), and `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT` added to archive.
  The first mark asks through `ConfirmDialog` with the version shown at the click (AC45, L461).
- "Keluarkan uji khusus" asks through `ConfirmDialog` (DS-W01). It removes form entries only; no request.
- No personal data in a URL or a query key: the SPECIAL read adds `purpose` (enum) and the version slug to the search params and the key.

### 9. Uploads and downloads

- The photos of a special test use the existing photo picker and `file_position` mapping; the request numbers the files in order
  (visual lines, then each card). The backend limits count, size, and type (BR10: 5 per test; verify after merge).
- No CSV export added; no new use of `exportToCSV`.

### 10. Dependencies

- No package changed; `check:audit` is not required.

## Coverage (owasp.md)

- Access control: existing keys; the publish action, the version choice of a card, and "Balik" are gated in the UI and tested; the
  backend `requirePerm` is the boundary (verify after merge).
- Injection / XSS: every new print value escaped (tests above); no HTML rendering in components.
- Idempotency: the decision, the special default, and the reversal each keep one `idempotency_key` per attempt through the outcome
  layer; a resend reuses key and body (FS10, FS12). A disabled button is not the guard.
- Race conditions: the lost-answer path keeps the form read-only until a definite answer (FS12); the lot lock on the server decides the
  blockers and the reversal guard.
- N+1: no API call per row. The SPECIAL reads run once per distinct chosen version (at most 3 cards, deduped by `Set`). The BA photo
  links stay one call per photo (the accepted finding of `2026-12-19-qc-print-form-templates-fe-security.md`); with special tests a BA
  holds at most 5 + 3 × 5 = 20 photos, inside the accepted bound of 30.
- Sensitive data: no token, no personal data in URLs, query keys, or drafts.

## Track checks (before the commit of this evidence)

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (logic: 520 files, 5253 tests passed).
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, `verify-greps: no hit (6a-6i, 3339 added line(s))`.
- `bun run check:parity` → exit 0, `0 error, 0 warn`.
- `test:ui` not run: no component test changed in T25.

## Track checks after the fe r1 fixes (on ba7641923)

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (logic: 520 files, 5257 tests passed; 3 advisory warns in untouched files).
- `bun run --cwd apps/web test:ui src/test/qc` → exit 1: only the known AC35 load flake of `incoming-final-dialog.test.tsx`
  failed (1104 of 1105 passed). Rerun of that file alone → exit 0, 28 passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, `verify-greps: no hit (6a-6i, 3845 added line(s))`.
- `bun run check:parity` → exit 0, `0 error, 0 warn`.
