# CODE review, track fe, round 4

- Reviewed SHA: `9d1c0d233` (delta `11ad21a45..9d1c0d233`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: REVISE
Summary: [Certain] The four named round 3 cases pass static review at 9d1c0d233. A denied print read can still leave cached Incoming data printable if the page recheck fails temporarily. Changing Penyerahan filters can also restore an upload version the server already refused.

Round 3:
- R3-1 fixed / use.ba-hold-print.ts:49-58, use.incoming-decision-recovery.ts:52-55,101, tests/incoming/incoming-detail-ba.test.tsx:212-222,263-300, tests/penyerahan/penyerahan-ready.test.tsx:133-143 / A repeated terminal response hides Incoming and preserves the upload attempt. Penyerahan refreshes its list. R4-1 covers a different second response.
- R3-2 fixed / use.ba-hold-print.ts:52, tests/incoming/use.ba-hold-print.test.tsx:139-157 / With MakeQueryClient, the separate print GET stops on its first 404 or 503. The page recheck runs independently.
- R3-3 fixed / use.ba-upload.ts:83-100,108-109,170-182, components/ba-upload-provider.tsx:51-53, tests/incoming/incoming-detail-ba.test.tsx:693-724 / Reopening B at v5 leaves A at v7 disabled with Muat Ulang. Reading v8 releases A.
- R3-4 fixed / docs/reviews/2026-12-22-qc-hold-texts-fe-security.md:28-31,135-136 / The record distinguishes the detail GET, optional photo batch, conditional recheck and loaded reports.

Findings:
- R4-1 / medium / FS01, FS12, ADR 0015 §8, L478 / use.ba-hold-print.ts:54-56, use.incoming-decision-recovery.ts:52-55,93-101, components/incoming-detail.tsx:360-361,395-406, components/lot-documents-menu.tsx:88-89 / Start with the closed uncertain upload in tests/incoming/incoming-detail-ba.test.tsx:275-289. Revoke category read without changing local grants. Return 403 for Unduh BA, then 429 for the page GET. Invalidation keeps cached data. Only the page error reaches the access guard, and 429 ends retries immediately. The uncertain upload keeps recovery true. The user can still read history and print a cached inspection form after denial, without another authorized read. No new server data is exposed. / Retire the exact scoped detail on the print denial and keep the attempt owner mounted. Hide cached data until a successful authorized response. Test 403 followed by 429, then 200 and reopening the same file without resending. Keep a standalone 503 or photo denial nonterminal.
  **Disposition:** accepted. The refused print marks the scoped page detail as refused at once, so a later 429 or 503 cannot bring the data back.
- R4-2 / low / AB7, FU04 / use.ba-upload.ts:83-87,176-182, ../penyerahan/use.penyerahan.ts:94-100, ../penyerahan/components/ready-tab.tsx:85-90, ../penyerahan/components/list-panel.tsx:40, ../penyerahan/components/waiting-actions.tsx:72 / Cache A v7 in a filtered Penyerahan list, then return to the unfiltered list. Refuse A v7 there and refresh it to v8. Open B and cancel. Line 182 drops A along with its only version guard. Return to the cached filter while its GET is delayed. Unggah BA now opens at v7 and keeps v7 even after v8 arrives. The server refuses the upload again and QC loses that file selection. The previous independent refusedVersions guard blocked this opening. / Retain each lot’s highest refused version for the mounted session independently of notice dismissal. Test two list keys with a delayed return read. Block v7 until v8 appears while keeping the list reload available.
  **Disposition:** accepted. It is a regression of the R3-3 fix: the refused version of a lot gets its own state again, apart from the notice.

Coverage: Compared the supplied delta byte for byte with 11ad21a45..9d1c0d233. Read all eight changed files and traced their callers. Relative paths start at apps/web/src/features/qc/incoming/. The tests/ prefix means apps/web/src/test/qc/. Checked the module rules, SOP decisions, plan T18–T25, FE checklists, DESIGN message rules, testing policy and security evidence. Traced both Hold kinds, all print openers, the host, scoped queries, recovery and upload notices.

### Coverage (owasp.md)
- Idempotency: not found. Checked upload key and payload reuse, submit guard and read-only recovery.
- Race conditions: found R4-2. Checked delayed list reads, filter changes and per-lot guards.
- N+1: not found. Checked exact detail service calls, optional photo batch and conditional active page refresh.
- A01 Access control / API1 / API5 / API7: found R4-1. Checked route, sidebar, grants, scoped cache and fixed fetch targets. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a. No configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No credential changes.
- A05 Injection: not found. Refusal text renders as React text. No new HTML sink.
- A06 Insecure design / API6: not found. Checked uncertain upload locks and signature version submission.
- A07 Authentication / API2: not found. Checked read identity, scope cancellation and session ownership.
- A08 Data integrity: not found. Stale uploads still send the opening version for server rejection. R4-2 costs another file selection.
- A09 Logging and alerting: not found. No new logging of BA data or files.
- A10 Exceptional conditions: found R4-1 and R4-2. Checked mixed read failures, missing Holds, photo errors and refusal recovery.
- API3 Object properties: not found. Checked shared response parsing and upload mapping.
- API4 Resource consumption: not found. Checked print retry override and zero GC time for print keys.
- API9 Inventory: n/a. No route change.
- API10 Third-party APIs: n/a. No new third-party call.

Limitations: Static review only. No tests, builds, installs, browser checks or Git writes. Read TanStack Query 5.104.0 source in the existing tuskfish-fe installation. The author recorded scoped checks at 9cfaa2ffa. Full verification and backend integration remain pending. team:whoami could not reach origin/main. HEAD remained 9d1c0d233 and the worktree was clean.
