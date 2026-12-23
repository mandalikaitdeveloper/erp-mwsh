# QC full inspection on main: CODE review BE, round 2

- Reviewed commit: f3f949790 (delta `git diff 61f76cc6b..f3f949790`)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only; tree clean after the review). The user allowed Codex again on 2026-12-23
- Author: claude:claude-opus-5-6
- Verdict: APPROVED (1 low)

## Dispositions

- F4: Accepted risk, low. It needs an old lot with partial decisions, of which two share one millisecond and sort the wrong way by id. New checks cannot do that (`nextCheckTime`). It changes only which lines the PO detail shows, not stock or REJECT. Follow-up for BE.

## Reply

Verdict: APPROVED
Summary: I reviewed the five-file backend delta at f3f949790 and verified the separate F3 change on feature/qc-full-inspection. F1 and the original F2 case are fixed, and I found no additional A10 violation. One low-severity historical display issue remains in the new F2 filter.

Findings:
- id: F4
  severity: low
  rule: lot-inspection BR44, BR48, full-inspection BR17
  path: apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts:98-107
  evidence: The new exception also admits a DECIDED row that references the sample. Consider a historical lot of 580 with three partial decisions. S posts 300 GOOD, zero REJECT and records 3 sample defects. B reuses S, posts 100 GOOD and 7 REJECT, and records 7 sorting defects. S and B share a millisecond with B.id < S.id. Later D reuses S, posts 170 GOOD and 3 REJECT, and has no own lines. For D, before is [B, S] and cut points to S. Line 100 restores B, line 104 accepts DECIDED, and 7 >= 3 suppresses the sample. Purchasing repeats the 7 sorting defects and their photos instead of showing the 3 sample defects. At 61f76cc6b the slice excluded B. At 87439ca0d the previous DECIDED in sample.later_decisions also excluded B. The legacy partial split is documented in apps/api/src/test/qc/incoming/incoming.split-decision.fixture.ts:11-14. New checks use nextCheckTime, limiting the impact to historical ties.
  fix: Keep the last uncorrected DECIDED boundary across all checks for RECHECK lines. For sorting lines, first select non-RECHECK rows referencing the current sample, then slice after their last DECIDED, as at 87439ca0d. Add the tied partial-decision case above alongside the two RELEASED cases and assert the line and photo identities.

Coverage: The saved diff matched git diff 61f76cc6b..f3f949790. I opened incoming-count-posting.shared.ts, reject-followup.shared.ts, incoming.recheck-issues-stock.test.ts, po.reject-followup.test.ts and the backend security evidence. I checked the round-one dispositions, AGENTS.md, CLAUDE.md, product context, testing policy, all five module documents, README SOP decisions, the full main plan and its updated ledger. I applied the backend rule catalog, relevant detail sections, code review, security review and authorization checklists.

F1: incoming-count-posting.shared.ts:369-401 checks the locked balance after reversal when the replacement posts no quantity. RELEASED, including an omitted outcome, uses the reloaded lot at lines 462-464 and the final balance at line 173. The PCS and KG tests reject 5 left for 5 waiting, preserve state, accept 6 and allow a RELEASED replacement restoring 6.
F2: Both UUID orders now retain a tied RELEASED check referencing its DECIDED sample. Keeping the DECIDED boundary for RECHECK is correct under data.md, Lines for Purchasing, rule 1. Skipping the sample globally would admit any earlier marked RECHECK in that interval. Pre-migration RECHECK rows normally lack the marker. F4 concerns a separate case with two DECIDED rows.
F3: Verified matches_sj at packages/shared/src/qc/incoming/incoming.schema.test.ts:1228 in 46a000a06 and on feature/qc-full-inspection. That fix is outside the detached backend commit.
A10: I traced lot balance writes and waiting-issue changes. Receipt starts a new lot and receipt correction requires no active checks. Counts and reversals use the checks above. Goods Issue sums HOLD lines per lot before checking the remainder. Return reversal checks the locked lot. Other returns and issue reversals restore units. Destructive samples must fit alongside a visual sample, and RECHECK must leave a positive remainder. Final decisions and whole-lot rejection close the waiting interval. Quality correction checks the restored balance against the remaining history. No additional path left a positive waiting quantity at or above the undecided balance.

### Coverage (owasp.md)
- Idempotency: not found in the delta. Checked correction scope, key, replacement outcome hash, both replay reads, unique audit key and replay, conflict and parallel coverage.
- Race conditions: not found. Checked PO, Incoming and lot lock order, version checks, unique correction source, in-transaction reread and held-lock tests. A10 uses the documented cross-table locked read.
- N+1: not found. Hand-checked batched waiting-issue reads, in-memory filtering and the one-versus-three statement-count assertions for follow-ups and photos.
- A01 Access control / API1 / API5 / API7: not found. Checked count, receive and ordered-HOLD release permissions, source lot scope, PO category, photo membership and 401/403/404 tests. No URL fetch. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Correction body limit remains in place. No configuration, CORS, headers or debug route changes.
- A03 Supply chain: n/a. No dependency or lockfile change.
- A04 Cryptography: n/a. No credential, secret or cryptography changes.
- A05 Injection: not found. Checked Prisma filters and fixed ordering. No new SQL, header or log interpolation.
- A06 Insecure design / API6: not found in the changed stock rules. Checked server-derived balances, permissions, non-posting replacements, boundary refusals and successful recovery.
- A07 Authentication / API2: n/a. No authentication or session changes.
- A08 Data integrity: found F4 in historical line attribution. Stock corrections remain append-only and transactional. No job or callback changes.
- A09 Logging and alerting: not found. Checked correction audit and activity log after success, replay suppression and sanitized reason. No alerting change.
- A10 Exceptional conditions: not found. The new guard returns 400 QC_STATE_INVALID before reversal writes or invalid sampling calculations. Refusal tests compare saved state.
- API3 Object properties: not found. Checked strict shared correction input, validated actor-independent fields and mapped PO response. F4 affects which historical lines appear within the authorized PO.
- API4 Resource consumption: not found. Checked the single replacement limit, existing body cap and in-memory filter over already loaded checks. No new list or per-row read.
- API9 Inventory: n/a. No endpoint or public surface change.
- API10 Third-party APIs: n/a. No third-party request or response handling changes.

Limitations: Read-only static review. I ran no tests or gates. The supplied ledger records 27 and 40 passing tests for the changed files. At cc83b3e3d the API suite passed 11,089 of 11,090. The ledger attributes the failure to a local PO prefix and records 14 of 14 passing after clearing it. Migration, web logic and UI, typechecks, parity and security passed per supplied evidence. I could not establish whether production contains the historical tie in F4. Team lookup could not reach origin/main.
