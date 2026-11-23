# Frontend security evidence — QC count and decision UX

Skill: frontend-security-review
Scope: apps/web/src/features/qc/incoming, apps/web/src/app/(application)/qc/incoming; Change 2 initial review d891e10bb..c19dad600; CODE r1 fix based on 5753bb4a4 (prior Change 1 review retained below)

Entry points reviewed:

- Incoming route → detail → Hitung Kuantitas button → count dialog → `useIncomingCount` → `incoming.service.ts` → planned POST `/qc/incoming/:slug/counts`.
- Incoming route → detail → count history Koreksi → Koreksi Hitung dialog → `useIncomingCorrectCount` → `incoming.service.ts` → POST `/qc/incoming/:slug/corrections` with one replacement row.
- Incoming route → detail → receipt or decision history Koreksi → reason dialog → `useIncomingCorrect` → `incoming.service.ts` → POST `/qc/incoming/:slug/corrections`.
- Incoming route → detail → Keputusan Kualitas button → decision dialog → `useIncomingDecide` → `incoming.service.ts` → planned POST `/qc/incoming/:slug/decisions`.
- Incoming, Issue, and Handover detail → `AttachmentList` → `AttachmentPreviewDialog` or row Unduh → `useAttachmentDownload` → `attachment.service.ts` → planned GET `/qc/attachment/:owner_type/:owner_slug/:attachment_slug/download`.
- Attachment Hapus → `AttachmentDeleteDialog` → `useAttachmentDelete` → `attachment.service.ts` → existing DELETE route.

Findings: 0 high, 0 medium; Change 2 CODE review r1 findings F1–F6 fixed; Change 1: 3 low (1 accepted, 2 fixed); pre-existing bun audit advisories

### Findings

1. **Low, accepted as pre-existing — `attachment-list.tsx:45-60`, Issue and Handover detail callers:190,205 (FS01, AC23).** Issue and Handover omit `canDownload`, so it defaults to `true`. The UI can show Lihat and Unduh without every related PO category read key. The API still rejects those requests with 403, so this is an authorization UI mismatch without data exposure. This behavior predates this branch. The Issue and Handover response DTOs carry no PO category, and this plan does not change their contract. The orchestrator accepted this gap as out of scope.
   Proposed fix: Add PO category grants to the owner response or another approved permission source. Then pass the aggregate category-read result to `AttachmentList` and test both owner types.

2. **Low, fixed — `attachment-preview-dialog.tsx:63-69` (FS06).** Preview Unduh did not report a 403 through the shared error state. The user could not see why the download failed.
   Fix: Set `errorAtom` from the mutation error. Add coverage for a 403 on preview and download.

3. **Low, fixed — `use.incoming.ts:76-92` (FS10).** Count and decision mutation fingerprints did not include the dialog session. Reopening after an unsuccessful request with the same payload reused its previous key.
   Fix: Generate a UUID for each open session. Include it only in the local fingerprint, never in the service body. Retries within a session keep the key; changed payloads, new sessions, and successful actions get new keys.

4. `bun audit` reports 16 advisories: 8 high, 7 moderate, and 1 low. The orchestrator confirmed the base worktree reports the same count and the same 8 packages. Neither new Radix package is listed. This is pre-existing on the base, was not introduced by this change, and is out of scope.

### Checklist results

1. **Authorization (FS01):** Incoming route guard and sidebar use `qc:incoming:read`. Hitung Kuantitas and Koreksi Hitung require `qc:incoming:count` and PO category receive. Koreksi Hitung does not require `qc:incoming:correct`. RECEIVE correction requires `qc:incoming:correct` and category reverse; DECISION correction requires `qc:incoming:correct`. Keputusan Kualitas requires `qc:incoming:decide` and PO category read. Incoming Lihat and Unduh require PO category read; `canDelete` also requires `qc:incoming:create` and category read. Aksi lainnya and Hapus are under `<Can allOf>` with those delete keys. Issue and Handover route guards use their owner read keys; their category-read UI gap is finding 1. Planned backend permission keys match `docs/modules/qc/count-decision-ux/api.md`; verify actual backend routes after the BE merge.
2. **Tokens and session (FS02, FA07):** No auth, token, or persistence code changed. The feature adds no Web Storage, cookies, server-side Jotai writes, or token data in URLs or query keys.
3. **Transport and auth errors (FS07, FS08, FD03):** Changed requests use feature services and `apiFetch`. No custom authorization fetch, refresh loop, cookie-only API authentication, or auth error handling changed. Existing query retry rules remain unchanged.
4. **Environment and bundle (FS05):** No `VITE_*` values or server-only environment access were added.
5. **Untrusted rendering (FS03):** Attachment title, original name, document label, and iframe title render as React text and attributes. No HTML injection, eval, or string timer was added. Image and PDF URLs come from the parsed download response and must use HTTPS, or HTTP on an HTTP page. The PDF URL is an S3 presigned URL. The browser's same-origin policy isolates the cross-origin frame from the app DOM.
6. **Redirects (FS04):** No app redirect, search-parameter redirect, or `window.location.assign` was added. Preview uses `window.open` only for the signed URL, with `noopener,noreferrer`. Download assigns the signed URL to a hidden iframe and removes the iframe after 60 seconds. The signed URL is not added to app route state or query history.
7. **Errors (FS06):** Lihat failures show the generic retry state. Row Unduh failures and preview Unduh failures use `errorAtom` and `ErrorToastProvider`. Error handlers expose API messages only; they do not render stacks or log response bodies.
8. **Client trust and integrity (FF05, FS09, FS10, FS11):** Count requests send selected lot slugs, versions, choices mapped to `matches_sj` or `actual_qty`, and user reasons. They do not send a reference total. Decision requests send only checked lots and editable quantities, reasons, and notes. The plan requires the server to recompute references and validate reasons; verify those route checks after merge. Count and decision keys are UUIDs scoped to one dialog open. Retries within that session retain the key; changed payloads, new sessions, and successful actions get new keys. The session id stays out of the request body. `syncRows` removes lots after 409 reloads, so retries omit counted lots. No personal data or signed URL enters app navigation, query keys, logs, or persistent storage. The preview URL exists only in component memory while open. Requests occur per user action, not once per row.
9. **Uploads and downloads:** Upload remains a multipart service request; the backend owns file limits and type checks. Client filenames are rendered as text and never used as storage paths. Download URLs are schema-parsed and protocol-checked before use. PDFs use an iframe, images use an `img`, new-tab opening uses `noopener,noreferrer`, and download uses a hidden iframe. No browser CSV export was added.
10. **Dependencies:** The two pinned Radix controls do not duplicate an existing UI package. `bun audit` matches the base worktree and found no advisory for either new package.

Remediation: Change 2 BR15 UI permission gates are fixed in `914545d20`; their permission arrays are typed in `c19dad600`. Finding 1 is accepted as pre-existing and out of scope because the current Issue and Handover DTOs lack PO category data. Finding 2 is fixed in commit `465e8b7f0`; Incoming readers with category read but without create permission now see direct Unduh. Finding 3 is fixed in commit `e215facbb`; both dialogs now scope mutation fingerprints to their open session. CODE review r1 findings L-F1–L-F4, D-F1–D-F7, and A-F1–A-F5 are fixed in this continuation commit.

Re-review:

- RED: `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts` failed 3 tests: independent negative/reason messages, shared final-quantity helper, and negative REJECT clamping. GREEN: the same command passed, 24 tests.
- RED: `bun run --cwd apps/web test:ui src/test/components/ui/toggle-group.test.tsx` failed the new wrapping/size spacing test because the group kept fixed height and overrode size spacing. GREEN: the same command passed, 2 tests.
- RED: focused Incoming dialog tests initially failed 6 assertions, including missing one-lot references, remaining HOLD for an unchecked lot, and untouched GOOD after reload. GREEN: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx src/test/qc/incoming/incoming-decision-dialog.test.tsx src/test/qc/incoming/incoming-detail.test.tsx` — exit 0; 3 files and 22 tests passed.
- RED: initial attachment preview tests failed on missing title/type presentation, retry/download mutation overlap, and same-tab anchor expectations; the interrupted run also reported jsdom navigation. GREEN: `bun run --cwd apps/web test:ui src/test/qc/attachment/attachment-dialogs.test.tsx` — exit 0; 41 tests passed; `bun run --cwd apps/web test:ui src/test/qc/attachment/attachment-preview-dialog.test.tsx` — exit 0; 6 tests passed. Coverage includes row Lihat, both Unduh paths and 403 errors, disabled pending actions, conditional type label, and hidden iframe creation/removal.
- `bun run --cwd apps/web test:logic src/test/qc/incoming/use.incoming.test.tsx` — exit 0; 16 tests passed, including Count and Decide retry reuse, payload/session changes, post-success keys, and request body checks.
- First final gate attempt — exit 1, type errors in newly added tests only. Fixed missing lot slugs and narrowed the hook test invocation; no production behavior changed for this correction.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0; 3,637 logic tests passed; typecheck and 10 arch tests passed; conventions had 0 errors and 2 existing warnings.
- `bun run --cwd apps/web test:ui src/test/qc src/test/components/ui/toggle-group.test.tsx` — exit 0; 14 files and 103 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0; no hits across 1,384 added lines.
- `bun run check:parity` — exit 0; 0 errors and 0 warnings.
- Change 2 CODE review r2: the revealed over-receipt reason stays included in retry requests in both count dialogs. The shared visibility rule drives rendering and request mapping; no FE security finding remains.
- RED: `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts --reporter=dot` — exit 1; the revealed-field reason was missing from the mapped request. GREEN: same command — exit 0; 38 tests.
- RED: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx src/test/qc/incoming/incoming-detail.test.tsx --reporter=dot` — exit 1; both retries omitted the typed reason. GREEN: same command — exit 0; 2 files and 35 tests.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0; 413 files, 3,649 logic tests, 10 arch tests and typecheck passed; 0 convention errors and 2 existing warnings. The first attempt exited 2 on unused variables in changed files; fixed before this passing run.
- `bun run --cwd apps/web test:ui src/test/qc` — exit 0; 13 files and 125 tests.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0; no hits across 2,306 added lines.
- Integrated branch `feature/qc-count-decision-ux` at `60c793eb5`: `bun run check:security -- --base 5aa776b0cb7814d6fce187f8b221e71d398e6f4d --head HEAD` → `security-quality: PASS (76 changed files, 2 security scope(s))`.
- RED: `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts` — 3 new `isCountableLot` cases failed because the helper was absent. GREEN: exit 0; 27 tests passed.
- RED: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx src/test/qc/incoming/incoming-detail.test.tsx` — both RECEIVE-correction cases failed. GREEN: exit 0; 2 files and 19 tests passed.
- RED: `bun run --cwd apps/web test:ui src/test/qc/attachment/attachment-dialogs.test.tsx` — direct Unduh was missing when `<Can>` denied the delete menu. GREEN: exit 0; 42 tests passed.
- RED: `bun run --cwd apps/web test:ui src/test/qc/attachment/attachment-preview-dialog.test.tsx` — fresh URL and failure cleanup tests failed; the initial run also exposed un-restored popup spies in other cases. GREEN: exit 0; 8 tests passed after restoring spies after each test.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0; conventions had 0 errors and 2 existing warnings, 10 arch tests passed, typecheck passed, and 3,640 logic tests passed.
- `bun run --cwd apps/web test:ui src/test/qc src/test/components/ui/toggle-group.test.tsx` — exit 0; 14 files and 108 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0; no hits across 1,548 added lines.
- `bun run check:parity` — exit 0; 0 errors and 0 warnings.
- RED: `bun run --cwd apps/web test:ui src/test/qc/attachment/attachment-preview-dialog.test.tsx` failed because a 403 left `errorAtom.message` empty. GREEN: the same command passed, 4 tests.
- RED: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-detail.test.tsx` failed because a category reader without create permission had no Unduh action. GREEN: the same command passed, 8 tests.
- RED: `bun run --cwd apps/web test:logic src/test/qc/incoming/use.incoming.test.tsx` failed because a reopened count dialog reused its previous idempotency key. GREEN: the same command passed, 14 tests.
- `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx src/test/qc/incoming/incoming-decision-dialog.test.tsx src/test/qc/qc-dialog-session.test.tsx` — exit 0; 3 files and 8 tests passed.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0; 3,633 logic tests passed; typecheck and arch checks passed; conventions had 0 errors and 2 existing warnings.
- `bun run --cwd apps/web test:ui src/test/qc src/test/components/ui/toggle-group.test.tsx` — exit 0; 14 files and 84 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0; no hits (1,083 added lines checked).
- `bun run check:parity` — exit 0; 0 errors and 0 warnings.

- Change 2 review range `d891e10bb..c19dad600`: no FE security findings remain. Count correction keys match BR15. No Web Storage, token, owner, total, or personal data authority was added.
- RED: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-detail.test.tsx` — 3 cases failed before BR15 gate changes. GREEN: the same command passed; 18 tests.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0; 3,646 logic tests, 10 arch tests, typecheck; 0 errors and 2 existing convention warnings.
- `bun run --cwd apps/web test:ui src/test/qc` — exit 0; 13 files, 117 tests.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0; no hits across 2,044 added lines.
- `bun run check:parity` — exit 0; 0 errors and 0 warnings.
- API route permission in base `d891e10bb` still uses `qc:incoming:correct`; verify its BR15 handling after the BE merge. The BE track owns that route.

- Change 2 CODE review r1: F1–F6 are fixed. Koreksi Hitung uses the source count's pre-count quantity as its bound, reveals over-receipt errors, and resolves count data from the current Incoming by source and lot slugs.
- RED: `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts` — exit 1; the new bound and shared-reference helper tests failed before implementation. GREEN: same command — exit 0; 37 tests.
- RED: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx src/test/qc/incoming/incoming-detail.test.tsx --reporter=dot` — exit 1; hidden-field 422, pre-count bound, and 409 retry-version cases failed before implementation. GREEN: `bun run --cwd apps/web test:ui src/test/qc` — exit 0; 13 files, 125 tests, including the retry-version and reversed-source cases.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0; 413 files, 3,648 logic tests, 10 arch tests, typecheck passed; 0 convention errors and 2 existing warnings. The first attempt exited 2 on type errors in changed files; fixed before this passing run.
- `bun run --cwd apps/web test:ui src/test/qc` — exit 0; 13 files, 125 tests.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0; no hits across 2,226 added lines.
- `bun run check:parity` — exit 0; 0 errors and 0 warnings.

- T34 RED: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-lots.test.tsx` — exit 1; corrections displayed raw enum values.
- T34 AC32 baseline: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx` — exit 0; existing excess and server-revealed retry behavior passed.
- T34 added B1/B2 and last-lot retry coverage. The count dialog test passed with 11 tests.
- T34 GREEN: `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-lots.test.tsx` — exit 0; 4 tests passed with Indonesian correction labels.
- T34 re-review: only labels and count-dialog coverage changed. No authorization, transport, or sensitive data handling changed.

Status: PASS

## Change 3 — Purchase tracking

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/tracking, apps/web/src/app/(application)/purchase/tracking
Findings: none

Entry points reviewed:

- Tracking detail → `Tambah Pengiriman` → `TrackingShipmentSheet` → `useFormTrackingShipment` → tracking service → `POST /:poSlug/shipments`.
- Shipment edit → `TrackingShipmentSheet` → `useFormTrackingShipment` → tracking service → `PATCH /:poSlug/shipments/:shipmentSlug`.
- Both mutation routes require tracking read and write permissions. The API also checks PO category scope.
- The frontend keeps `Can`, capability mode and PO state checks. The create action also requires an item with `shippable_qty > 0`.

### Review results

- **Authorization (FS01):** The change retains the existing `TRACKING_WRITE` gate and API permissions. It adds no route, permission, or sidebar entry.
- **Transport and errors (FS06, FS07, FF06):** Mutations still use the feature service and `apiFetch`. A 422 `items.<n>.quantity` detail maps to the submitted item's quantity field.
- **Client trust (FF05, FS09):** The form does not reject quantities from the hint. It submits them and displays the server validation detail. `shippable_qty` remains display data.
- **Sensitive data and rendering (FS02, FS03, FS04, FS05, FS11):** The change adds no token, storage, environment, redirect, HTML, or personal-data handling.
- **Dependencies and request volume:** No dependency changed. The new quantity is read from the detail response; no per-row API calls were added.
- The BE track owns BR31 enforcement in T36. This FE track relies on the server to reject a quantity above the shippable amount.

Remediation: not needed
Re-review:

- T38 RED: `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-form.test.ts` — exit 1; four new expectations failed before the helper and create-request changes.
- T38 GREEN: the same logic command — exit 0; 47 tests passed.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0; conventions, 10 arch tests, typecheck, and 3,646 logic tests passed. Conventions reported 2 existing warnings.
- `bun run --cwd apps/web test:ui src/test/purchase/tracking/` — exit 0; 7 files and 223 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0; no hits.
- `bun run check:parity` — exit 0; 0 errors and 0 warnings.
- `git diff --check` — exit 0.
- The API build passed before T38. `check:security` was not run, as directed.

Status: PASS

Final branch check (orchestrator verify on `a2d6a9bd7`, code `9ed43035b`): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → `security-quality: PASS (119 changed files, 2 security scope(s))`; full suite green (API 7,483 pass, migration 342 pass and 3 skip, web logic 3,653 and UI 2,670 pass, build, parity strict); `bun audit` 16 advisories, identical to origin/main (pre-existing).

Final branch check after the follow-ups (merge of origin/main, FU2 dependencies, FU4 test fix; orchestrator verify on `c41f84a73`, code `a9d6a41ad`): `security-quality: PASS (126 changed files, 2 security scope(s))`; API 7,500 pass, migration 342 pass and 3 skip, web logic 3,677 and UI 2,715 pass, build, parity strict; `bun audit` 11 advisories accepted (archunit-only minimatch and brace-expansion; csv-parse 6.2.1, columns path unused in production).
