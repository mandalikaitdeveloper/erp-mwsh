# CODE review, track fe, round 5

- Reviewed SHA: `178b78203` (delta `9d1c0d233..178b78203`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: REVISE
Summary: [Certain] I reviewed the FE delta 9d1c0d233..178b78203 and confirmed both round 4 fixes in their named states. The new cancellation can make Penyerahan print a cached report after a denied BA read. Fix R5-1 and add a regression test for overlapping prints.

Round 4:
- R4-1 fixed / incoming/use.ba-hold-print.ts:42-47,66-68, incoming/use.incoming-decision-recovery.ts:52-68,101, incoming/components/incoming-detail.tsx:395-415, tests/incoming/incoming-detail-ba.test.tsx:315-385 / 403 then 429 or 404 then 503 hides the detail and menu, retains the unknown upload, and allows reopening the same file after 200 without another send
- R4-2 fixed / incoming/use.ba-upload.ts:58,86-95,113,174-186, incoming/components/ba-upload-provider.tsx:49-56, penyerahan/components/waiting-actions.tsx:72, tests/penyerahan/penyerahan-ready.test.tsx:283-322, tests/incoming/incoming-detail-ba.test.tsx:811-834 / A v7 stays blocked after opening B clears the notice and the cached filter returns, with Muat Ulang available until v8

Findings:
- R5-1 / medium / FS01, L478, BR24 / incoming/use.ba-hold-print.ts:43-47, penyerahan/use.penyerahan.ts:35-43, penyerahan/components/waiting-actions.tsx:39-40,56-63, apps/web/src/lib/utils/print-host.ts:89-103 / Cache inc-1 with a successful Laporan Kualitas, revoke category read while local grants stay unchanged, then start another Laporan Kualitas and delay its GET. Return to Penyerahan and click Unduh BA for the same Incoming while the report tab waits. The BA GET returns 403 first. The new cancelQueries call cancels the report GET on the same scoped detail key, even without a page observer. TanStack Query 5.104.0 defaults to revert true (queryClient.ts:441-450). The initiating fetch resolves with this.state.data on cancellation when cached data exists (query.ts:778-790). Line 45 keeps that data. The report sends the cached HTML to its print tab without a successful read, even if its own GET would return 403. This occurs before any retry. Previously the invalidation alone left an unobserved report GET running. No new server data or record change / Require a successful scoped fetch before rendering the report and reject a reverted result, or isolate its read from page cancellation while preserving its retry policy. Test a primed cache, delayed report GET and earlier BA 403, asserting neither print emits HTML.
  **Disposition:** accepted. The cancellation of the BA print must reject the report read, not give it the cached data. One closing delta round follows (review-loop.md rule 7).

Coverage: Supplied diff identical to the Git delta, all six changed files and their callers, both Hold kinds, Incoming recovery, Penyerahan filters, print host and query cancellation, module intent and SOP decisions, plan T18–T25, FE rules, DESIGN messages, testing policy and security evidence. Paths relative to apps/web/src/features/qc/ unless specified. tests/ means apps/web/src/test/qc/.

### Coverage (owasp.md)
- Idempotency: not found. Checked upload key, payload reuse, send lock and recovery without resend.
- Race conditions: found R5-1. Checked earlier reads, parallel prints and delayed filter results.
- N+1: not found. Checked detail call counts, optional photo batch and conditional refresh.
- A01 Access control / API1 / API5 / API7: found R5-1. Checked route and sidebar permissions, scoped reads and fixed targets. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a. No configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No credential changes.
- A05 Injection: not found. Alert uses React text. No new HTML sink.
- A06 Insecure design / API6: not found. Checked opening version and uncertain upload recovery.
- A07 Authentication / API2: not found. Checked identity scope and session ownership.
- A08 Data integrity: not found. Checked rejected version retention and unchanged upload payload. No persisted changes on denial.
- A09 Logging and alerting: not found. No new logs of files or BA data.
- A10 Exceptional conditions: found R5-1. Checked cancellation, mixed read failures, photo denial and stale uploads.
- API3 Object properties: not found. Checked shared response parsing and upload fields.
- API4 Resource consumption: not found. Checked print retries, cache lifetime and per-lot version retention.
- API9 Inventory: n/a. No route change.
- API10 Third-party APIs: n/a. No third-party calls added.

Limitations: Static review only. No tests, builds, installs, browser checks or Git writes. Inspected installed TanStack Query 5.104.0 source and distribution in tuskfish-fe. Author recorded scoped checks at af98b7852. Full verification and backend integration remain pending. team:whoami could not reach origin/main. HEAD remained 178b78203 and the worktree was clean.
