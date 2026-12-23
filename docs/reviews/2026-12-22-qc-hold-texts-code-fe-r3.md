# CODE review, track fe, round 3

- Reviewed SHA: `11ad21a45` (delta `2d7369b7e..11ad21a45`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: REVISE
Summary: [Certain] All eight R2 scenarios are fixed at 11ad21a45. The separate print read misses terminal denials and can stall until the print host expires. Two upload refusals can also remove the retry for a blocked lot.

Round 2:
- R2-1 fixed / incoming.queries.ts:27-28,64-69, use.ba-hold-print.ts:46-54, tests/incoming/incoming-detail-ba.test.tsx:139-168 / Returning with the same cache starts a separate read despite a delayed page GET.
- R2-2 fixed / use.incoming-hold-action.ts:114, components/hold-ba-button.tsx:20, components/lot-documents-menu.tsx:72,81, components/lot-ba-section.tsx:58 / The matching attempt blocks all three prints through close and resend.
- R2-3 fixed / use.ba-hold-print.ts:46-54, use.ba-upload.ts:84-99,169, components/ba-upload-provider.tsx:51, ../penyerahan/use.penyerahan.ts:94-100 / Printing can read again. A refused version retains Muat Ulang on either page. R3-3 covers a second refusal.
- R2-4 fixed / use.ba-upload.ts:107,133,148-157, components/ba-upload-provider.tsx:49-52, tests/incoming/incoming-detail-ba.test.tsx:618-660 / Refused A and saved B appear together in either order. One partial refusal shows one notice.
- R2-5 fixed / components/incoming-detail.tsx:404-406, tests/incoming/incoming-detail-ba.test.tsx:398-446 / Both first sends show a data-free status with Periksa Akses on a terminal page read.
- R2-6 fixed / apps/web/src/components/providers/notification.tsx:11-20, apps/web/src/test/components/notification.test.tsx:20-36, use.incoming-hold-action.ts:70, use.ba-upload.ts:136 / Title-only success reaches Sonner. Hidden BA results omit the number.
- R2-7 fixed / tests/incoming/incoming-detail-ba.test.tsx:311-318 / Checks effective disabled state and prints through Dokumen after closing.
- R2-8 fixed / components/lot-ba-section.tsx:72-76, tests/incoming/incoming-detail-ba.test.tsx:321-332 / The lock explanation remains after the Hold ends. Only deletion advice disappears.

Findings:
- R3-1 / medium / FS01, ADR 0015 §8 / incoming.queries.ts:60-69, use.ba-hold-print.ts:48, use.lot-print.ts:28-30, use.incoming-decision-recovery.ts:52-55,101, components/lot-documents-menu.tsx:88-89 / Load Incoming, then lose PO category read on the server while local grants remain unchanged. Token rotation leaves the user unchanged (apps/web/src/features/auth/auth.store.ts:141-145). Unduh BA gets 403 from the same detail endpoint. Only the print key fails. The page still shows the lot and history and can print the cached inspection form. A final HTTP 404 behaves similarly. The denied GET supplies no new data. / Propagate terminal detail GET failures to the matching scoped detail owner and retire its cached data until an authorized read succeeds. Preserve attempts. Test 403 and 404 separately from a missing Hold after 200, a photo failure and a temporary 503.
  **Disposition:** accepted. A 403 or 404 of the print read starts a read of the page detail, and the page then hides through its present path.
- R3-2 / medium / FD03, FU04, FQ02 / use.ba-hold-print.ts:48, apps/web/src/lib/query.ts:8-13, apps/web/src/lib/utils/print-host.ts:89-103, apps/web/public/print-host.html:18,42-45, tests/qc.render.tsx:8 / Open the print tab in front and return HTTP 404 or 503 from the detail GET. The app retries both statuses. TanStack Query 5.104 pauses retries while the opener is hidden (retryer.ts:132-135,224-226, focusManager.ts:128-135). The host can wait 90 seconds and report a timeout instead of the read error. Returning to ERP resumes unnecessary requests. The new failure test disables retries globally. / Pass retry: false at the print call as for photo links at use.ba-hold-print.ts:24-27. Test with MakeQueryClient, a failed first GET and a valid second fixture. Assert one request, immediate failure and no print.
  **Disposition:** accepted. The photo read of the same print already has `retry: false`.
- R3-3 / low / AB7, FU04 / use.ba-upload.ts:84-90,107-108,169,181, components/ba-upload-provider.tsx:51 / Refuse A at v7, then B at v4. Return 200 with A still v7 and B now v5. Reopen B and cancel. This clears the sole refusal notice, although refusedVersions still disables A. The page has no Muat Ulang for A. / Keep a read retry whenever a displayed lot still fails its version guard, independently of the latest notice. Test both refusals and reopening B.
  **Disposition:** accepted.
- R3-4 / low / T25, FD06 / docs/reviews/2026-12-22-qc-hold-texts-fe-security.md:19-20,38,128 / The updated entry point documents the GET, but the N+1 row still says prints add no request. / Record one detail read per BA click and one optional photo batch. History and inspection use loaded data.
  **Disposition:** accepted.

Coverage: Compared the supplied diff byte-for-byte with 2d7369b7e..11ad21a45. Checked all 25 worktree files and traced callers. Relative paths start at apps/web/src/features/qc/incoming/. The tests/ prefix means apps/web/src/test/qc/. Checked module intent, SOP decisions, plan T18–T25, FE rules, DESIGN, testing policy and security evidence. Traced both Hold kinds, popup timing, photo reads, scoped cancellation, notices and title-only callers including sampling standards, QC commands and uploads.

### Coverage (owasp.md)
- Idempotency: not found. Checked retained keys, payloads and read-only retries.
- Race conditions: found R3-3. Checked navigation, deferred reads, cancellation and mixed upload outcomes.
- N+1: not found. Checked detail service call assertions and batched photos. R3-4 concerns the record.
- A01 Access control / API1 / API5 / API7: found R3-1 in cached UI visibility. Checked route, sidebar, grants and fixed fetch targets. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a. No configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No credential handling change.
- A05 Injection: not found. Checked React text, escaped print values and photo URL checks.
- A06 Insecure design / API6: not found. Checked signature and uncertain-save guards.
- A07 Authentication / API2: not found. Checked account scope, synchronous cancellation, removal and identity checks.
- A08 Data integrity: not found in the named save and print states. Checked original Hold selection and correction marks.
- A09 Logging and alerting: not found. No new logging of BA texts or files.
- A10 Exceptional conditions: found R3-1 through R3-3. Checked terminal and temporary reads, host expiry and recovery.
- API3 Object properties: not found. Checked shared DTO parsing and command mapping.
- API4 Resource consumption: found R3-2 for unnecessary retries. Print keys have zero GC time after settlement.
- API9 Inventory: n/a. No route changes.
- API10 Third-party APIs: n/a. No new third-party call.

Limitations: Static review only. No tests, build, installs, browser or Git writes. HEAD remained 11ad21a45 and the worktree was clean. team:whoami could not reach origin/main. Read TanStack source in the existing tuskfish-fe installation. A new print GET assumes the server returns committed data. No replica behavior was verified. The author recorded checks at cae2bc7b9. Build and backend integration remain pending. The shared notification provider and test extend the original FE ownership list in the plan at line 111.
