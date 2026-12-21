# CODE review branch r1 — QC batch per box line and internal batch number

- Reviewed commit: `b397f8284` (whole branch `ed062d6ff..b397f8284`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) workers (contract, be, fe) and the ARC session (records)
- Review worktree `git status --short`: empty before and after
- Coordinator: QA (Kujangga)

## Reply

Verdict: REVISE
Summary: [Certain] I reviewed the whole branch at b397f8284 against ed062d6ff. Stale recovery can overwrite corrected delivery details, and an uncertain PATCH can display the wrong internal number. Fix both recovery paths, cover the concurrent edits, and align the records before approval.

Findings:
- id: F1
  severity: medium
  rule: D12, AB28
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:229-235
  evidence: The new handler at line 261 reloads after either version fails (apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:197-198). Open a receipt with prefilled SJ-A and leave its number and date untouched (dialog lines 86-87). Purchasing can correct them to SJ-B and a different date while incrementing the Incoming version (apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts:455-462). After 409 the dialog refreshes items and destinations only (lines 192-227). The next submit pairs SJ-A and the old date with both fresh versions (lines 289-294). The service prefers explicit values and writes them back (incoming.receive.service.ts:212-222). This silently reverses the Purchasing correction when the old date remains valid.
  fix: Track the last stored SJ values as for destinations. Refresh untouched fields, retain files and explicit edits, and flag conflicting edits before resubmission. Add a 409 test changing only the stored SJ data alongside the existing PO-version case.
- id: F2
  severity: medium
  rule: FS12, DS-M07, BR61
  path: apps/web/src/features/qc/incoming/components/incoming-batch-dialog.tsx:121
  evidence: Mark an empty lot and type A while the suggestion loads. Another session stores B on a different item. A stored:true answer shows B but retains edited A in form state (apps/web/src/features/qc/incoming/internal-batch-suggestion.ts:104-106). If the detail reload fails, saving remains enabled (dialog lines 230-242, 279-280, 295). The PATCH omits the root number (apps/web/src/features/qc/incoming/incoming-supplier-batch-form.schema.ts:146-147), so the server uses B (apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:193-197,219-224). While held, the hook hides the suggestion (apps/web/src/features/qc/incoming/use.incoming.ts:176-177,198-201). The stale detail and attempt both lack B. Lines 300 and 330 show the field again and label the lot A during a lost response. Reopening can show a blank value (incoming-supplier-batch-form.schema.ts:89-91,110-112).
  fix: Retain the effective stored number in the held display state without changing the replay body. Alternatively, block saving until the stored-number refresh succeeds. Test a delayed stored answer, manual edit, failed detail read, lost response and reopen.
- id: F3
  severity: low
  rule: BR60, I17
  path: apps/web/src/features/qc/incoming/components/internal-batch-number.tsx:53
  evidence: Inner spaces are significant (docs/modules/qc/final-decision/data.md:48). The strong element uses break-all with normal whitespace. Two valid numbers differing by one extra inner space look identical. The same applies to apps/web/src/features/qc/incoming/prints/lot-document.ts:24, apps/web/src/features/qc/incoming/prints/arrival-print.ts:44-49 and apps/web/src/features/qc/penyerahan/penyerahan-print.ts:51. The renderer escapes the text but collapses runs of spaces in normal HTML (apps/web/src/lib/utils/print-report.ts:414-419,455-458).
  fix: Preserve whitespace on the batch text and corresponding print cells and metadata. Keep escaping and wrapping. Check two identifiers differing only by repeated inner spaces.
- id: F4
  severity: low
  rule: H05, T23
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:19729
  evidence: The suggestion 200 example uses success=true and message=Success. apps/api/src/modules/application/qc/incoming/incoming.controller.ts:37 calls sendSuccess, which returns status="success" and data (apps/api/src/lib/api.response.ts:3-4).
  fix: Match the example to the actual status and data envelope.
- id: F5
  severity: low
  rule: T23, BR61, AC85
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:19899
  evidence: The PATCH description requires the root number for every marked line and suggests any open lot can be marked. apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:193-201,219-223 accepts omission when stored, skips already internal lots and rejects marking a real supplier batch. apps/web/src/features/qc/incoming/incoming-supplier-batch-form.schema.ts:146-147 omits the stored number. The duplicate summary here and in docs/modules/qc/final-decision/api.md:218 lists only lots[i].supplier_batch. The service also targets internal_batch_number and lots[i].supplier_batch_absent (lines 245,272-275).
  fix: Align the PATCH description and duplicate summaries with docs/modules/qc/final-decision/api.md:175-188. Show when omission is valid, which lots qualify and all three duplicate paths.
- id: F6
  severity: low
  rule: S05, T23
  path: docs/modules/qc/final-decision/api.md:25
  evidence: The new receive row says "as above". The receive row at line 17 and apps/api/docs/postman/erp-flamboyan.postman_collection.json:19758 omit the PO category read key. apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:144-147,190 calls assertPurchaseCategory for receive. apps/api/src/modules/application/qc/internal/qc.shared.ts:75-79 checks both category read and receive.
  fix: State qc:incoming:receive plus both category keys in the receive rows and Postman, matching ui.md:127.
- id: F7
  severity: low
  rule: T23, AB28
  path: docs/modules/qc/final-decision/README.md:500
  evidence: AB28 still labels the UI recovery planned in the same row that declares it implemented. docs/modules/qc/final-decision/ui.md:133 and apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:261 describe and implement the reload.
  fix: Remove the obsolete planned qualifier.

Coverage: Static integration review of ed062d6ff..b397f8284, the plan, N1-N7, ledger, BR54-BR62, AC75-AC88, AB27-AB31, prior reviews, shared schemas, migrations, services, web forms, test cases, module records and Postman. Checked grouped multipart, marked PATCH and suggestion GET with and without received_on.
- Idempotency: No new server defect found. Checked optional hash fields, stored results, locked replay before number checks, and same-key retries. F2 affects display.
- Race conditions: F1. Checked PO, shipment, Incoming and lot lock order, same-PO stale precedence, advisory number lock, unique fallback and replacement suggestions.
- N+1: No new issue found in grouped requests, scoped reads, bulk writes, history queries or web call counts.
- A01 Access control / API1 / API5 / API7: No new enforcement issue found. Checked route grants, category and lot scope, and URL inputs. Tenant isolation is outside S09 scope.
- A02 Misconfiguration / API8: No new issue found in route protection or body limits. No header changes.
- A03 Supply chain: N/A. No dependency change.
- A04 Cryptography: N/A. No credential or primitive change.
- A05 Injection: No new issue found in tagged SQL, bound arrays or escaped print values.
- A06 Insecure design / API6: Checked AB27-AB31, server ownership of marks and number allocation. F1 affects recovery.
- A07 Authentication / API2: No new issue found in bearer protection or missing and invalid credential cases.
- A08 Data integrity: F1. Checked I17-I21, number storage before lots, PATCH clear and set order, rollback, and old and new history marks.
- A09 Logging and alerting: No new issue found in mutation logs or replay suppression. No alerting changes.
- A10 Exceptional conditions: F1 and F2. Checked TAKEN, FIXED, duplicate field paths, 422 handling, stale reloads and uncertain retries.
- API3 Object properties: No new issue found in strict inputs or mapped response fields.
- API4 Resource consumption: Checked 100 rows, 20 packing lines, 128 KiB JSON and history bounds. No new finding beyond the recorded aggregate scan risk.
- API9 Inventory: F4-F7. Compared endpoints, fields, permissions, status codes, examples and implementation status.
- API10 Third-party APIs: N/A. No new external integration.
Limitations: Read-only review. No tests, gates, browser or database execution, and no files changed. Recovery cases were traced statically. Used .agents/skills/backend-dev-flow/references/rules/owasp.md as directed by .agents/skills/backend-security-review/SKILL.md:16. The requested skill-local checklist was absent. Excluded the accepted FT05 risk and the two unchanged pre-existing findings.

## Dispositions (QA, 2026-12-21)

- F1, F2 (medium), F3 (low): accepted; fix dispatch to FE (Orca ctx_1340635a8823) on the fe track, merged again into the branch.
- F4–F7 (low, records): accepted and fixed by the ARC records owner in the commit before this record.
