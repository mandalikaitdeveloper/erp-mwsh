# Review — qc special test, CODE fe r6

- Reviewed SHA: 6c980db99 (track fe; delta `259389e58..6c980db99 -- apps/web/ docs/reviews/`)
- Reviewer: codex (Orca 1.4.314), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Team mode: FE track reviewed under the BE holder (Kujangga)
- Verdict: APPROVED — round 6 of the cap 6 (raised by the user for F26)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] F26 is fixed at 6c980db99. The accepted lot supplies the default during confirmation, preserving Kritis, its reason and the 20 Pcs plan. I found no new defect in the delta.

Findings:
No issues found.

Fixed check: F26: fixed. F23 (a)(b)(c), F18, F24 still hold: yes.
Coverage: Matched the saved delta byte for byte to 259389e58..6c980db99. Reviewed all three changed files against BR1, BR5–BR7, BR16, AC10, AC15, T22, FT05, FD06, FQ01–FQ05, DS-O04, DS-M04 and the testing policy.
- use.incoming-decision-form.ts:220–222, 300–306, 346–349, 401–429, 533 pass the shown or accepted default through confirmation. No effect watches card activation to fetch plans.
- Visual restore does not repeat F26. FIRST uses confirmed because followedLive requires an open HOLD (lines 109–112). Only FIRST sends the visual version (incoming-decision-forms.ts:401–409). Acceptance settles it against live once (lines 390–393 of the hook), without calling choose again.
- incoming-special-test.test.tsx:612–717 covers stalled and failed hidden reads, restored Cek 2, reticking, and reversal with both stable and changed marks. Assertions check 20 Pcs, the reason, slug, plan key and exact SPECIAL reads.
- The security record reports PASS at 0501f72c5. Commit 6c980db99 changes only that record.
### Coverage (owasp.md)
- Idempotency: n/a, no key or replay changes.
- Race conditions: checked the accepted default before rerender and card request identity. No new defect found.
- N+1: no additional per-row calls found. Checked distinct mounted versions and exact reads.
- A01 Access control / API1 / API5 / API7: checked canChoose and read scope. No new bypass or URL input found.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: no new rendering or interpolation of user data found.
- A06 Insecure design / API6: no new write path or authority found.
- A07 Authentication / API2: n/a, no authentication change.
- A08 Data integrity: checked the chosen version, reason and submitted plan key. No new mismatch found.
- A09 Logging and alerting: n/a, no logging change.
- A10 Exceptional conditions: checked failed, stalled and late reads. No new hidden blocker found.
- API3 Object properties: no new request fields found.
- API4 Resource consumption: no new unbounded reads found.
- API9 Inventory: n/a, no route change.
- API10 Third-party APIs: n/a, no integration change.
Limitations: Static delta review only. The dispatch prohibited tests, gates and the design board. I could not independently verify runtime timing or RED → GREEN execution.

## Dispositions

No findings. The FE CODE review loop is closed.
