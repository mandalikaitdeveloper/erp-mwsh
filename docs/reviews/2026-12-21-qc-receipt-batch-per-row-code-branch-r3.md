# CODE review branch r3 — QC batch per box line and internal batch number

- Reviewed commit: `f715c5896` (delta `8fd2b9692..f715c5896`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-5) fe worker
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-code-branch-r2.md`

## Reply

Verdict: APPROVED
Summary: [Certain] The held receipt restores its original SJ baseline, and all three print paths preserve mixed whitespace. The explicit conflict action and send guard work, but one low-severity message issue remains in round 2 F2. No high or medium finding remains open.

Findings:
- id: F1
  severity: low
  rule: DS-M06, DS-O04
  path: apps/web/src/features/qc/incoming/components/receive-stored-sj.ts:51-69
  evidence: After the first submit returns 409, let the delayed read raise a conflict between SJ-A-REV and server SJ-B. Type SJ-C. The hook sets the field error only when the server changes. The dialog uses default revalidation (incoming-receive-dialog.tsx:159,265). React Hook Form 7.85.0 revalidates on change after submit and removes the manual error because this Controller has no matching validation rule (dist/index.esm.mjs:2028,2364-2367,2698-2704,2766-2787,3171). The input loses the warning and aria-invalid (form/input.tsx:40,56-57,106). The server value and button remain visible, and send stays disabled. The new test jumps directly to SJ-B (receive-stored-sj.test.tsx:182-188).
  fix: Derive the displayed error for each SJ field from its open conflict in receive-documents.tsx:69-75. Fall back to the regular form error otherwise. Test a nonmatching intermediate edit after 409, then resolve it by typing SJ-B or taking the server value.

Coverage: Reviewed all 17 files in 8fd2b9692..f715c5896, both prior reviews, relevant callers, regression tests, ledger and frontend security record.
- Idempotency: No issue found. The slot retains the resend key and payload. The service excludes display.stored_sj.
- Race conditions: No overwrite found through lost reply, refreshed detail, reopen, stale resend and release with untouched or edited fields.
- N+1: No new requests or queries in loops.
- A01 Access control / API1 / API5 / API7: No new access path or URL input. Tenant isolation is outside scope under S09.
- A02 Misconfiguration / API8: N/A. No transport or configuration change.
- A03 Supply chain: N/A. No dependency change.
- A04 Cryptography: N/A. No credential or cryptography change.
- A05 Injection: No issue found. React renders SJ text and the print renderer escapes metadata and cells.
- A06 Insecure design / API6: No issue found. Open conflicts block sending and focus alone cannot resolve them.
- A07 Authentication / API2: N/A. No authentication change.
- A08 Data integrity: No issue found. Checked fresh versions, SJ reconciliation and opt-in whitespace preservation in lot, arrival and Penyerahan prints.
- A09 Logging and alerting: N/A. No log or alerting change.
- A10 Exceptional conditions: F1 concerns the field message after a delayed 409 read.
- API3 Object properties: No issue found. The display baseline stays local.
- API4 Resource consumption: No new network calls or larger request limits.
- API9 Inventory: N/A. No endpoint change.
- API10 Third-party APIs: N/A. No external integration change.
Limitations: Static read-only review at f715c5896. No tests, gates, browser or database execution per dispatch. No files changed.

## Dispositions (QA, 2026-12-21)

- Verdict APPROVED; the whole-branch CODE loop closes at `f715c5896`.
- F1 (low, DS-M06): accepted as a low risk, not fixed in this branch. The server value, "Pakai data server", and the send guard stay; only the field warning can drop after an intermediate edit. Listed in the QA report and the session report.
