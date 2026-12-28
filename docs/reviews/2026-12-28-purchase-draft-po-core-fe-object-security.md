# Frontend Security Review — purchase-draft-po-core, track fe-object (T41–T44)

Scope: 1cec274f52..HEAD — apps/web/src/features/purchase/po (components/form, po-form-page, po-detail*, po-lines-table, po-history-section, po-timeline, po-print, po-wizard-search, po.service, use.po), apps/web/src/app/(application)/purchase/po/new, apps/web/src/app/(application)/purchase/po/$slug/edit
Skill: frontend-security-review
Findings:
1. `apps/web/src/features/purchase/po/components/form/po-editor.tsx:256` (`onSubmitApproval`, catch block) with `po.service.ts` (`submitPurchaseOrder` sets `throwOnUnknownOutcome`) — FS12, FS06 (severity: low). A lost answer of the
   submit throws `ApiOutcomeUnknownError`. The catch block took it as an ordinary `Error` and showed `error.message` in the error toast:
   the internal English text "Mutation outcome is unknown". The page then read as a failed submit, although the server may have
   committed it. No key leaks and nothing double-submits: the submit key stays per saved version, so a resend replays safely.
2. `apps/web/src/features/purchase/po/components/form/po-form-footer.tsx:28` (`canSubmit`) — FS01 (severity: info, no change). "Ajukan Persetujuan" shows by
   the `:order` key only; ui.md says "hidden under act-as". The control is UX only. The API route holds `requireAnyPerm` and `forbidActAs`
   (api.md → submit), so an act-as token gets a 403 there. Verify after the `be` merge that the route has `forbidActAs` (api.md lists it).
3. `apps/web/src/features/purchase/po/components/form/po-editor.tsx` (`onSubmitApproval`) — FS12 (severity: medium, CODE r1 finding pu1-feobj-c1-s1-F1). The fix of
   finding 1 showed a toast and returned: the form stayed editable and had no "Kirim Ulang". FS12 and DS-M07 need the outcome layer for a write with an
   idempotency key: the form read-only while uncertain, and a resend of the same key and body.
Remediation:
1. Show an uncertain-outcome message and do not show the internal text: "Hasil pengajuan belum pasti. Buka detail PO untuk memeriksa status sebelum mengajukan lagi."
   Disposition: accepted and fixed in 15484ebf32; superseded by finding 3 (the toast is gone, the uncertain state replaces it).
   RED: the test failed on the first run before the fix; with the branch disabled again the test fails (break check), and passes with the fix.
3. Disposition: accepted and fixed in cbc12f01ed. The submit runs on `useActionPurchaseOrderCommand({ kind: "submit" })` (`useCommandOutcome`, the page owns an attempt slot).
   A lost answer gives the uncertain state: the form is a disabled `fieldset`, the warning `Alert` "Status penyimpanan belum pasti" shows with "Periksa Data" and "Kirim Ulang".
   "Kirim Ulang" resends the same key and body; the key is never renewed while uncertain. The post-replay codes are `PO_COMMAND_POST_REPLAY_CODES.submit`
   (`STALE_PURCHASE_ORDER_VERSION`, `STALE_PURCHASE_APPROVAL_POLICY_REVISION`, `PURCHASE_ORDER_INVALID_STATUS`, `PO_INCOMPLETE`, `WORK_ORDER_ALLOCATION_OVERFLOW`,
   `PO_DISCOUNT_EXCEEDS_SUBTOTAL`, the number codes), which `approval.service.ts` raises after `findDecisionReplay`. A refusal with such a code, or a first-send refusal, shows its
   old message (blockers, version conflict notice, or toast). RED: 4 new tests in `po-form-page.test.tsx` failed first; all 19 pass after the fix.
2. Disposition: rejected with evidence. The backend is the authority (FS01). The existing detail uses the same `canOrder` gate, so the form adds no new exposure.
Re-review: head f85cd9d5fc. Finding 4 (FS12, BR18, BR19, severity: medium, found by the finding 3 re-review): the draft form submit sent no `expected_policy_revision`, which `assertPolicyRevision` refuses once a policy is saved. Disposition: accepted and fixed in f85cd9d5fc. The form reads the policy fresh (`poQueries.approvalPolicy()`, as the submit dialog does) before the save, stops with "Pengaturan persetujuan PO belum dimuat. Coba lagi." when it cannot read it, and puts the revision in the stored attempt, so "Kirim Ulang" resends it. A `STALE_PURCHASE_APPROVAL_POLICY_REVISION` refusal (a post-replay code) shows its message and refetches the policy and the settings. RED: 4 new tests failed first; the three requested files pass 123/123. `test:ui src/test/purchase/po` 93 files, 1204 tests green; the web gate is green; the scan `bun run check:security -- --base 1cec274f52 --head HEAD` prints `security-quality: PASS (44 changed files, 1 security scope(s))`.
Section result: Authorization — routes `new/index.tsx` and `$slug/edit.tsx` keep a `beforeLoad` guard (`requireManualDraftCategory`, `requireAnyPurchaseOrderCapability`) and the page checks the draft capability by the PO category. Write controls (Simpan Draf, Buat Draf, Ajukan, Pratinjau) read the `purchase:po:<category>:write` or `:order` key from `PERMISSIONS`-based helpers (`poPermission`), no raw string. The sidebar item is unchanged. Backend `requirePerm` keys: verify after merge against api.md.
Section result: Tokens and session — no Web Storage, no token, no cookie, no `import.meta.env`, no server-side store write in the diff.
Section result: Transport — every call goes through `apiFetch` in `po.service.ts` (FA02). No new `fetch`, no per-component refresh. The history read uses `encodeURIComponent(slug)` and the paging params only.
Section result: Rendering — no `dangerouslySetInnerHTML`. `po-history-section.tsx` renders actor names, reasons, and values as React text nodes. The print builder (`po-print.ts`) passes every interpolated value through `escapeHtml`, including notes, supplier, charge labels, and the document title. No `href` or `src` from user data.
Section result: Redirects and URLs — `navigate` targets are fixed routes with the PO slug as a param (`replace: true` from the detail to the edit page). The old `step` search value is accepted as a bounded string and ignored. No `next` value, no personal data in a URL (FS11).
Section result: Client trust and integrity — the draft body holds user input only: no owner, status, total, or Priority authority (the manual line Priority is a user choice that the server checks, 409 `PO_LINE_PRIORITY_LOCKED`). Totals on the page are previews (FD09). `idempotency_key` lifecycle (FS10): the create key lives per form open and changes with the payload (`use.po.ts` `useFormPurchaseOrder`); the submit key is one per saved version (`po-editor.tsx`), so a repeat of the same request replays and a changed draft gets a new key. The replace sends `expected_version` and the optional `change_reason`. The 409 stale version shows the page alert and a reload; it keeps typed values until the user reloads.
Section result: Errors — no `error.stack`, no `console.*`. After finding 1, the unknown-outcome text never reaches the user.
Section result: Uploads and dependencies — no upload, no export, no new package.
Section result: OWASP coverage — Idempotency and race: double submit guarded by the key and the backend claim; the lost-answer path is finding 1. HTTP N+1: one history request per page, exact call lists asserted (FQ07). Injection: none (React text nodes; escaped print HTML; no SQL or redirect). Data exposure: no new field is stored in the browser.
Status: PASS
