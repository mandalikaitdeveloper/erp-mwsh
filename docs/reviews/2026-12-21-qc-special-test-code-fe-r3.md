# Review — qc special test, CODE fe r3

- Reviewed SHA: 548334e84 (track fe; delta `a12d04c9a..548334e84 -- apps/web/ docs/reviews/`, 11 files)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: FE track reviewed under the BE holder (Kujangga)
- Verdict: REVISE (1 medium)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] The six reported cases are fixed at 548334e84. The F18 change introduces a regression when restored cards become active again. A valid saved sampling choice can lack its plan and block Simpan.

Findings:
- id: F23
  severity: medium
  rule: BR5, BR7, AC15, final-decision BR21, T22, ui.md States
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:207-212
  evidence: Start Mulai Cek 2 on a HOLD, choose Kritis with a reason, close the unsaved draft and reopen it. The new guard uses the pre-reset HOLD context from line 118. Restoring recheck=true makes the next render FIRST (incoming-decision-forms.ts:172-198), but the guard already skipped chooseSpecial. The same omission occurs after restoring an unticked draft and ticking it again (special-test-card.tsx:99-100). The mounted query can succeed without populating specialReads. Lines 62, 117 and 335 show why the card still lacks a confirmed plan. Validation then reports “Pilih standar sampling” (incoming-decision-form.schema.ts:98-99). Choosing the same slug again skips the read at line 324.
  fix: Evaluate eligibility with the restored recheck state. Confirm retained choices when their cards become active, including on retick, while keeping hidden reads idle. Test both reopen paths with Kritis. Assert 20 Pcs, the retained reason and the submitted plan key.

Fixed check: F11 fixed. F18 fixed for hidden HOLD cards. F19 fixed for fresh sends after REVERSED, including Enter. F20 fixed for competing writes while refresh is pending or failed. F21 fixed. F22 fixed.
Coverage: [Certain] Matched the supplied delta to a12d04c9a..548334e84 and reviewed all 11 changed files. Checked the prior dispositions, T22–T24, BR16, BR17, BR22, BR23, AC40, the frontend catalog, DESIGN and testing policy. Traced draft restoration, card activation, stored photos, reversal eligibility, saved state and recovery. Checked one QCG-202612-00013 in Riwayat and GOOD 984, ISSUE 3 and Total Good 984. The security record reports PASS on 41cae595c.
### Coverage (owasp.md)
- Idempotency: no new defect found in fresh submission or retained resend handling.
- Race conditions: F23 uses the previous form state. Checked delayed reversal success and failed refresh.
- N+1: no new per-row call found. Checked the unique SPECIAL version list.
- A01 Access control / API1 / API5 / API7: no new bypass or URL input found in the changed controls.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: no new unsafe rendering found in stored test text or issue labels.
- A06 Insecure design / API6: no new competing write found in the changed reversal controls.
- A07 Authentication / API2: n/a, no authentication change.
- A08 Data integrity: F23 blocks a valid save. No duplicate posting established.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: F23. Checked hidden and restored reads, late success and stale data.
- API3 Object properties: no new client authority over quantities or status.
- API4 Resource consumption: no new unbounded request path found.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static FE delta review only. I did not run tests, gates, the browser or the design board. I could not verify runtime timing, backend enforcement or the reported mutation runs independently.

## Dispositions

| Finding | Disposition |
|---|---|
| F23 | accepted — evaluate card eligibility with the restored recheck state; confirm retained choices when their cards become active (restore into FIRST, and retick), keeping hidden reads idle; test both reopen paths with Kritis (20 Pcs, kept reason, submitted plan key) |
