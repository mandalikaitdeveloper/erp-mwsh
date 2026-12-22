# QC full inspection on main: PLAN review, round 1

- Reviewed commit: adf67c0a7
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (1 high, 8 medium, 1 low)

| ID | Disposition |
|---|---|
| F1 | Accepted. `sortableHold` is in T12, M4, and M5 case 1 |
| F2 | Accepted. M5 case 6 |
| F3 | Accepted. `startingCheck` and its tests move to T19 (M7) |
| F4 | Accepted. T5 is one lock commit with every gate, T6 the reset and the fork SHA, T7 the hand-off; the PRD row has an owner |
| F5 | Accepted. M1 has a commit and path list per task and an "Out" list; the map has the present task IDs |
| F6 | Accepted. M1 lists the names and data of `main`, the FG audit detail, and a grep; T10 and T17 test them |
| F7 | Accepted. The port has six layer tasks with tests that fail first; I7 has a probe in T5 and a test in T8 (M6) |
| F8 | Accepted. T20 owns the issue tests and the PO follow-up test, with AC39 and AC43 |
| F9 | Accepted. M2 names both values, their callers, and the cases where they differ |
| F10 | Accepted. `frontend-design` and `frontend-auth` added; T20 checks the matrix and the loading states |

## Reply of the reviewer

```text
Verdict: REVISE
Summary: [Certain] The plan omits the move guard for AC48 and retains tests that contradict BR19. T14 also depends on form initialization assigned to T15. The port needs explicit file dispositions, a single verified contract SHA, and executable regression checks before hand-off.

Findings:
- id: F1
  severity: high
  rule: BR4, BR19, AC48, S10
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:52
  evidence: T9 and M4 omit API/incoming/incoming.full-inspection.service.ts. At 131d1fa4d:90–94, sortableHold passes the sample and raw lot.hold_qty to assertFullSortOffered. With 5 waiting issues, a sample of 995 still compares below 1,000. A direct move can open a sort even after the choice guard is fixed.
  fix: Assign sortableHold to T9 and M4. Derive the eligible rest from locked history for both writes. Test both POSTs for 422 QC_FULL_INSPECTION_NOT_OFFERED and unchanged orders and stock.
- id: F2
  severity: medium
  rule: BR19, T05, L234
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:52
  evidence: T9 omits AT/qc/incoming/incoming.special-test-followup.test.ts. At 131d1fa4d:82, saveAc25 records one visual issue plus 13 destructive units. Lines 308–326 and 395–399 still expect GOOD 987, REJECT 0 or a handover of 987. Lines 408–418 debit all 17 remaining units despite one waiting issue. These tests can pass T8 and fail T9.
  fix: Assign these regressions to T9. Assert GOOD 986 and REJECT 1 where applicable. Adapt loan, return, status and handover checks. Keep a separate zero-waiting fixture for AB10 and test the refused full debit under A10.
- id: F3
  severity: medium
  rule: BR19, BR20, AC47, FQ02
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:57
  evidence: T14 requires an empty Cek 2. M4 assigns startingCheck to T15. At 7807ca501, WEB/incoming/use.incoming-decision-form.ts:176–178 uses incoming-decision-forms.ts:238–258 to copy RECHECK lines independently of the saved draft. WT/incoming/incoming-decision-defects.test.tsx:131–146 explicitly expects that copy. Clearing the draft still restores the five issues.
  fix: Move the quality-check initialization change and its conflicting component and schema tests into T14. Verify AC47 after reopening, a 409 refresh and correction. Preserve the distinct HOLD and quantity cases.
- id: F4
  severity: medium
  rule: H07, L111, L247, flow §6.2
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:48
  evidence: T5 and T6 split the shared lock. T7 combines AT/setup.ts with the SHA hand-off. The first check:parity is T15. Lines 104–107 give the PRD row to docs although T5 writes it. A fork at the shared SHA can miss the reset. A fork at T7 includes apps/api/src in the lock.
  fix: Make one additive migration, enum, schema and calculator lock task. Run shared gate, check:parity and both typechecks there. Assign the status row explicitly. Record the lock SHA separately from the reset commit. Apply N14 to the new task IDs. Give BE the reset before its first order test and name a runnable reset check and API typecheck.
- id: F5
  severity: medium
  rule: M1, L007, L268
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:86
  evidence: The cumulative diffs repeat the Prisma, shared and setup changes. They also contain the superseded plan, module docs, reviews, security records and docs/lessons/{README,L639,L640,L641} files. Several have no disposition under lines 104–108. The 131d1fa4d diff for AT/qc/internal/goods-issue.special-test.test.ts changes imports and fixture setup only. M1 asks to move nonexistent new cases. Lines 23 and 70 rely on sections outside N1–N20 of the replaced plan.
  fix: Define a path allowlist per source and task. Take the common contract and reset once, BE paths from 131d1fa4d and web paths from 7807ca501. Use only the four-file incremental delta for T13 review input. Exclude historical records and staging-only fixture changes explicitly. Recreate security evidence on main. Compare each file manifest to its dispositions. Include the current BR1–18, AC1–35 and AB1–11 test map with current task IDs.
- id: F6
  severity: medium
  rule: M1, S10, A09
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:23
  evidence: Main API/incoming/internal/incoming-count-posting.shared.ts:256 includes posting.fgs in the audit payload. The 131d1fa4d hunk adds full_count without that detail. Taking the source payload silently loses the FG audit data. At 7807ca501, incoming-detail-view.tsx:110,181 uses DELIVERY_NOTE and delivery_note_number/date. Main incoming-detail.tsx:115,183 uses SURAT_JALAN and sj_number/date. New extracted files can import staging assumptions without a conflict.
  fix: Add the main-specific translations and preservation checks to M1. Keep the FG audit detail alongside full_count, the main FG quantity guard, effectiveLotUnit, RM fields and SJ fields. Test the count audit payload and rendered SJ data. Check newly added files as well as conflict resolutions.
- id: F7
  severity: medium
  rule: T05, FQ01, feature-plan rules 1 and 3
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:48
  evidence: T5 claims I7 verification before T8 creates the migration test. Line 82 maps it only to T5. T8 and T12 combine several layers and allow a ledger reason in place of any passing ported test. Neither names a failing-first check for the ported logic. A missing applicable test can satisfy that wording.
  fix: Separate the port into green layer tasks with named failing-first tests and checks. Give I7 a runnable pre-lock SQL probe or move its test proof explicitly to T8 and update the map. Require passing evidence for every applicable case. Limit exclusions to identified staging-only cases and record equivalent main coverage.
- id: F8
  severity: medium
  rule: L217, L268, FQ02
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:58
  evidence: T15 requires AC46 in Goods Issue and Balik Pengembalian but lists only WEB/incoming and WT/incoming. The dialog tests live under WT/issue. Lines 77–79 omit rendered AC39 and AC43. AC42 covers the print only. The QC test filter excludes apps/web/src/test/purchase/po/po-reject-followups.test.tsx:55–77.
  fix: Assign the issue dialog and detail tests to T15. Verify the 995 refusal, 994 success and reversal boundary. Add rendered checks for 998/2 after replacement and refusal of 10/10 without a plan. Link or extend the PO line and photo test, add its path to FE ownership as needed, and run it explicitly.
- id: F9
  severity: medium
  rule: BR19, D07, T05
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:89
  evidence: M2 specifies one carried quantity. Data.md:122–132 distinguishes the whole carried quantity for startDecisionQuantities from the waiting quantity for plans, bounds, BR4 and A10. After posting five issues and returning an older loan to HOLD, carried remains five but waiting is zero. T6 lacks an explicit case proving both projections. T9 checks the return limit without explicitly checking the new plan basis.
  fix: Specify how the shared history calculation supplies each projection and which callers use it. Test the divergent values after DECIDED, restoration after correction, and zero for Cek lagi. Check the visual and special plan keys and bounds on detail, chosen version and save.
- id: F10
  severity: low
  rule: FU10, FS01, FQ04
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:55
  evidence: T12–T15 change dialogs, loading states and access-dependent actions. The skill lists omit frontend-design before frontend-ui and omit frontend-auth for the move and correction controls.
  fix: Name the screen design and authorization skills on the affected tasks. Include the existing permission matrix, loading states and visual evidence in verification. Keep browser checks subject to user approval.

Coverage: Reviewed adf67c0a7 against approved design b03a44701 and design r5. Read AGENTS.md, CLAUDE.md, product context, all five full-inspection module documents, Codebase findings, SOP decisions, the full main plan and N1–N20. Checked T1–T23, ownership, dependencies, lock, commands in root and workspace manifests, BR1–20, AC1–48 and AB1–12 mapping. Compared the four source file lists from 92821e287 and inspected relevant migration, shared, API, web and test hunks. Applied the backend and frontend catalogs, auth, review and security checklists, DESIGN screen rules, discovery and testing policy.
### Coverage (owasp.md)
- Idempotency: not found. Checked move key scope, replay, changed payload, concurrent requests and uncertain retries in N12 and N17.
- Race conditions: not found. Checked I5 locking, held-lock tests and both execution orders for Goods Issue against RECHECK.
- N+1: not found. Checked M4 batched PO history, T9 fixed query count and the incoming service exact apiFetch call assertions.
- A01 Access control / API1 / API5 / API7: not found. Checked release, PO read, category access, 401/403/404, photo membership and absence of user-selected remote URLs.
- A02 Misconfiguration / API8: not found. Checked incoming body limits and unchanged application middleware.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: not found. Checked bounded input, tagged database reads and shared print rendering.
- A06 Insecure design / API6: found F1. A direct move can bypass the eligible-rest rule.
- A07 Authentication / API2: not found. Checked application authentication, replay authorization and revocation cases.
- A08 Data integrity: found F1, F2, F3 and F9. Checked waiting issues, posting, correction, draft recovery and quantity conservation.
- A09 Logging and alerting: found F6. Checked the main FG audit payload and one activity log per move.
- A10 Exceptional conditions: found F3 and F8. Checked stale drafts, correction, refused debits and recovery messages.
- API3 Object properties: not found. Checked strict move DTO and server-controlled quantities and state.
- API4 Resource consumption: not found. Checked the 500-box bound and photo and reason limits.
- API9 Inventory: not found. Checked T18 Postman validation and absence of new public integration routes.
- API10 Third-party APIs: n/a. No new external API consumption.

Limitations: Static PLAN review only. No repository writes, fetch, tests, gates, database or browser checks. Used local origin/main team data to preserve read-only access. A10 and pending execution fields remain reserved for the start bundle or execution.
```
