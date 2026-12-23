# CODE review, whole branch, round 1

- Reviewed SHA: `35bb84997` (base `0369fc96a`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: REVISE
Summary: [Certain] An old web tab can upload a previously selected signed BA against changed texts. The new inspection form can also print the previous status after a confirmed final decision. The merged contract and additive migration otherwise look compatible in static review.

Findings:
- B1 / high / AB7, BR6, D14 / apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:113-114, apps/api/src/modules/application/qc/attachment/attachment.service.ts:251-258, base 0369fc96a apps/web/src/features/qc/incoming/use.ba-upload.ts:67-70,80-86,134-144 / Open Unggah BA in the old bundle at v7 and select the signed file. Another account edits the texts to v8. A v7 refusal refreshes the old tab without clearing its selection. Its next Upload uses Math.max(opening, cached version), now v8. A background refresh can do this even before the first send. The API accepts the file and locks different texts. The base print also ignores the new texts at prints/lot-document.ts:63-65. The new hook pins versions correctly. The new evidence is the base bundle running against the merged API. / Require old clients to reload before allowing uploads on edited Holds. For example, check client support under the owner lock after replay, preserving unedited Holds and existing replays. Alternatively enforce retirement of old sessions before enabling edits. Cover an old payload after a v7 to v8 refresh.
  **Disposition:** accepted. The upload request gets one optional marker of a client that keeps the version of its opening. Without the marker, an upload on a Hold with stored texts is refused with STALE_VERSION, after the replay check. A Hold without texts and every existing replay stay as today.
- B2 / medium / BR19, AC18, AC24, L649 / apps/web/src/features/qc/incoming/components/lot-documents-menu.tsx:35,58,89, incoming-final-dialog.tsx:149-156, incoming-detail.tsx:395-402, apps/web/src/hooks/use-command-outcome.ts:126-141 / Start with both checks complete and 52,000 counted. Confirm a final decision with 12 issues and no Prodev line. The dialog closes before the detail GET finishes. Delay that GET or return 503 during recovery. Dokumen still prints MENUNGGU KEPUTUSAN RILIS instead of RELEASE SEBAGIAN, Good 51.988 and Issue 12. ui.md:116 specifies loaded detail, but a confirmed write has already invalidated it. docs/product-context.md:65 identifies this form as signed. This concerns the new inspection action after a successful write, separate from the closed BA denial and the accepted Laporan cancellation. / Read fresh scoped detail on inspection click with the BA print safeguards. Resolve the lot again and refuse a missing form. At minimum block outdated forms until a successful refresh after a confirmed write, including remounts. Test both delayed and failed refreshes.
  **Disposition:** accepted. The inspection form reads the detail in its click, as the BA print does.
- B3 / low / API9, S24 / apps/api/docs/postman/erp-flamboyan.postman_collection.json:20063,20120 / Both PATCH examples send expected_lot_version 1 and assert 200. A lot starts at 1 and recording either Hold increments it (apps/api/prisma/schema.prisma:3436, incoming/internal/incoming-count-posting.shared.ts:269, incoming-decision-posting.shared.ts:66,111). Even after GET sets qc_lot_version at line 19472, a normal first edit gets 409 STALE_VERSION. / Use unquoted {{qc_lot_version}} for the target lot in both bodies. Refresh it from the matching response lot or document the GET before another edit.
  **Disposition:** accepted, fixed in the records.
- B4 / low / QC error focus, PR #1069, docs/plans/2026-12-22-qc-error-focus.md:10-12 / apps/web/src/features/qc/incoming/components/hold-action-dialog.tsx:84-94,109-114 / Unchanged Simpan sets only the root message. A stale or terminal refusal returns before manual field focus. Neither moves focus to QCFormError, and a terminal refusal removes Simpan. Field validation does have focus handling. / Use useFocusFirstError with the dialog form and busy state for field and root failures. Test activeElement after unchanged submit and a corrected Hold.
  **Disposition:** accepted.
- B5 / low / BR8, docs/modules/qc/form-templates/ui.md:192-194 / apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:93, apps/web/src/features/qc/incoming/use.incoming-hold-action.ts:89-91,144-149 / Correct the receipt before Simpan. QC_STATE_INVALID gives a combined Hold-or-receipt message. The successful reread identifies the receipt, but the existing ended problem keeps the generic message. The distinct documented messages appear only when correction follows a stale refusal. / Prefer the specific correction reason after a successful read and keep the server fallback if unavailable, or document the distinction. Test a direct QC_STATE_INVALID with the actual server message.
  **Disposition:** accepted.
- B6 / low / documentation traceability / docs/modules/qc/form-templates/README.md:3,6 and api.md:61 / Implemented status links the plan, but the plan list says “none yet” and the contract change says “not written yet”. / Link docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md in both places. This is independent of the pending ledger.
  **Disposition:** accepted, fixed in the records.
- B7 / low / L650 guard / docs/lessons/L650-one-notice-per-refused-record.md:20 / The guard cites use.ba-upload.test.tsx for two refused lots and one combined entry. The two-refusal regression is apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx:778. apps/web/src/features/qc/incoming/use.ba-upload.ts:54-58 deliberately keeps notices and version floors separately. / Cite the two-lot test and describe the separate lifetimes.
  **Disposition:** accepted, fixed in the records.

Coverage: Compared the supplied 118-file, 11,420-line diff with 0369fc96a93915ebfc213ff5a9feb4570232999b..35bb84997e124dbe7e0215aff9d35c4a9cef8e4d. Reviewed API, shared schemas, web, migration, tests, five module documents, plan, Postman, records and both tracks’ prior dispositions. Checked both PATCH paths, permissions, errors, old payloads, stored results, focus, final decisions and prints. The migration adds an empty history table with owner, revision and append-only guards. Existing Holds need no backfill. Optional detail fields tolerate old stored results. The refreshed final result uses Good and Issue without a Prodev dependency. Previous dispositions stand.
### Coverage (owasp.md)
- Idempotency: not found. Checked key scope, hash conflicts, replay before version checks, and retained attempts.
- Race conditions: found B1 and B2 across clients and refreshes. Checked server locks, version guards and parallel cases.
- N+1: not found. Checked batched detail reads, bounded per-Hold history, FE request counts and print calls.
- A01 Access control / API1 / API5 / API7: not found. Checked route keys, parent ownership, PO category read and quantity receive, and URL inputs.
- A02 Misconfiguration / API8: not found. Checked private routing, body limits and error handling.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: not found. Checked tagged SQL, React text and escaped print output.
- A06 Insecure design / API6: found B1. Older clients lack the opening-version safeguard.
- A07 Authentication / API2: not found. Checked inherited authentication and 401 cases.
- A08 Data integrity: found B1 and B2. Checked revision constraints, audit transaction, corrections and signed output.
- A09 Logging and alerting: not found. Checked body omission and audit metadata without BA texts.
- A10 Exceptional conditions: found B2. Checked failed refresh, replay, denial and recovery paths.
- API3 Object properties: not found. Checked strict inputs, optional response fields and omission from stored write results.
- API4 Resource consumption: not found. Checked body, text, history and query bounds for new paths.
- API9 Inventory: found B3. Compared both Postman examples with the routes and schema.
- API10 Third-party APIs: n/a. No new external API.
Limitations: Static review only. No tests, builds, installs, database execution, browser checks or Git writes. team:whoami could not reach origin/main. Deployment controls that force old tabs to reload were not verified. Integrated gates and QA were not independently run.
