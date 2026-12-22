# Review — qc special test, CODE fe r2

- Reviewed SHA: a12d04c9a (track fe; delta `61d0f151d..a12d04c9a -- apps/web/ docs/reviews/`, 20 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: FE track reviewed under the BE holder (Kujangga)
- Verdict: REVISE (3 medium, 2 low; F11 of r1 disputed)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] I reviewed the FE delta at a12d04c9a against the round-one dispositions. Hidden sampling reads can still block a follow-up, and a reopened reversal dialog can submit again after success. The API guard remains necessary and I found no evidence of a second stock posting.

Findings:
- id: F18
  severity: medium
  rule: F2, BR1, BR16, DS-O04, T22
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:131-148
  evidence: Save a local draft with Kritis ticked, then reopen the lot after another operator saved a HOLD. Restore keeps the slug and starts the SPECIAL read at lines 205–209. The HOLD has no cards, but specialChosen checks only the tick. The query still enters refresh at line 138. A paused read or 503 blocks Simpan through use.incoming-decision-refresh.ts:37–38 even though anyCard returns false. The user cannot untick the hidden field.
  fix: Use sendsSpecialTests for the mounted SPECIAL reads as well as the pending and failed flags. Keep hidden draft entries without requiring their plans. Test a restored draft on HOLD with a stalled or failed SPECIAL read and a valid follow-up.
- id: F19
  severity: medium
  rule: F6, FS12, DS-M07, T24
  path: apps/web/src/features/qc/issue/components/issue-detail.tsx:47-49,239-247
  evidence: Lose the first answer, start Kirim Ulang, close, and choose Lihat Pembalikan before the resend answers. The notice allows this at qc-command-notice.tsx:23. A successful resend cannot close the reopened dialog because of qc-reason-dialog.tsx:113–116. The reload returns REVERSED with reversal_blocked=null, as in issue-detail.test.tsx:97. use.qc-command.ts:60–61 clears saved. The page hides Balik using active, but reverseHold becomes null. The open dialog now permits another POST with the new version.
  fix: Apply the current active status to fresh dialog submissions. Close a restored dialog on success of its own attempt, or keep fresh sends blocked. Preserve unresolved resends. Test closing and reopening during a delayed successful resend and assert no third POST.
- id: F20
  severity: medium
  rule: FS12, DS-M07, T24
  path: apps/web/src/features/qc/issue/components/issue-detail.tsx:44-49,123-130
  evidence: Reverse a posted loan with outstanding units and let the detail refresh fail. The page keeps the stale loan at lines 282–287. Only reverseHold checks reverse.saved. Both reversing and locked are false after the confirmed commit. Catat Pengembalian, Selesaikan Pinjaman and Tambah Lampiran are available for the already reversed loan. The new F6 test uses CONSUMPTION and checks only Balik.
  fix: Include the saved reversal awaiting refresh in the lock for competing writes. Keep Muat Ulang available. Test the failed refresh with the loan fixture and write permissions.
- id: F21
  severity: low
  rule: F15, AC40, T23
  path: apps/web/src/test/qc/incoming/incoming-detail-decision.test.tsx:610-630
  evidence: The refreshed table now proves 987 and the aggregate special_sample_qty of 13. Neither assertion checks the original Goods Issue number or its occurrence count. Rendering the same issue twice in Riwayat, or omitting it, still passes. The release also inherits sample_defect_qty=3 and the original SAMPLE lines from check at line 538 despite referencing qcd-hold. activeDecisions treats that as a new sample at decision-calculation.ts:88–98.
  fix: Model the reference with sample_defect_qty=null and no copied SAMPLE lines. Keep the referenced special_tests. Assert exactly one QCG-202612-00013 in the refreshed history alongside the quantity and request checks.
- id: F22
  severity: low
  rule: BR17, BR22, T23
  path: apps/web/src/test/qc/incoming/quality-report-print.test.ts:133-142
  evidence: The new fixture accepts 1,000 units (decision.fixtures.ts:44), posts 13 destroyed units, then supplies GOOD 997 and ISSUE 3. This accounts for 1,013 units. The assertion would also pass a report that recomputed GOOD as accepted minus ISSUE and ignored the destroyed units.
  fix: Supply good_qty=984 on the active decision and assert GOOD and Total Good of 984 with ISSUE 3. Keep both replaced test rows.

Fixed check: F1 fixed. F2 not fixed for unoffered cards (F18), fixed for unticking a direct choice. F3–F5 fixed for the reported cases. F6 not fixed for a reopened dialog after success (F19), fixed for LOT_DECIDED and a failed refresh of Balik. F7–F10 fixed. F12–F14 fixed. F15 not fixed for original issue identity and count (F21). F16–F17 fixed. I disagree with the F11 rejection rationale. ui.md:74 explicitly says “that follow-up shows the stored special tests read-only”. BR16 distinguishes reuse from a new sample. incoming-decision-forms.ts:173–179 classifies LATER by an existing first sample, and lines 401–403 send no new plan. incoming-decision-lot.tsx:144–148 shows only visual lines there. The earlier-check tab is separately specified at ui.md:87. If only legacy lots without special tests can reach LATER, document that invariant to support rejection.
Coverage: [Certain] Checked all 20 files in the supplied 61d0f151d..a12d04c9a delta, the previous dispositions, relevant BR/AC, UI, API, T19–T25 and N9 requirements, frontend rules, DESIGN and testing policy. Traced card identity, draft storage, query refresh, default changes, error mapping, print ownership, command slots and session guards. F7 invalidates qcIssueKeys.all and tests a cached detail for both commits. F8 discards only an unheld key on open. F14 checks exact request arrays including the three-row page. The security record reports the gate, greps, parity and security scan passing on ba7641923. The QC UI run failed AC35 once and the isolated file passed on rerun.
### Coverage (owasp.md)
- Idempotency: no new key reuse defect found. Checked fresh opens, kept attempts, resend and discard.
- Race conditions: found F18–F20. Checked out-of-order reads, card removal, refresh and dialog sessions.
- N+1: none found. Checked query deduplication and exact service call lists.
- A01 Access control / API1 / API5 / API7: no new bypass found in changed controls or draft restoration. No new URL inputs.
- A02 Misconfiguration / API8: n/a. No configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: none found. Checked React error text and report cells.
- A06 Insecure design / API6: F19–F20 concern client action eligibility. No server bypass established.
- A07 Authentication / API2: no change to the command identity guard.
- A08 Data integrity: F21–F22 concern regression evidence. Checked stored samples and active totals.
- A09 Logging and alerting: no new logging or alert transport.
- A10 Exceptional conditions: F18–F20. Checked failed and paused reads, refusals, late success and stale refresh.
- API3 Object properties: no new authoritative client quantities or actors.
- API4 Resource consumption: no new per-row requests. Checked bounded card reads.
- API9 Inventory: n/a. No route change.
- API10 Third-party APIs: n/a. No third-party client change.
Limitations: Static delta review only. No writes, tests, gates, design board or browser runs. I could not verify backend enforcement, runtime timing, visual results or the reachability of LATER with post-deployment special tests from this FE delta.

## Dispositions

| Finding | Disposition |
|---|---|
| F11 (r1, reopened) | accepted now — the r1 rejection was wrong. ui.md:74 says the follow-up that reuses the first sample "shows the stored special tests read-only", and BR16 says the same; the LATER stage is that follow-up (`incoming-decision-forms.ts:173-179`). Render the first sample's stored tests read-only in the LATER panel |
| F18 | accepted — gate the mounted SPECIAL reads, pending, and failed flags on `sendsSpecialTests`; test a restored draft on a HOLD follow-up with a stalled or failed read |
| F19 | accepted — fresh submissions follow the current active status; a reopened dialog closes on success of its own attempt; test no third POST |
| F20 | accepted — lock competing writes (return, settle, attachment) while a saved reversal waits for its refresh; test with the loan fixture |
| F21 | accepted — model the reference without copied SAMPLE lines; assert exactly one QCG-202612-00013 |
| F22 | accepted — fixture good_qty 984; assert GOOD and Total Good 984 with ISSUE 3 |
