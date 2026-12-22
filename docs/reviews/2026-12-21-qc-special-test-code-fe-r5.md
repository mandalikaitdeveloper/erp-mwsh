# Review — qc special test, CODE fe r5

- Reviewed SHA: 259389e58 (track fe; delta `3a532eefa..259389e58 -- apps/web/ docs/reviews/`)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: FE track reviewed under the BE holder (Kujangga)
- Verdict: REVISE (1 medium) — round 5 of the cap 5
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] F24 and F25 are fixed at 259389e58. One new path can discard a restored sampling choice and its reason when the default changes during a HOLD.

Findings:
- id: F26
  severity: medium
  rule: BR5, BR7, AC15, final-decision BR21, T22
  path: apps/web/src/features/qc/incoming/use.incoming-decision-form.ts:425
  evidence: Extend incoming-special-test.test.tsx:695–710. Keep the draft with Kritis and its reason. Make Kritis the default when reopening on HOLD. Reverse the HOLD and restore Uji Khusus as default before clicking “Tampilkan Rencana Terbaru”. Line 397 correctly retains Kritis against the new default. Line 416 schedules setConfirmed(live), but confirmKept immediately calls chooseSpecial using the previous render’s specialDefault (lines 118, 303, 345). It still equals Kritis. Lines 349–353 and 332–333 then clear the slug and reason. The card now uses 13 Pcs instead of 20. Simpan sends the default key without the chosen version or reason (incoming-decision-forms.ts:368–376).
  fix: Pass the accepted default slug from live.lot.special_plan through confirmKept to chooseSpecial, or confirm the already settled choices without settling them twice. Extend the reversal test with this mark change and retain the savesKritis assertions.

Fixed check: F24 fixed. F25 fixed. F23 and F18 still hold: yes for restored Cek 2, retick and stalled or failed hidden reads.
Coverage: [Certain] Matched the saved delta byte for byte to 3a532eefa..259389e58. Reviewed both source files, both tests and the security record. Checked FT05, FQ01–FQ05, DS-O04, DS-M04, testing policy, T21–T22 and BR1, BR5, BR7, BR16. Traced restore, card removal, reset, retick, plan acceptance and request conversion. The security record reports PASS at 498f715cb.
### Coverage (owasp.md)
- Idempotency: n/a, no key or replay change.
- Race conditions: F26. Checked retained card keys and the default used before the next render.
- N+1: no new per-row HTTP pattern found. Checked mounted version deduplication and query keys.
- A01 Access control / API1 / API5 / API7: checked canChoose and scoped reads. No new bypass or URL input found.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: no new rendering of untrusted text found.
- A06 Insecure design / API6: no new write or authority found.
- A07 Authentication / API2: n/a, no authentication change.
- A08 Data integrity: F26 can replace the chosen plan and drop its reason.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: checked failed, stalled and late reads. No new hidden save blocker found.
- API3 Object properties: no new client-controlled fields found.
- API4 Resource consumption: no new unbounded request path found.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static delta review only. The dispatch prohibited tests, gates and the design board. I did not reproduce F26 in a browser or independently verify runtime results.

## Dispositions

| Finding | Disposition |
|---|---|
| F26 | accepted — the cap was reached with this medium open; the user chose on 2026-12-22 to raise the FE cap to 6 for F26 only: one fix dispatch, then round 6 on its delta |
