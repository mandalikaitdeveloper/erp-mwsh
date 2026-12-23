# Security review: QC Hold texts and inspection form, fe track (T25)

Date: 2026-12-22
Branch: feature/qc-ba-template-fe
Plan: docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md (T25)
Position: FE (self-review, team mode; holder Kujangga). This is a self-review: the cross-family CODE review is still due.
Diff reviewed: `git diff aea05935d..74347c0b7 -- apps/web` (T18 a05bcbec8, T19 c68e1a085, T20 10b3a749c, T21 af06f8bda,
T22 608196d28, T23 fe09de54a, T24 7619454ec, signature fix 74347c0b7). 43 files, 24 source files.

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/penyerahan, apps/web/src/lib/utils/print-report.ts, apps/web/src/components/providers/notification.tsx
Skill: frontend-security-review
Findings: none (no high, medium, or low finding in apps/web). Route-side items are marked "verify after merge" below.
Remediation: none needed
Re-review: not needed, because no finding needed a fix. `bun run check:security -- --base 63743280d7640829f851947529e5c608770386fb
--head HEAD` on c1451580f → `security-quality: PASS (67 changed files, 1 security scope(s))`. The worker shell cannot fetch
`origin/main` (no SSH key), so the base is the merge base with the present `origin/main` (63743280d).
Review fixes: the CODE review round 1 fixes F1 to F5 (a712b9bbd, 9fe675fea, 82170b1b5, 79626b8a3, 86a53c10e) were checked with the same checklist, no finding: no new route, key, request field, or HTML sink; a hidden detail now also hides the texts and the files, and its toasts name no lot.
Review fixes, round 2: the fixes R2-1 to R2-8 (f0e4a7b1c, 9af6befa1, cae2bc7b9) were checked with the same checklist, no finding:
- No new route, key, request field, HTML sink, or package. Each BA print reads `GET /qc/incoming/:slug` in its click through the service
  and `scopedRead`, so a changed account stops the print. A failed read or a Hold that is gone prints nothing.
- FS12: only an unknown text save keeps the print of its Hold off, because it can still commit after the read.
- FS12: a first send behind a hidden detail also shows only the data-free status. The success toasts of the texts and of the upload,
  which now show, name no Hold while the detail is hidden. Tests: the R2-5 cases of `incoming-detail-ba.test.tsx`.
- Observation, no finding: the success toasts of the count and the decision still name the lot while the detail is hidden. The same user
  sent that lot in the same session. The review asked for no change to the count and the decision.
Review fixes, round 3: the fixes R3-1 to R3-3 (2fa627ca6, 9cfaa2ffa) were checked with the same checklist, no finding:
- No new route, key, request field, HTML sink, or package.
- FS01: a 403 or 404 of the detail read of a BA print starts one read of the page detail and marks the lots of Penyerahan for a new read.
  A terminal answer hides the page through its present path, and each attempt stays (FS12). A 503, a photo failure, and a missing Hold
  start no read. Tests: the R3-1 cases of `incoming-detail-ba.test.tsx` and `penyerahan-ready.test.tsx`.
- The detail read of a BA print has no retry, so one click sends one detail request. Test: R3-2 in `use.ba-hold-print.test.tsx`.
- AB7: each refused lot keeps its own notice until its next opening. Round 4 keeps its refused version longer.
Review fixes, round 4: the fixes R4-1 and R4-2 (d496375c3, af98b7852) were checked with the same checklist, no finding:
- No new route, key, request field, HTML sink, or package.
- FS01: a 403 or 404 of the detail read of a BA print marks the cached detail of the same scope as refused at once. It also stops an
  earlier read of the page. The page hides the detail before its own read answers. A later 429 or 503 does not bring the detail back;
  only a successful read does. Each attempt stays (FS12), and the same file opens again without a new send. Tests: the R4-1 cases of
  `incoming-detail-ba.test.tsx`.
- AB7: the highest refused version of each lot stays for the mounted session, apart from the notice. An older list cannot open the upload
  on it, and "Muat Ulang" stays while a shown lot has that version. Tests: the R4-2 cases of `penyerahan-ready.test.tsx` and
  `incoming-detail-ba.test.tsx`.
Review fixes, round 5: the fix R5-1 (689a00ce5) was checked with the same checklist, no finding:
- No new route, key, request field, HTML sink, or package.
- FS01: a 403 or 404 of the detail read of a BA print stops an earlier read of the same detail with an error. A waiting "Laporan" of
  Penyerahan then prints nothing and shows its read error. Before, it printed the cached Incoming. The refusal is set after that error, so
  the page still ends on the 403 or 404. The other callers that wait on this read handle the error: the route loader, the reload of the
  page, and the refresh after a save. Tests: the R5-1 cases of `penyerahan-ready.test.tsx` and the R4-1 cases of
  `incoming-detail-ba.test.tsx`.
Review fixes, branch round 1: the fixes B1, B2, B4, and B5 (ef59a70a2, d3fa29a88, b7a75f240, bb34675ad) were checked with the same
checklist, no finding:
- No new route, key, HTML sink, or package. One new request field: `keeps_opening_version` of the upload.
- AB7 (B1): "Unggah BA" sends `keeps_opening_version` with the version of its opening. The server refuses an upload without it on a Hold with
  texts, so a tab from before this feature cannot lock texts that nobody compared. The field is no authority; the server checks the
  version. Tests: `use.ba-upload.test.tsx` and `attachment.service.test.ts`.
- FS01, FA10 (B2): "Unduh Pemeriksaan Barang Datang" reads the detail in its click with the shared read of "Unduh BA". It has no retry and
  never prints cached data. A 403 or 404 hides the detail. A lot without a form in the fresh detail prints nothing. Tests: the B2 cases of
  `incoming-detail-ba.test.tsx`.
- B4 and B5 change the focus and a fixed message of "Isi Berita Acara". No data and no request changed. Tests: the B4 and B5 cases of
  `hold-action-dialog.test.tsx`.
Integration of `main` (`8037fb5a6`, full inspection), on `8f3c08d29`: the merged code was checked with the same checklist, no finding is
open. This is a self-review of the builder. The file `2026-12-22-qc-full-inspection-main-fe-security.md` keeps the evidence of that feature.
- No new route, key, request field, HTML sink, or package comes from the integration.
- FS12, DS-M07: "Putuskan tanpa hasil" of the count did not wait while a save of the BA texts was unknown. It opened a form and sent
  nothing, so this was no security finding. `8f3c08d29` fixes it. Tests in `incoming-full-inspection-ba.test.tsx` cover both directions:
  the choice, the move, both results, and the Release without a result wait, also with Enter; an unknown one of them hides the texts.
- FS01: each BA print of a Hold that waits for its full inspection reads the detail in its click. No print renders a BA from the
  loaded detail. With a print from the cache, six tests fail.
- FS03 (AB5): the action on the BA is a constant of the client. It takes the place of an empty text in the same escaped line.
- Checks: `test:logic src/test/qc src/test/lib src/test/components` 1651 pass; `test:ui src/test/qc` 1735 pass; `apps/web check` 0 error,
  2 warn; `check-parity --strict` 0 error. Exit 0 each. Not run: the full `test:logic`, the full `test:ui`, and `build`.
- Scan of the integration: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (base `8037fb5a6`)
  → `security-quality: PASS (134 changed files, 2 security scope(s))`, exit 0.
Status: PASS

## Entry points reviewed

Entry points reviewed: 6

| Screen | Component → hook → service | Backend route (api.md) | Keys |
|---|---|---|---|
| Follow-up of a quality Hold and "Dokumen", "Isi Berita Acara" (new) | `LotBaSection` / `LotDocumentsMenu` → `HoldActionDialog` → `useIncomingHoldAction` → `updateDecisionTexts` | `PATCH /qc/incoming/:slug/decisions/:decisionSlug/hold-action` | `qc:incoming:decide` + PO category `read` |
| Follow-up of a quantity Hold and "Dokumen", "Isi Berita Acara" (new) | same → `updateCountTexts` | `PATCH /qc/incoming/:slug/counts/:countSlug/hold-action` | `qc:incoming:count` + PO category `read` and `receive` |
| "Unggah BA" on Incoming and Penyerahan (changed: version of the opening) | `DecisionBaUploadDialog` → `useBaUploadPart` → `attachmentService.upload` | the existing upload route of the signed BA | unchanged |
| Riwayat, changes of the texts (new rows) | `IncomingCountHistory` → `IncomingChangeRow` (read only) | `GET /qc/incoming/:slug` | unchanged route guard |
| BA print, both kinds, on Incoming and Penyerahan (changed) | `useActionBaPrint` → `renderBaHoldPrint`, `renderCountPrint` | `GET /qc/incoming/:slug` (a read in each click) | `qc:incoming:read` + PO category `read` (`useCanPrintLot`) |
| "Unduh Pemeriksaan Barang Datang" (new) | `LotDocumentsMenu` → `useActionInspectionFormPrint` → `renderInspectionFormPrint` | `GET /qc/incoming/:slug` (a read in each click) | `qc:incoming:read` + PO category `read` (`useCanPrintLot`) |

## Checklist

### 1. Authorization (FS01)

- No new route, sidebar entry, or permission key. Every key comes from `PERMISSIONS` or `poPermission`; no raw string.
- The opener of the texts shows only with the keys of api.md for that kind of Hold: `useCanChangeHoldAction`
  (`use.incoming-hold-action.ts`), used by `lot-ba-section.tsx:40,48` and `lot-documents-menu.tsx:46-47`. The gate is `has(...)`, because
  the key depends on the kind of the Hold and on the PO category. Tests: the permission cases of `incoming-decision-hold.test.tsx` and
  `lot-documents-menu.test.tsx`.
- The menu shows no document without `useCanPrintLot` (`lot-documents-menu.tsx:39`). Test: "FS01 without %s there is no print".
- The hidden action of a signed, corrected, or cancelled Hold is a hint only. The server refuses with `QC_HOLD_ACTION_LOCKED` or
  `QC_STATE_INVALID` (AB1).
- Verify after merge: `requirePerm` and the PO category checks of both PATCH routes (AB4), and no text in a log (AB8). The routes are
  not on this branch.
- No super-admin logic added.

### 2. Tokens and session (FS02, FA07)

- No token handling changed. No Web Storage and no cookie use in the added lines.
- The typed texts live in the form and in the page-owned attempt only (`draftOf: () => null`). No draft of them reaches the browser storage.
- A changed account sends nothing more. Test: "FQ08 a changed account sends zero further requests" (online and queued offline).

### 3. Transport and auth errors (FS07, FS08, FD03)

- The one new call goes through a service and `apiFetch` (`incoming-hold-action.service.ts`). No new `fetch`, refresh call, or header.
- The response goes through the shared schema (`parseIncoming`); another shape is an error, not data.
- No change to the 401, 403, or 429 handling. A 429 on a resend keeps the attempt (test).

### 4. Env and bundle (FS05)

- No `VITE_*` value added.

### 5. Rendering untrusted content (FS03)

- No `dangerouslySetInnerHTML`, `eval`, `new Function`, `href`, or `target="_blank"` added.
- Screen: the texts, the "Tersimpan:" lines, and the history rows are React text. Test AB5 (a): `incoming-count-history.test.tsx`.
- Prints: the builders return plain data; only `renderDocumentPrintHtml` writes HTML. It passes titles, labels, cells, block texts, photo
  captions, and signature values through `escapeHtml`. The new signature line escapes the title and the document number.
  `watermark` of the BA is the fixed word "DIBATALKAN" or null.
- Tests: AB5 (a) in `ba-hold-print.test.ts` (four texts); AB5 (b) in `inspection-form-print.test.ts` (a note, a reason, and a test name);
  the signature line in `print-report.test.ts` and `ba-hold-print.test.ts`. Both BA kinds use the same `baForm` and renderer.
- The inspection form does not hold the four BA texts (test, AB5 a).
- Photo `src` stays behind `isPrintableImage` (http or https only). Not changed.

### 6. Redirects (FS04)

- No redirect, `navigate`, or `window.location` added.

### 7. Errors (FS06)

- No `console.*` and no stack in the UI. Refusals show `ApiClientError.message` or a fixed Indonesian text. A failed print shows the
  message of an `ApiClientError` or a generic text.

### 8. Client trust and integrity (FF05, FS09–FS12)

- The request holds the key, the expected lot version, and the four texts. It holds no account, time, revision, status, or quantity; the
  shared schema is strict (S10). `hold` of the command names the endpoint and the toast only. Test: the exact body in
  `incoming-hold-action.service.test.ts`.
- The bound of 2.000 characters in the form is UX only; it is the shared schema of the server. A 422 lands at its field (AC14).
- FS10: one key per opening and payload; a new opening discards the old key. Tests: "FS10 a new opening has a new key" and "a confirmed
  first refusal unlocks the fields, and the corrected request has a new key".
- FS12: a lost answer keeps the key, the version, and the texts read-only; "Kirim Ulang" sends the same request. Only the four codes of
  api.md release a resend (`HOLD_ACTION_POST_REPLAY_CODES`, exact-list test). A failed refresh never shows as a failed save.
- AB3: the save sends the version of the opening. A refresh behind the dialog does not raise it. A stale refusal keeps the typed texts,
  shows the stored ones, and sends nothing by itself.
- AB7: the upload sends the version of its opening; only an own stored file raises it. A `STALE_VERSION` ends the choice of files. Tests:
  `use.ba-upload.test.tsx`, on both pages.
- DS-M07: while a text save is unknown, the count, the decision, the upload, and the delete of a signed file wait, also with Enter.
- Observation, no finding: while the save of the follow-up itself is unknown, "Isi Berita Acara" hides, but "Unggah BA" and "Hapus" in
  that part stay, as before this track. The server checks the lot version of each one, so no write is lost silently.
- FA10: the inspection form prints the server values; the browser calculates no status and no quantity.
- FS11: the paths hold encoded slugs only. No text and no personal data is in a URL or a query key.

### 9. Uploads and downloads

- The file input, the limits, and the service of the signed BA are not changed. The backend limits the size and the type.
- No CSV export added; no new use of `exportToCSV`.

### 10. Dependencies

- No package changed; `check:audit` is not required.

### Coverage (owasp.md)

- Idempotency: not found: checked one key per opening, the kept key and payload of a lost answer (FS10, FS12), and the double submit.
- Race conditions: not found: checked the version of the opening for the texts and the upload (AB3, AB7). The lot lock of the server
  (AB2) is verify after merge.
- N+1: not found: checked the exact call list of the service. One request per save, one per file. Each click on a BA or
  on the inspection form reads the detail once, and a BA reads the photos of its decision in at most one batch. The history and the two
  reports on Incoming use loaded data.
- A01 Access control / API1 / API5 / API7: not found: checked the UI keys against api.md. The backend checks are verify after merge.
  Tenant isolation: n/a (S09). No fetch of a user-supplied URL.
- A02 Misconfiguration / API8: n/a: no configuration change. The known gap FS08 (no CSP in `apps/web`) stays.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token, secret, or cookie change.
- A05 Injection: not found: checked every new print value and screen text, with `<script>` tests.
- A06 Insecure design / API6: not found: checked AB1 to AB8; the server owns the lock, the actor, and the time. The rate limit of the new
  routes is a backend item.
- A07 Authentication / API2: n/a: no login or refresh change.
- A08 Data integrity: not found: checked that a signed or corrected Hold offers no change, and that the history is read only. The activity
  log of the write is verify after merge.
- A09 Logging and alerting: not found: no `console.*`. AB8 is a backend item.
- A10 Exceptional conditions: not found: checked the refusals, the unknown result, the failed refresh, and the failed print.
- API3 Object properties: not found: checked the strict body and the parsed response.
- API4 Resource consumption: not found: checked the bound of 2.000 characters per text; the history has at most 20 rows from the server.
- API9 Inventory: n/a for the web app. The Postman requests are T27.
- API10 Third-party APIs: n/a: no third-party call.

## Track checks (on 74347c0b7)

- `bun run --cwd apps/web test:logic src/test/qc src/test/lib/print-report.test.ts` → exit 0 (66 files, 1156 tests passed).
- `bun run --cwd apps/web test:ui src/test/qc`, three shards → exit 0 each (52 files, 1308 tests passed).
- `bun run --cwd apps/web typecheck` → exit 0.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, `verify-greps: no hit (6a-6i, 2359 added line(s))`.
- Not run in T25: the full `gate`, the full `test:ui`, and `build`.

## Track checks of round 2 (on cae2bc7b9)

- `bun run --cwd apps/web test:logic`, two shards → exit 0 each (531 files, 5517 tests passed).
- `bun run --cwd apps/web test:ui`, four shards → exit 0 each (398 files, 5021 tests passed).
- `bun run --cwd apps/web typecheck`, `check:conventions` (0 error, 3 warn), and `check:arch` → exit 0 each.
- Not run: `build`.

## Track checks of round 3 (on 9cfaa2ffa)

- `bun run --cwd apps/web test:logic src/test/qc src/test/lib src/test/components` → exit 0 (92 files, 1426 tests passed).
- `bun run --cwd apps/web test:ui src/test/qc`, two shards → exit 0 each (53 files, 1385 tests passed).
- `bun run --cwd apps/web typecheck`, `check:conventions` (0 error, 3 warn), and `check:arch` → exit 0 each.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, no hit.
- Not run: the full `test:logic`, the full `test:ui`, and `build`.

## Track checks of round 4 (on af98b7852)

- `bun run --cwd apps/web test:logic src/test/qc src/test/lib src/test/components` → exit 0 (92 files, 1426 tests passed).
- `bun run --cwd apps/web test:ui src/test/qc`, two shards → exit 0 each (53 files, 1393 tests passed).
- `bun run --cwd apps/web typecheck`, `check:conventions` (0 error, 3 warn), and `check:arch` → exit 0 each.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, no hit.
- Not run: the full `test:logic`, the full `test:ui`, and `build`.

## Track checks of round 5 (on 689a00ce5)

- `bun run --cwd apps/web test:logic src/test/qc src/test/lib src/test/components` → exit 0 (92 files, 1426 tests passed).
- `bun run --cwd apps/web test:ui src/test/qc`, two shards → exit 0 each (53 files, 1395 tests passed).
- `bun run --cwd apps/web typecheck`, `check:conventions` (0 error, 3 warn), and `check:arch` → exit 0 each.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, no hit.
- Not run: the full `test:logic`, the full `test:ui`, and `build`.

## Track checks of the branch round 1 (on bb34675ad)

- `bun run --cwd apps/web test:logic src/test/qc src/test/lib src/test/components` → exit 0 (92 files, 1429 tests passed).
- `bun run --cwd apps/web test:ui src/test/qc`, two shards → exit 0 each (54 files, 1434 tests passed).
- `bun run --cwd apps/web check` (conventions 0 error, 3 warn; arch; typecheck) → exit 0.
- `bun scripts/check-parity.ts --strict` → exit 0.
- Not run: the full `test:logic`, the full `test:ui`, and `build`.
