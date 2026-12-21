# QC Incoming item names — code-qa-r1

Reviewed SHA: 96fe08158

Reviewer: claude:opus, high, Orca dispatch ctx_194ca5044cfd

Verdict: APPROVED
Summary: [Certain] QA final review (stage CODE, Team mode additions), round 1, of the integrated branch ed062d6ff..96fe08158. The QA report was written by Codex; the reviewer is Claude Opus 5.5 (high). The code, tests, contract, docs and QA report agree with BR1-BR6, AC1-AC13 and AB1, AB2, AB4 within the user-approved non-browser scope, and no high or medium finding is open. There are four low record and process findings. This approval closes the open checkbox "Independent QA final review approval" in docs/qa/2026-12-21-qc-incoming-item.md.

Findings:
- id: F1
  severity: low
  rule: docs/qa/README.md -> Findings and result (status values)
  path: docs/qa/2026-12-21-qc-incoming-item.md:93 (Q1); docs/reviews/2026-12-21-qc-incoming-item-be-security.md:12,16
  evidence: Q1/BE-SEC-01 has the status "Accepted by coordinator". The README allows only "open", "fixed in <sha>" or "accepted by the user". The ledger records the acceptance as made by the codex:gpt-6 coordinator at O6, not by the user.
  fix: At the end stop, ask the user to accept BE-SEC-01 (the payload grows with all names, take is capped at 500, size measured in api.md). Then record "accepted by the user, <date>". Until then, keep Q1 "open" (low does not block PASS).
- id: F2
  severity: low
  rule: L208 (docs/qa/README.md -> Black box: harness and its state under .design-board/qa/<topic>/, never /tmp)
  path: docs/qa/2026-12-21-qc-incoming-item.md:17-22
  evidence: Every check row cites /tmp/qc-incoming-item/qa/{api,ui,web-service,shared,page,query,list-states}.log. A restart deletes /tmp. The harness itself is correctly stored in ../bakekujira/.design-board/qa/qc-incoming-item/.
  fix: Copy the seven QA logs to .design-board/qa/qc-incoming-item/ (the directory is ignored, so this is not a product change). Point the Evidence column at those paths.
- id: F3
  severity: low
  rule: docs/ai-development-flow.md / CLAUDE.md lesson rule (lessons-learned close-out)
  path: docs/plans/2026-12-21-qc-incoming-item.md (ledger rows "O7 retries" and "close-out")
  evidence: There were two failed four-worker API runs (second-api.log and third-api.log, each 10641 pass / 2 fail). They are recorded as "No lesson on the cause pending isolation". The ledger also notes that "The runner ignored an exported worker count", which is a reproducible tooling incident. L534 covers only the first-api.log Redis-index failure.
  fix: Before branch-finish, record a lesson (or an explicit open incident with an owner) for the four-worker benchmark fixture failure and the ignored worker-count environment variable. If the cause is outside this branch, state that.
- id: F4
  severity: low
  rule: docs/qa/README.md -> Result PASS; plan T16 ("Report unverified layout and actual scrolling separately")
  path: docs/qa/2026-12-21-qc-incoming-item.md:36-37 (BB7, BB8), 95-99
  evidence: AC7 ("without resizing the row") and AC8 ("the last name remains reachable" when scrolling) are marked PASS from DOM observations only. The geometry and scrolling parts are listed only under Limits. The README AC table names these "QA", and nothing records the user's acceptance of the residual.
  fix: At the end stop, have the user explicitly accept the browser-only residuals (row geometry, scroll reachability, real focus, popover collision, touch target). Alternatively, label BB7/BB8 "PASS (DOM scope)" with a cross-reference to the Limits list. No code change.

Coverage: Ran git rev-parse --short HEAD = 96fe08158 (matched). Read AGENTS.md, CLAUDE.md, .agents/prompt-review.md (Required 1-6, Team mode), docs/qa/README.md, all of docs/modules/qc/incoming-item/ (README, api, data, flow, ui) and the full plan with its ledger. Read the QA report and the review records (code-branch-r1 in full; BE/FE security status and BE-SEC-01). Opened every changed source and test file in the diff:
- packages/shared incoming.schema.ts and its test.
- API incoming.service.ts list() and internal/incoming-read.shared.ts (incomingListSelect order and slug, loadPoItemNames tagged SQL with ANY(text[]), mapIncomingListRow missing-name guard, projectIncomingList sequence).
- API incoming.routes.test.ts and incoming.service.test.ts (AC1, BR1 order and id tie, AC2/N5 snapshot, fallback, deleted RM and empty, equal names, AC10/AB4, AC12/AC13, empty page, N1 guard, N4 statement and bind count).
- web incoming.service.ts and its test, incoming-list-table.tsx and its test, the Postman description, PRD and module index rows.
Checked these against code:
- requirePerm(qc.incomingRead) at incoming.route.ts:67.
- The category predicate covers both the page and the count.
- Detail name parity: incoming-read.shared.ts:267 `snapshot || rm.name` matches SQL `COALESCE(NULLIF(snapshot,''), rm.name, '')`.
- The detail item order at lines 66-67 equals the list order.
- PurchaseOrderItem.id is a String/text column and rm_id is required with a Restrict FK, so the inner JOIN cannot drop rows.
- The service search covers PO number prefixes, matching the Postman text.
- DataTable has no narrow-screen card view (L533 n/a).
- Popover primitive portal and Radix dismissal.
Verified that every BB/WB test citation in the QA report points to the named test (spot-checked all line numbers). Team mode additions:
- Self-review ledger rows exist for SA (edb3c889c->5b28609de), ARC (1a8d64e52->0c7c4c11b), BE (5110027e9->ca5152c88), FE (ae4b134f7->ab464189d) and QA (3ded26b8c->b8d9e79e5).
- BB1-BB13 cover AC1-AC13. BB14-BB16 cover AB1, AB2, AB4. WB1-WB6 cover BR1-BR6.
- The review chain is DESIGN r1 REVISE -> r2 APPROVED, PLAN r1 REVISE -> r2 APPROVED, CODE fe r1 REVISE -> r2 APPROVED, CODE be r1 APPROVED, CODE branch r1 APPROVED at c9b9bb8e0.
- Commits after c9b9bb8e0 change only the plan ledger, the review record and the QA report (git diff --stat), so the earlier approvals stay valid (prompt-review rule 4).
Evidence logs:
- verify-api.log: 10645 pass / 0 fail.
- verify-web: 5155 pass. verify-ui: 4665 pass.
- verify-typecheck: 3/3 tasks. verify-other: parity, web and security PASS (29 files, 2 scopes).
- qa/: api 41, ui 28, web-service 21, shared 87, page 2, query 10, list-states 4, all pass.
- first-api.log: 5 failures, all collectEnvironment/benchmark guard (L534), not in this change.
I read the ignored DOM harness list-states.test.tsx (loading, error retry, empty, Escape on a filtered page 2 with no onPatch).

### Coverage (owasp.md)
- Idempotency: n/a: the change is GET-only; no stock, money or document POST and no dialog submit was added.
- Race conditions: n/a: no write, state transition, lock or check-then-act; the read keeps the existing page and count with no new invariant.
- N+1: not found: one tagged name query with one text[] bind per page, skipped for empty pages (incoming-read.shared.ts:317-326,345-350). The N4 test asserts 2 statements for 1 or 9 items and one bind. The web test asserts the exact apiFetch call list and no fetch on popover open.
- A01 Access control / API1 / API5 / API7: not found: requirePerm on GET / is unchanged. Names come only from the category-scoped page rows (server-side IDs, never client IDs). AC10/AB4 test cross-category absence. No outbound URL (API7 n/a).
- A02 Misconfiguration / API8: n/a: no config, CORS, header or route registration change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token, secret or crypto change.
- A05 Injection: not found: Prisma tagged template with a bound array (no $queryRawUnsafe). React renders names as text (no dangerouslySetInnerHTML). Search stays prefix-only on numbers.
- A06 Insecure design / API6: not found: the abuse cases AB1, AB2 and AB4 have tests; no new business flow or client authority.
- A07 Authentication / API2: not found: the existing authenticate path is kept; 401 anonymous and 403 without the key are tested (incoming.routes.test.ts:67).
- A08 Data integrity: not found: the additive optional field is in @erp/shared (H06). Detail and mutation schemas are unchanged (schema test 446). Malformed previews become ApiClientError(502) on the web.
- A09 Logging and alerting: n/a: no mutation, so no logActivity is needed; no new logs. The invariant error flows to the existing errorHandler.
- A10 Exceptional conditions: not found: a missing name mapping throws (tested, N1). Empty names are valid and render as an em dash in both views. Zero items render an em dash with no trigger.
- API3 Object properties: not found: only {slug, name} per item. Tests assert that items, lots, timeline and attachments are absent and that preview keys equal [name, slug].
- API4 Resource consumption: found as BE-SEC-01 (low, accepted; see F1 for the status record). take<=500, the window is capped at 10,000 and the statement count is fixed. Measured 28,165->37,915 B at take 25.
- API9 Inventory: not found: no new endpoint. api.md, Postman and the PRD row were updated.
- API10 Third-party APIs: n/a: no external API.

Limitations: This was a read-only review: no tests, gates, browser, E2E, database probes, team:whoami or fetch were run. I relied on the supplied logs, and their SHA binding comes from the ledger, not from re-execution. The following stay unverified under the user prohibition: real row geometry, long-name wrapping, popover collision, touch-target size, real scroll reachability, real browser focus and router navigation. The performance evidence comes from a small fixture (500 x 4 items) and does not bound worst-case latency. The QA final review record (docs/reviews/2026-12-21-qc-incoming-item-qa-final-r1.md) and the ticked QA sign-off checkbox are for the coordinator to write.


## Dispositions

- F1. The user accepted Q1 on 2026-12-21 to keep all names available without another request. See the [QA report](../qa/2026-12-21-qc-incoming-item.md).
- F2. Copied and compared all seven logs under the ignored .design-board/qa/qc-incoming-item/ directory. Updated the QA report references. L208.
- F3. Recorded an open test tooling incident for BE in the ledger. This change does not modify the benchmark or test runner.
- F4. Marked BB7 and BB8 as DOM scope and linked the limitations. The user excluded browser verification.
