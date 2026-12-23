# PLAN review of QC full inspection, round 1

- Reviewed commit: `fa8099fe5`
- Reviewer: codex (Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: REVISE
Summary: [Certain] The proposed hand-off can fail before BE and FE reach their fixes. The plan also contradicts the duplicate-order contract and leaves gaps in permission, retry, database and screen verification.

Findings:
- id: F1
  severity: high
  rule: L111, L247, L228
  path: docs/plans/2026-12-22-qc-full-inspection.md:59-62,146-150
  evidence: T6 checks both apps before T8 changes their shared rules. T7 and T8 are sibling commits. T9 records a lock without rechecking the final shared code. T9 also claims the PRD and plan under contract, although T5/T23 and the docs ownership row claim these records. The hand-off row cannot supply another code commit. See feature-plan/SKILL.md:99-102,139-145 and docs/team.md:343-344.
  fix: Identify one final ARC lock commit with the shared changes, migrations, enum, contract-locked PRD status and both app checks. Keep the ARC reset preparation separate and order it explicitly. Reserve the ledger for recording the resulting SHA. Give the PRD one ARC writer on the integration branch throughout.

- id: F2
  severity: high
  rule: D13, T05, L290
  path: docs/plans/2026-12-22-qc-full-inspection.md:59-63,107-108
  evidence: T7 requires test:migration before T10 adapts apps/api/src/test/migration/qc-check-outcome.migration.test.ts:19-26,56-62. Its probe copies current CHECKs and inserts a new reasonless RECHECK. I6 NOT VALID still checks new inserts. The contract checks also require this suite (orchestrator/references/worker-spec.md:107).
  fix: Schedule a BE-owned compatibility preparation before I6 lands. Supply the reason in both valid and deliberately invalid RECHECK probes so each still tests its intended constraint. Keep the historical reasonless record in a pre-migration fixture. Name the two QC reset paths in a separate API test command, since test:migration runs only src/test/migration (apps/api/package.json:30).

- id: F3
  severity: high
  rule: L148, L174
  path: docs/plans/2026-12-22-qc-full-inspection.md:24-35,63,128-130,147
  evidence: At origin/staging:apps/api/src/test/migration/qc-audit-event-type-main-values.migration.test.ts:15-21,68-81, the historical rebuild and the fully migrated database must both equal the same 27 labels. FULL_INSPECTION_ORDERED breaks the live assertion. The BE whitelist excludes this file. SH/incoming/incoming.schema.test.ts:85 also checks length 25 here, versus 27 at staging:89.
  fix: Include the staging test in BE preparation and ownership. Preserve the historical label assertions and test the live database against the current exact set separately. Amend N8 and T5 to check both enum assertions on the back-merged base.

- id: F4
  severity: high
  rule: L121, L212, T05
  path: docs/plans/2026-12-22-qc-full-inspection.md:59-64,70,109-118
  evidence: I6 and T8 enforce the new RECHECK rules before either consumer switches. API incoming-decision-rules.shared.ts:263-264 and web incoming-decision-form.schema.ts:158 call the shared validator directly. API incoming.decision-hold.test.ts:229-249 saves reasonless RECHECKs. Web incoming-decision-form.schema.test.ts:93-100 accepts eight at Re without a reason. The BE QC baseline and FE gate exercise these tests before T11/T17. Only named type errors qualify for the baseline exception (feature-execute/SKILL.md:65-71, worker-spec.md:108-109).
  fix: Stage compatible fixture changes under their owners before enforcing I6. Make new shared behavior opt-in until each track switches its caller and assertions together, or give an equivalent green sequence. Prove both track baselines at the fork. Do not waive failing behavior tests.

- id: F5
  severity: high
  rule: L115, L247
  path: docs/plans/2026-12-22-qc-full-inspection.md:67,70,128-129,147-148
  evidence: T14 requires a green web typecheck in the BE worktree. T17 fixes the missing audit label in the separate FE worktree. Even if T17 finishes first, BE still has the incomplete Record in apps/web/src/features/qc/components/qc-labels.ts:127.
  fix: Verify API types in T14. Check RPC consumers against the documented baseline there and require a green web typecheck on the integrated branch with T17.

- id: F6
  severity: medium
  rule: T01, S11, D14
  path: docs/plans/2026-12-22-qc-full-inspection.md:67
  evidence: T14 expects 409 for a second order. Approved api.md:71,74,78 distinguishes a new key at current versions (400 QC_STATE_INVALID), stale versions (409 STALE_VERSION), and a true replay (first result).
  fix: Separate the three cases and changed-payload 409. Assert exactly one order and FULL_INSPECTION_ORDERED event, both versions incremented once, unchanged BA and no Goods Issue (flow.md:39).

- id: F7
  severity: medium
  rule: T05, L234, L268
  path: docs/plans/2026-12-22-qc-full-inspection.md:64,70-71,114-118
  evidence: N4 says to move failed samples below Re. In AT/qc/incoming/incoming.special-test.race.test.ts:30-45,64-75 the sole issue is one destructive failure at Re 1. Zero leaves no issue and the schema permits only Release (incoming-decision.schema.ts:146-163). Reducing 13 to zero also loses the 13 versus 14 bound in incoming.special-test.test.ts:165-173. Lines 204-215 assert the old AC43 outcome. WT/incoming/incoming-decision-form.schema.test.ts:354-381 uses these cases for bounds and photo rules too.
  fix: Map each displaced assertion to a legal fixture. Preserve the original boundary with a permitted outcome and reason. Use a below-Re visual issue with a passing destructive test where RECHECK is needed. Separately test refusal for a special-only failure at Re, including non-destructive tests. Cover restarted Release and HOLD with recheck_reason as well as both reasons for restarted RECHECK.

- id: F8
  severity: high
  rule: S05, FS12, FQ08, L230
  path: docs/plans/2026-12-22-qc-full-inspection.md:70-73,137-138
  evidence: ui.md:114,138-148 permits a quantity move without receive. WEB/incoming/components/incoming-detail.tsx:85-93,136-142 omits the count action without receive. incoming-lot-work.tsx:51 exposes the follow-up only through that action. The page also coordinates uncertain writes and reloads at incoming-detail.tsx:87-92,348-364. No task owns that file. A card inside the existing count dialog cannot satisfy this role.
  fix: Assign the page wiring and its integration tests to FE. Expose a move action independently of count posting, with category read and release. Test opening it from detail without receive, while count/result/correction remain inaccessible. Include the move in the page lock and recovery after close.

- id: F9
  severity: medium
  rule: L007, L217, L268
  path: docs/plans/2026-12-22-qc-full-inspection.md:70-73,87-103
  evidence: The map lists service or logic proofs alone for screen cases AC3, AC9, AC11, AC19, AC22, AC25, AC28 and AC32-34. AC26 only checks retention of boxes. AC5 is exclusively the three-box quantity case, although T11 and T18 call it quality. T18 asks for AC20/31 history before T20 implements its labels. T18 also precedes the quantity move surface for AC29.
  fix: Map each rendered clause to a named UI test at the commit that provides it. Include the photo/reason errors, 991/9 and 830/170 final proposals, refusal of 992, supervisor-only override, 995→996 and shortage 4, blocked correction and restored steps. Cover both AC29 variants. Keep dialog assertions in T18/T19 and detail/history assertions in T20. Give BR4 separate API and UI cases for no plan, full visual coverage and the KG boundary.

- id: F10
  severity: medium
  rule: L007, L217, L268
  path: docs/plans/2026-12-22-qc-full-inspection.md:61,72-73,90-98
  evidence: T20 names the print files but omits AC10 and limits AC16 to the empty BA line. ui.md:76-79,121-127 also requires the quantity wait, both result lines, move account/time/reason and the full-count report. AC15 exercises quality only. A count BA whose original 998 becomes 995 after the result would evade these checks. T8 omits the promised shared examples AC24 and AC33 (README.md:132,141).
  fix: Add explicit rendered history, step and print assertions for both checks. Compare BA action, held quantity and findings through move, result and correction, including the A7 exceptions. Check the quantity report text and checked quantity in the quality report. Add T8 cases for 987 minus 3 and reversal back to a plain HOLD.

- id: F11
  severity: high
  rule: S05, T01, T11, L268
  path: docs/plans/2026-12-22-qc-full-inspection.md:64-67,103,121-127
  evidence: Only T11 lists AB4, before the result and count handlers. T13 mentions receive but omits other-category choice, result and correction cases. AB6 only covers staff sorting a plain HOLD. AC25 covers the held 998 only. In incoming-count-posting.shared.ts:110-130 an omitted outcome defaults to RELEASED and a changed quantity bypasses the held-quantity guard. An unflagged 1000 after held 998 must fail under an order.
  fix: Test api.md:35-47 by role and locked state in T11-T14. Include cross-category refusal without writes, mismatched Incoming/lot 404, both result kinds on plain HOLD (403/400) and no HOLD (400), changed and omitted-outcome counts, supervisor Release/rejection, and invalid replacement rollback for either role. Assert exact status and code. Test reversal alone reopening a full-count order.

- id: F12
  severity: medium
  rule: S11, T07, T08, H06
  path: docs/plans/2026-12-22-qc-full-inspection.md:64-67,119-120,139-140
  evidence: T14 lists replay, payload change and a race against Cek lagi. None proves simultaneous identical moves or actor scoping. AB9 changes an ordinary HOLD. It does not isolate full_count in count corrections or recheck_reason and checked_qty in decisions. API/incoming/incoming.service.ts:446 delegates the correction hash to countItemHash, which enumerates fields explicitly (incoming.count.service.ts:38-49). An omitted field could return the wrong stored result.
  fix: Add same-key concurrent sends, one durable effect, replayed true and per-actor isolation. Vary each new field alone, also in replacement counts. Use stored pre-change requests and responses for decisions, counts and corrections. Include an old reasonless failed RECHECK with stale versions and prove no reposting. Tie N13 to T10/T11/T13 and test timestamp order with the clock frozen.

- id: F13
  severity: medium
  rule: D13, T05, L268
  path: docs/plans/2026-12-22-qc-full-inspection.md:63,139-140
  evidence: One bad row per invariant can pass with several guards missing. For example, a mismatched sum on a new count does not exercise an extra line inserted later. Updating a result does not exercise NEW-only promotion of a plain row. See data.md:79-92.
  fix: Split I1 owner/reason, I2 HOLD/sample/freeze, I3 outcome/null/no lines/sum and both deferred triggers, I4 positivity/result/reference, I5 kind/lot/latest active owner/sample/time, I6 null/blank and legacy survival, and I7 OLD/NEW mutations. Assert the intended constraint or trigger at the proper transaction boundary. Include valid header followed by lines, and replacement after correction.

- id: F14
  severity: medium
  rule: D09, D14, T09, S13
  path: docs/plans/2026-12-22-qc-full-inspection.md:65,73,121-124
  evidence: N6 covers the writes per HOLD credit. API/issue/issue.service.ts:232-235 skips the detail check for every non-special issue. AC23 only exercises a destructive issue. AB8 checks writes. A non-special issue could still offer Balik when the server refuses it. Returns select a subset of locked items at lines 445-471. Checking all locked lots would wrongly block an unrelated partial return.
  fix: Cover the GET projection and the writes with a bounded read of relevant lot IDs. Use source_condition for reversal and returnCondition for the submitted return lines. Test LOT_SORTED on an ordinary HOLD debit, LOT_DECIDED precedence, unaffected lines, stale versus current versions, and recovery after correcting the result. Record the query review for both detail paths.

- id: F15
  severity: medium
  rule: FS10, FS12, FQ08
  path: docs/plans/2026-12-22-qc-full-inspection.md:70,73,137-138
  evidence: N12 reduces FQ08 to a saved replay and a rejected resend. A generic 422 or 429 must remain uncertain. A post-replay domain refusal unlocks the form (api.md:81-90). An unspecified rejected resend cannot prove both. T20 does not name the return/reversal recovery checks. See frontend-dev-flow/references/rules.md:130,132,145.
  fix: Link N12 to T17 and T20. For each affected hook identify existing or new cases for first refusal, exact replay, both rejection classes, offline identity change with zero sends and failed or paused refresh after success. Verify the attempt survives dialog closure and key renewal occurs only when safe.

- id: F16
  severity: medium
  rule: L007, L234, H06
  path: docs/plans/2026-12-22-qc-full-inspection.md:58,76-78,131-132
  evidence: N9 and T25 cover only five final-decision rules. final-decision/README.md:279 also permits a fresh check after a Hold. special-test/README.md:187-188,239-240 describes pre-final reversal and the old special-only outcome. The new order, A5 and BR15 change those paths. The planned records also omit the mandatory reload notice for older clients in api.md:97-98 and ui.md:169-170.
  fix: Add the affected predecessor rule pointers and replacement proofs to T5, T23 and T25, preserving historical decisions. Assign the notice and coordinated API/web deployment check to the staging release hand-off. Keep the staging-only PR and the stop before push.

- id: F17
  severity: low
  rule: L227, L319
  path: docs/plans/2026-12-22-qc-full-inspection.md:59-73,105-140
  evidence: N2-N8 and N11-N13 mostly give symbols without source lines. T20 omits N10 and N12. T10/T11/T13 omit N13. Several rows end with bare typecheck. The security script defaults to main without --base (scripts/check-security-quality.ts:307-309).
  fix: Link each applicable note from its task, cite current path and line, and spell out app-specific typechecks and security arguments using the approved staging base.

Coverage: Read the full plan at fa8099fe5, T1-T28, dependencies, ownership, execution context, ledger, N1-N13 and all five approved full-inspection documents. Traced BR1-BR17, AC1-AC34, AB1-AB10, I1-I7 and the SOP decisions. Checked final-decision and special-test precedents, shared calculations and schemas, Incoming handlers, locking, posting, views, hashing, corrections, Goods Issue paths, migrations, resets, fixtures, FE forms, dialogs, hooks, history and prints. Compared the local origin/staging refs for lot locks, unit checks, plan input, count fields, migrations and enum consumers. Checked package scripts, API test runner, Vitest globs, Postman path, prompt-review, feature-plan and plan-checks, team/flow, product context, design, testing and layer review rules. Paths using SH, API, AT, WEB and WT follow plan lines 49-50.

### Coverage (owasp.md)
- Idempotency: found F6, F12, F15 on move, corrections and lost replies.
- Race conditions: found F12, F14 on identical sends and locked item selection. Checked the five flow.md races.
- N+1: found F14 on bulk guarding and detail verification. T17 names the exact move call.
- A01 Access control / API1 / API5 / API7: found F8, F11 on category, role and lot scope. No user-directed URL.
- A02 Misconfiguration / API8: not found in the described deployment and route configuration.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: not found in the planned strict DTOs and static migrations. No dynamic SQL proposed.
- A06 Insecure design / API6: found F7, F11, F14 on rechecks and state transitions.
- A07 Authentication / API2: not found. T14 names protected-route 401 and 403 tests.
- A08 Data integrity: found F2-F4, F10, F12-F14 on migrations, history and stock.
- A09 Logging and alerting: found F6 on durable event verification. T14 separately checks activity logging.
- A10 Exceptional conditions: found F6, F11, F15 on status, rollback and uncertain saves.
- API3 Object properties: found F11-F12 on conditional fields and correction payloads. T6 checks strict inputs.
- API4 Resource consumption: found F14 on batch reads. Checked the KG limit and existing photo limits.
- API9 Inventory: not found. T14 and T23 cover the route and Postman collection.
- API10 Third-party APIs: n/a, no new external consumer.

Limitations: Static PLAN review only. No files were changed. No tests, builds or gates were run. The future back-merge was unavailable. Staging-specific evidence uses local origin/staging 50e233fcc and requires T5 confirmation. Start-bundle defaults and pending execution fields were excluded.

## Disposition

| ID | Decision | Fix |
|---|---|---|
| F1 | accepted, one part changed | T6 is the one lock commit with migrations, enum, schemas, rules, and the PRD row; T9 only records its SHA. The reset stays in the lock commit, because a `TRUNCATE` of a missing table fails (N14) |
| F2, F4 | accepted | new BE preparation T7 before the lock; the BR15 rules start in T11 and T17 (N2, N14). The code also drops the reason of a Cek ulang today (`incoming.decision.service.ts:300`) |
| F3 | accepted | the `staging` audit test is in T7 and in the BE paths; N8 names both counts |
| F5 | accepted | T14 accepts only the label error; T23 checks the merged branch |
| F6 | accepted | T14 separates 400, 409, the replay, and the changed payload |
| F7 | accepted | replacement table in N4 |
| F8 | accepted | new FE task T8 owns the detail page and the move |
| F9, F10 | accepted | the map splits API and UI proofs; N19 lists the rendered cases per task |
| F11, F12 | accepted | N17 and N18 |
| F13 | accepted | N16 |
| F14 | accepted | N6 covers the detail read, line scope, and query count |
| F15 | accepted | N12 lists seven cases per hook |
| F16 | accepted | N9 adds final-decision BR13 and four special-test rows; the release notice goes to T28 |
| F17 | accepted | notes have code lines; typecheck and security commands are written out |
