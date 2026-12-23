# CODE review, track fe, round 2

- Reviewed SHA: `2d7369b7e` (delta `b3c233d8c..2d7369b7e`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: REVISE
Summary: [Certain] The same mounted page now blocks the old BA after confirmed success, but returning to Incoming can print it again. A lost answer also leaves the previous BA printable, and two recovery paths can lose their notices. Further fixes and behavioral tests are needed before approval.

Round 1:
- F1 not fixed / use.incoming-hold-action.ts:66,98-105,121, components/hold-ba-button.tsx:22, components/lot-documents-menu.tsx:71,80, components/lot-ba-section.tsx:57 / Delayed and failed GETs are covered on one mount. The confirmed version disappears on navigation (R2-1).
- F2 fixed / incoming-ba-state.ts:12-14,24-29, components/incoming-decision-dialog.tsx:112,139-140, components/decision-hold-panel.tsx:52-53 / The visible BA uses the current lot and original Hold slug, including corrections, files and texts. The decision draft stays separate.
- F3 fixed / components/incoming-detail.tsx:375-381,401-411, components/hold-action-provider.tsx:25-38, components/ba-upload-provider.tsx:24-33 / Both dialogs hide on terminal reads during or after a resend. The kept attempt survives a lost resend and a definite refusal releases it. R2-5 concerns the initial send.
- F4 fixed / use.ba-upload.ts:76-99,135,153-160, components/ba-upload-provider.tsx:50-53, components/lot-ba-section.tsx:94, components/lot-documents-menu.tsx:51,77,86, ../penyerahan/components/waiting-actions.tsx:72 / The rejected version waits on both pages. A 503 retains the first refusal and offers a read retry. See R2-3 and R2-4 for additional states.
- F5 fixed / use.incoming-hold-action.ts:43-51,87-94,144, apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx:329-376 / Recovery checks active files, reversal and receipt correction. Typed values remain available for copying, including after retry.

Findings:
- R2-1 / high / AC2, BR5 / use.incoming-hold-action.ts:66,103-104,121, components/incoming-detail.tsx:344-356, apps/web/src/app/(application)/qc/incoming/$slug/index.tsx:14-18 / Limit (a). Save B over A at v7, receive v8, leave before GET finishes, then return with the same QueryClient. The static loader can reuse cached v7. The new hook forgets v8, so Unduh BA prints A while the new GET runs. Paper can be signed before upload validation. / Keep the confirmed minimum version with the scoped cache or require a fresh read before printing invalidated detail. Test unmount and return with a deferred GET and the same cache.
  **Disposition:** accepted, with another fix. Each BA print of the Incoming page reads the detail in the click, as the page Penyerahan does. It then needs no mark that a navigation can lose.
- R2-2 / medium / AC2, BR5, DS-M07 / use.incoming-hold-action.ts:98-104,112,121, components/lot-documents-menu.tsx:71,80, components/lot-ba-section.tsx:46,57 / Limit (b). The server stores B but the answer is lost. Confirm Tutup and print from Dokumen. The page warns about uncertainty but prints A because no confirmed version was recorded. The same risk exists beside the step and in the follow-up. / Include the matching uncertain Hold in the print guard until a definite outcome. Keep other Holds available. Test closing, printing, replaying and printing B.
  **Disposition:** accepted. The read in the click gives the stored texts. The print of the uncertain Hold also waits, because the lost write can still commit.
- R2-3 / medium / FU04, AC2, AB7 / use.incoming-hold-action.ts:121, use.ba-upload.ts:76-84, components/hold-action-provider.tsx:49, components/ba-upload-provider.tsx:50-55, apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:147-154 / The new test ends with GET 200 v7 after PATCH v8. apps/web/src/lib/query-refresh.ts:17-21 accepts the successful fetch regardless of lot version. The saved notice clears, all BA prints stay disabled and there is no Muat Ulang. A 200 containing the rejected upload version likewise marks the read done while the opener stays disabled. / Keep an explicit read retry when returned lot data still fails the version guard. Test v7, retry, v8 and actual print or reopening without repeating the write. A lot absent from Penyerahan can legitimately have left the list.
  **Disposition:** accepted. The read in the click removes the case for the print. The upload keeps "Muat Ulang" while the read lot still has the refused version.
- R2-4 / medium / DS-M07, FS12, T18 / use.ba-upload.ts:153-160, components/ba-upload-provider.tsx:46-55 / On Incoming, refuse lot A at v7 and fail its read with 503. Open lot B, store its file successfully, then fail that refresh too. The retained refusal for A returns before the saved notice for B. QC sees only the zero-file message for A and no confirmation that B was stored. / Track the owning upload for each notice. Show both outcomes for different choices and merge only for the same choice. Test two lots and retry the read without another upload.
  **Disposition:** accepted.
- R2-5 / medium / FS12, ADR 0015 §8 / components/incoming-detail.tsx:382-384,401-407, ../use.qc-command.ts:79-81, apps/web/src/hooks/use-command-attempt-slot.ts:58 / Submit the first PATCH or upload while an earlier detail reload runs. Return 404 before the write answers. The slot is sending with replay=false. Both dialogs hide, but the denial page shows neither a pending status nor Periksa Akses. The 404 also removes the generic retry. / Cover the first in-flight slot as well as replay. Show a data-free sending status with Periksa Akses. Test a deferred first send and terminal read, then success, rejection or lost answer.
  **Disposition:** accepted for the two commands of this change. The count and the decision have the same older gap; it stays outside this change.
- R2-6 / medium / DS-M01, DS-M07, T20, FQ02 / apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:58,118, ../use.qc-command.ts:56, apps/web/src/components/providers/notification.tsx:11-14 / The new success assertion checks only the atom title. The actual provider returns for message="" and never calls toast.success. A successful PATCH closes the dialog without the promised confirmation. / Exercise the real notification provider at the toast boundary. Deliver a usable success notification for visible detail and keep hidden outcomes data-free.
  **Disposition:** accepted. `notification.tsx` drops every notification with an empty message, so no QC save shows its toast. The defect is on `main` too. `ui.md` requires the toast, so the provider is fixed here.
- R2-7 / low / FQ02, AC29 / apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:215-227, components/count-lot-dialog.tsx:219, components/lot-dialog-frame.tsx:74 / The test fires a synthetic click inside a disabled fieldset after a lost Release. A user cannot activate that button. The assertion proves the renderer output through an unavailable control. / Assert effective disabled state and print through the accessible Dokumen menu after closing, or place the intended read-only action outside the disabled fieldset.
  **Disposition:** accepted.
- R2-8 / low / BR6, ui.md:52 / components/lot-ba-section.tsx:70-73 / With a signed file, let another operator end the quality Hold while its follow-up stays open. The open condition hides the entire lock note. Only the deletion advice should disappear. / Keep the lock explanation for an ended signed Hold and condition only the second sentence on open.
  **Disposition:** accepted.

Coverage: Static review of b3c233d8c..2d7369b7e, all 19 worktree files matched the supplied diff. Relative paths start in apps/web/src/features/qc/incoming/. Traced Incoming and Penyerahan callers, both Hold types, three Incoming print controls, upload openers, command slots, query cancellation, recovery, notifications and print rendering. Checked round 1 dispositions, module README, ui, api, flow, data, full plan with focus on T18–T25, FE security evidence, FE rules, DESIGN, testing policy and ADR 0015.

### Coverage (owasp.md)
- Idempotency: not found. Checked key reuse, post-replay refusals, first-send locking and retained payloads.
- Race conditions: found R2-1 through R2-5 in navigation, read ordering and overlapping outcomes.
- N+1: not found. Checked exact PATCH assertions, local Hold lookup and one batch of photo links per print.
- A01 Access control / API1 / API5 / API7: not found. Checked route, sidebar, action grants, terminal visibility and fetch targets. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a. No configuration changes.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No credential or cryptographic changes.
- A05 Injection: not found. Checked React text rendering and existing escaped print path.
- A06 Insecure design / API6: found R2-1 and R2-2 in the signature workflow.
- A07 Authentication / API2: not found. Checked session ownership and identity before resend.
- A08 Data integrity: found R2-1 and R2-2 in paper output. No server write bypass claimed.
- A09 Logging and alerting: not found. No new logging of texts or files. Server logs require integration review.
- A10 Exceptional conditions: found R2-3 through R2-6. Checked stale success, failed reads, hidden sends and notices.
- API3 Object properties: not found. Checked shared DTO usage and explicit command mapping.
- API4 Resource consumption: not found. Checked local lookups, bounded uploads and no automatic retry loop.
- API9 Inventory: n/a. No route changes in this delta.
- API10 Third-party APIs: n/a. No new external API.

Limitations: Read-only at 2d7369b7e. No tests, builds, installs, browser runs or Git writes. team:whoami could not reach origin/main. The recorded test totals predate this delta. Verify server routes, locking, full gates and build at integration.
