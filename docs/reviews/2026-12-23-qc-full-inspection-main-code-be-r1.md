# QC full inspection on main: CODE review BE, round 1

- Reviewed commit: 61f76cc6b (`git diff 87439ca0d..61f76cc6b -- apps/api`, and the contract commit 87439ca0d)
- Reviewer: antigravity:gemini-4-neon-high (Orca worker, detached review worktree, read-only; tree clean after the review)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (1 high, 2 low)

## Dispositions

- F1: Accepted (A10, AC44). `correctCount` skips the check for each replacement, and `assertCountAllowed` runs it only for a RELEASED count. A replacement of HOLD or RECHECK posts nothing, so the balance after the reversal is final. The rule of data.md does not change.
- F2: Accepted, low. The cut at the last DECIDED must not find the sample of the decision itself.
- F3: Fixed before this reply: 46a000a06 on feature/qc-full-inspection.

## Reply

Verdict: REVISE
Summary: Reviewed all 63 changed and added files across commits 87439ca0d, b027cd734, and 61f76cc6b (contract, migration, test reset, BE services, and tests). One high-severity A10 bypass exists in correctCount when a count correction includes a HOLD or RECHECK replacement, allowing hold_qty to drop to or below waiting_issue_qty (committing broken state on non-PCS lots or throwing HTTP 500 RangeError on PCS or smaller lots). Two low findings remain: an equal-millisecond historical edge case in defectsOf and a staging field name leak in incoming.schema.test.ts.

Findings:
- id: F1
  severity: high
  rule: D12, T11, A10 (AC44)
  path: apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:399
  evidence: In correctCount (line 399), assertWaitingIssuesRemain runs only when !replacement && count.delta_qty.gt(0), relying on postCount to validate the final balance when replacement is present. However, postCount -> assertCountAllowed (line 173) runs assertWaitingIssuesRemain only when outcomeOf(item) === "RELEASED". When replacement[0] has outcome "HOLD" or "RECHECK", postCount delegates to postCheck without moving stock, leaving hold_qty reduced by count.delta_qty. Scenario: receive lot with received_qty = 5 -> post RELEASED count of 100 (delta_qty = +95, hold_qty = 100) -> post quality RECHECK with 5 visual issues (waiting_issue_qty = 5; hasDownstream is false and assertCountCorrectable allows count correction) -> call POST /qc/incoming/:slug/corrections (correction_kind = "COUNT") with replacement count_items[0] having outcome "HOLD" or "RECHECK" (e.g., 98 units). Line 399 is skipped, line 444 drops hold_qty to 5, and line 173 is skipped. On a non-PCS lot (e.g., KG) with received_qty = 5, computeSamplingPlan returns NOT_APPLICABLE before checking lotQty < 1, so the transaction commits HTTP 200 with hold_qty = 5 <= waiting_issue_qty = 5 (violating A10). On a PCS lot with a published standard (or any lot with received_qty < 5, even KG), storeResult -> planQuantity passes "0.00" or negative decimal text to computeSamplingPlan, throwing an unhandled RangeError (HTTP 500 at sampling-plan.calc.utils.ts:89 or :135) instead of 400 QC_STATE_INVALID.
  fix: Guard line 399 whenever the reversal lowers hold_qty and the replacement does not post stock: change `if (!replacement && count.delta_qty.gt(0))` to `if ((!replacement || outcomeOf(replacement[0]) !== "RELEASED") && count.delta_qty.gt(0))`. Add service/route tests in incoming.recheck-issues-stock.test.ts for count correction with HOLD and RECHECK replacements when waiting_issue_qty >= received_qty (covering both PCS and KG lots).

- id: F2
  severity: low
  rule: D07
  path: apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts:95-100
  evidence: At 87439ca0d, defectsOf built `before` from `sample.later_decisions`, which excluded `sample` itself. At 61f76cc6b, `before` reads all `lot.decisions` ordered by `[{ created_at: "asc" }, { id: "asc" }]` (line 71) and slices `checks = before.slice(before.map((check) => check.result).lastIndexOf("DECIDED") + 1)` (line 98). On a pre-migration lot where a partial `DECIDED` sample decision (`sample.result === "DECIDED"`, `sample.sample_decision_id === null`) shares the exact millisecond `created_at` with a later check C1 (`sample_decision_id = sample.id`, `C1.created_at === sample.created_at < decision.created_at`) and random UUID `C1.id < sample.id`, `before` orders `[C1, sample]`, `lastIndexOf("DECIDED")` matches `sample`, and `checks` drops C1 (losing its defect lines and photos compared to 87439ca0d). New rows cannot trigger this because nextCheckTime enforces strictly increasing created_at per lot.
  fix: Exclude `sample` itself from the DECIDED cut-point lookup on line 98 (for example: `const cut = before.findLastIndex((check) => check.result === "DECIDED" && check.id !== sample?.id); const checks = before.slice(cut + 1);`), since by FK causality `sample` always precedes checks referencing `sample_decision_id`.

- id: F3
  severity: low
  rule: T03 (plan M1)
  path: packages/shared/src/qc/incoming/incoming.schema.test.ts:1228
  evidence: The AC21 test fixture sets `matches_delivery_note: true` (the staging column name) instead of main `matches_sj: true`. The test passes only because `...lot.counts[0]` supplies `matches_sj: false` and QCIncomingCountResponseSchema strips unknown keys, silently dropping the intended field value.
  fix: Replace `matches_delivery_note: true` with `matches_sj: true` at packages/shared/src/qc/incoming/incoming.schema.test.ts:1228.

Coverage:
Checked governance and docs: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/conventions/testing-policy.md, .agents/skills/backend-dev-flow/references/rules.md, .agents/skills/backend-dev-flow/references/rules/owasp.md, backend-code-review/SKILL.md, backend-security-review/SKILL.md, backend-auth/SKILL.md, docs/modules/qc/full-inspection/{README,data,flow,api}.md (including feature/qc-full-inspection Clarifications 2026-12-23 BE-SEC-01 and data.md updates), docs/plans/2026-12-22-qc-full-inspection-main.md, docs/reviews/2026-12-22-qc-full-inspection-main-be-security.md, and SOP decisions table in README.md.
Checked all 63 changed/new files in 87439ca0d~1..61f76cc6b in full:
- Contract and migration (18 files): apps/api/prisma/migrations/20261222090500_qc_full_inspection/migration.sql, apps/api/prisma/schema.prisma, docs/prd/README.md, apps/api/src/test/setup.ts, packages/shared/src/enums.ts, packages/shared/src/qc/incoming/{count-calculation,decision-calculation,final-decision-calculation,incoming-count.schema,incoming-decision.schema,incoming.schema}.ts + all 6 test files, packages/shared/src/qc/issue/issue.schema.ts + test.
- Production BE files (16 changed + related cross-checked files): reject-followup.shared.ts (diffed against 87439ca0d), incoming.{controller,count.service,decision.service,full-inspection.service,final-decision.service,route}.ts, internal/{incoming-count-posting,incoming-count-view,incoming-decision-correction,incoming-decision-posting,incoming-decision-rules,incoming-decision-view}.shared.ts, qc/internal/{goods-issue,qc,recheck-issue,release-step,sampling-plan.calc.utils}.shared.ts, qc/issue/issue.service.ts.
- Test and fixture files (28 files): qc-full-inspection.migration.test.ts, po.reject-followup.test.ts, qc.fixture.ts, reset-database.test.ts, sampling-standard.reset.test.ts, issue.service.test.ts, and all 22 changed/new incoming test and fixture files.

Answers to the five review questions:
1. BR19 numerical trace (lot 1,000; Cek 1 RECHECK = 5 issues; Cek 2 = 2 issues):
   - Plan quantity: after Cek 1 (5), waiting_issue_qty = 5 -> planQuantity (incoming-decision-view.shared.ts:79-84) returns 1000 - 5 = 995.00 consistently across detail (lotPlanBasis:117), samplingPlans (incoming.decision.service.ts:146-147), and save (planDecision at incoming-decision-rules.shared.ts:257). After a second RECHECK of 2, waiting_issue_qty = 7 -> plan quantity 993.00. When replacing an open HOLD via Cek lagi, restarted is non-null and passes waitingQty = 0 (detail, samplingPlans) and issues = {0, 0} (historyBeforeRecheck:89-91), using full 1,000. A corrected RECHECK is excluded by `!check.reversed` in carriedRechecks (decision-calculation.ts:127) and `corrections: { none: {} }` in loadDecisionHistory.
   - Save: findRecheckIssues checks below Re, takenByRecheck < quantityToCheck (visual + destructive sample_size + non-destructive issues < undecided_qty - waiting_issue_qty), and non-blank deviation_reason. samplesAboveUndecided and assertFullSortOffered subtract waiting_issue_qty. If Cek 2 is HOLD (9, Sortir 100%), startDecisionQuantities yields checked_qty = 1000 - (9 + 5) = 986.
   - Final decision: startDecisionQuantities computes open = covered_defect_qty (2) + carried_issue_qty (5) - reject_qty (0) = 7 -> REJECT 7, GOOD 993. After Cek lagi replacing a HOLD, carriedRechecks slices after the replaced HOLD -> carried_issue_qty = 0. No issue is double-counted or lost.
   - Detail: mapDecisionPart exposes recheck_reason, full_inspection, checked_qty, deviation_reason, reversed, and live plans matching save keys.
   - Purchasing follow-up: defectsOf collects rechecked (5) + sample (2, shown because sumDefects([5]) < 7) = 7 lines in order [Cek 1, Cek 2]; Cek lagi drops prior RECHECK lines; corrected RECHECK lines are excluded; destructive special-test lines stay excluded by rejectLinesOf.
2. A10 under lot lock and all hold_qty writers:
   - Audited every hold_qty writer across apps/api/src/modules/ and apps/api/src/lib/: incoming.receive.service.ts:371 (new lot, no decisions), incoming-receive-correction.shared.ts:91 (guarded by assertUndecided, blocks if any active decision including RECHECK exists), incoming-decision-posting.shared.ts:61 (final decisions post waiting issues so waiting becomes 0; correctDecision at incoming-decision-correction.shared.ts:48 checks assertCorrectionLeavesIssues on undecided after reversal), goods-issue.shared.ts:204 (normal HOLD GI checks assertWaitingIssuesRemain under lockLotsWithIncomings; specialTestHold bounded by assertSpecialSamplesFit with visual sample_size >= 1 and findRecheckIssues), issue.service.ts:667 (reverseLoanEvent RETURN checks assertWaitingIssuesRemain under lockIssueWithLots), incoming-count-posting.shared.ts:173 (RELEASED count checks assertWaitingIssuesRemain under lockLots), and incoming-count-posting.shared.ts:399 (correctCount without replacement checks assertWaitingIssuesRemain).
   - Gap found: F1 in correctCount (incoming-count-posting.shared.ts:399) skips assertWaitingIssuesRemain when a replacement count has outcome HOLD or RECHECK and count.delta_qty > 0.
3. defectsOf comparison against 87439ca0d for lots without Cek ulang and without full inspection:
   - Regular lots: identical lines, order, and photos (carriedRechecks returns [] because no marked RECHECK exists; reused filters to sample_decision_id === sample.id and result !== RECHECK).
   - VOIDED follow-ups: before filters check.created_at < decision.created_at and excludes only corrections with correction.created_at < decision.created_at, preserving original lines and photos even after later corrections or Cek lagi.
   - Decision without sample (sample_decision_id === null): sample is undefined, reused is [], sorted is own, isSampleShown && sample is false -> returns own (identical to 87439ca0d).
   - Equal created_at values: equal created_at with decision or correction behaves identically (strict <); one historical regression found when pre-migration sample.result === "DECIDED" shares created_at with a later check referencing it and sorts after it by UUID (reported as F2).
4. Migration 20261222090500_qc_full_inspection:
   - Constraints and triggers: expand-only schema (full_count DEFAULT false, nullable checked_qty and recheck_reason, new qc_full_inspections table with unique indexes on slug, count_id, decision_id per D02 and ON DELETE RESTRICT FKs). CHECKs I1/I3/I4/I6 handle NaN and Unicode whitespace consistently. Triggers enforce I2 owner HOLD (FOR SHARE), append-only freeze on qc_full_inspections, deferred I3 box-sum check, I5 read-committed + FOR UPDATE lot order check, and I7 update freeze on ordered checks, results, recheck_reason, and RECHECK result/deviation_reason.
   - Deploy order: safe expand-first (migrate before API/web deploy). Verified via grep that production API never runs UPDATE on qc_counts or qc_decisions, so rolling deploy with old API instances cannot trip new CHECKs or triggers.
   - Old rows (AC21, BR17): existing rows pass all CHECKs unchanged; old RECHECK rows have deviation_reason = NULL so carriedRechecks ignores them without backfilling.
5. Lock order and N+1:
   - Lock order: all write paths follow PO (+ supplier) -> qc_incomings (id asc) -> qc_lots (id asc) -> qc_issues / document numbers -> warehouses (id asc, FOR SHARE) -> items -> balances. moveToFullInspection uses lockDecidableLot; order triggers re-lock the held qc_lots row FOR UPDATE and take FOR SHARE on qc_counts/qc_decisions; no lock inversion found.
   - N+1: readWaitingIssues uses at most 2 batched queries (distinct lot_id check + IN fetch only for marked lots); loadCountHistory and waitsForSort run on 1 locked lot with 1 conditional findUnique on HOLD; decisionLotInclude, countLotInclude, loadRejectFollowups, and isFollowupPhoto use batched Prisma includes (no per-row query in loops); samplingPlans calls readWaitingIssues once per Incoming.

### Coverage (owasp.md)
- Idempotency: not found: checked S11 across moveToFullInspection (dedicated scope QC_INCOMING_FULL_INSPECT, request hash over slug + content, pre-tx and in-tx replay lookup, settleMutation unique-conflict recovery), recordCounts (full_inspection and full_count added to countItemHash), recordDecisions (decisionHash includes full_inspection, checked_qty, recheck_reason), and tests (AB9 replay, conflict, parallel).
- Race conditions: not found: checked D12-D14 locks and DB guards (qc_full_inspections unique FKs, FOR SHARE owner guard, read-committed + FOR UPDATE order guards, lot version checks) and parallel race tests (incoming.full-inspection.race.test.ts, incoming.recheck-issues-stock.test.ts).
- N+1: not found: hand-reviewed all new and changed queries (readWaitingIssues, loadCountHistory, waitsForSort, samplingPlans, decisionLotInclude, countLotInclude, loadRejectFollowups, isFollowupPhoto); all bounded O(1) statements per request.
- A01 Access control / API1 / API5 / API7: not found: checked requirePerm(PERMISSIONS.qc.incomingRelease) on POST /:slug/full-inspections (incoming.route.ts:136), category read check in moveToFullInspection (no receive key per AC16), release key before field rules on HOLD confirmation, order-less full_count/checked_qty, and ordered-HOLD count correction (BR18, AB11), plus 401/403/404 route tests (incoming.full-inspection.routes.test.ts, incoming.security-review.test.ts). SSRF n/a (no outbound URL fetch). Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: not found: checked incomingBodyLimit on POST /:slug/full-inspections; no CORS, header, or debug route change.
- A03 Supply chain: n/a: no dependency or lockfile change in the reviewed commits.
- A04 Cryptography: n/a: no auth, token, password, or secret-handling code changed; SHA-256 used only for idempotency request hashes and plan keys.
- A05 Injection: not found: checked all SQL (migration triggers use bound PL/pgSQL parameters; no $queryRawUnsafe), Zod strict schemas, and withoutControlChars applied to activity-log user text (incoming.controller.ts:62,111).
- A06 Insecure design / API6: found: F1 (correctCount with HOLD/RECHECK replacement bypasses A10 waiting-issue guard). Checked server-computed values (checked_qty verified against startDecisionQuantities, opened boxes verified against box_lines, strict Zod schemas refusing client-computed fields), separation of duties on Purchasing follow-up unchanged, and BE-SEC-01 accepted by user on 2026-12-23.
- A07 Authentication / API2: n/a: no authentication, login, refresh, or session code changed.
- A08 Data integrity: found: F1 (A10 hold_qty invariant can be broken on non-PCS lots via correctCount with HOLD/RECHECK replacement). Checked activity log on fullInspectionHandler (incoming.controller.ts:102, skipped on replay), append-only freeze triggers on qc_full_inspections and ordered/result/RECHECK rows, and immutable audit events. Transactional outbox n/a (J02, no background jobs added).
- A09 Logging and alerting: not found: checked logActivity on fullInspectionHandler and withoutControlChars sanitization in incoming.controller.ts; no secrets or tokens logged. Alerting has no repo rule.
- A10 Exceptional conditions: found: F1 (unhandled RangeError -> HTTP 500 in computeSamplingPlan when correctCount with HOLD/RECHECK replacement drops hold_qty to or below waiting_issue_qty on PCS or smaller lots). Checked all other new error paths use AppError subclasses (ValidationError, ConflictError, stateInvalid, qcNotFound).
- API3 Object properties: not found: checked strict request schemas in packages/shared (RequestQCIncomingFullInspectionSchema, RequestQCIncomingCountSchema, RequestQCIncomingDecisionSchema) rejecting unknown/computed fields and explicit response DTO mapping in mapDecisionPart, mapCountPart, and loadRejectFollowups (no internal keys or credentials exposed).
- API4 Resource consumption: not found: checked incomingBodyLimit on POST /:slug/full-inspections, QC_COUNT_MAX_WEIGHTS (500) cap on KG full counts, reason max(500) caps, and existing photo limits. No new list endpoint added.
- API9 Inventory: not found: checked POST /:slug/full-inspections documented in docs/modules/qc/full-inspection/api.md and docs/prd/README.md updated; no public or integration routes added.
- API10 Third-party APIs: n/a: no outbound third-party API calls added or changed.

Limitations:
- Per review instructions, no tests, gates, or migrations were executed in this review session; verification relies on code inspection and the author-supplied test evidence on 35f8e1daa.
- Web track files (apps/web) are out of scope for this BE review and were not reviewed.
