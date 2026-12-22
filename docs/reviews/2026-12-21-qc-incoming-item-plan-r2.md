# QC Incoming item names — plan-r2

Reviewed SHA: 1a8d64e52

Reviewer: claude:opus, high, Orca dispatch ctx_11cdd4d60f99

Verdict: APPROVED
Summary: PLAN round 2, delta-only review at 1a8d64e52 (author Codex, Full, HEAD verified). All six r1 fixes are present and consistent with the module docs and the source. The user scope holds: up to three names after Supplier, a +N lainnya popover that shows all names, and no item search. The delta adds no high or medium defect. Four low findings remain and do not block.

Findings:
- id: F1
  severity: low
  rule: T01, T02 (test-first per behavior); r1 F1 follow-through
  path: docs/plans/2026-12-21-qc-incoming-item.md:74, :54, :36
  evidence: N5 says "If both are empty, return the empty string". N1 says "Treat a missing name mapping as an internal error". The N1 test list covers only the empty-snapshot fallback. T7 Verification names N1 and N4 but not N5, so no test covers the case where both names are empty. If an implementer writes the guard as a falsy check (if (!name) throw), an empty name returns 500 for the whole page. That is the r1 F1 failure moved from the web parser to the server. Detail already uses rm_name_snapshot || rm.name (incoming-read.shared.ts:265), which returns "" without an error.
  fix: Add "snapshot and RM name both empty returns '' with no internal error" to the N1 test list. Add N5 to the T7 Verification list.

- id: F2
  severity: low
  rule: - (one term for one meaning; writing standard)
  path: docs/plans/2026-12-21-qc-incoming-item.md:38, :42
  evidence: T9 and T13 cite "the same-holder rule". No repo file defines that term. A grep of .agents, docs/team.md, the flow and POLICY.md finds no match. The rule that applies is docs/team.md:105-108: "When the peer position is n/a, or its holder built the track under review, the agent reviewer of another model family is the CODE reviewer alone." "FE peer approval by codex:gpt-6.1-sol" also calls the agent a peer position, but the agent is the sole reviewer.
  fix: Write "CODE review APPROVED by codex:gpt-6.1-sol as sole reviewer (docs/team.md Review rules 2: the peer holder built the track)".

- id: F3
  severity: low
  rule: D10, ADR 0026 index rule; r1 F4 follow-through
  path: docs/plans/2026-12-21-qc-incoming-item.md:70-71, :12, :80
  evidence: The new T7 fail conditions list statements, per-item binds, incomplete pages, errors and timeouts. They omit the one failure that ADR 0026 defines (0026-paged-list-take-500.md:65-70): a sequential scan or full sort on a growing table needs an index migration. The plan says "No migration applies" (:12) and "No ... database ... change is planned" (:80). If the name-lookup EXPLAIN shows that result, BE has no stated action. It could add a migration outside its owned files, or ignore the ADR.
  fix: Add to N4: "A sequential scan or full sort on a growing table stops T7. Report it to ARC for a contract or plan change. A small master table may keep a sequential scan; the ledger says why."

- id: F4
  severity: low
  rule: - (format)
  path: docs/plans/2026-12-21-qc-incoming-item.md:67-71
  evidence: The F4 fix lines come after two blank lines inside N4. The N4 bullet then renders as a loose list item, and the stop conditions look detached. Line 67 ("Report ... any performance regression before integration") comes before them with no link to the rule "Latency measurements are diagnostic", so a reader can take it as a gate.
  fix: Remove the two blank lines. Move "Fail T7 on ..." and "Latency measurements are diagnostic ..." directly after line 66, and keep line 67 last as the reporting step.

r1 fix check:
- F1 fixed: N5 (:72-76) sets the element shape {slug: string, name: string}, optional array, empty name allowed, nulls and non-strings rejected. T5 tests omission, empty arrays, empty names and invalid types. The fallback matches detail (incoming-read.shared.ts:265) and the detail schema (incoming.schema.ts:71-76). T11 shows a dash for each empty name. T14 documents it. A residual test gap is F1 above.
- F2 fixed: T14 (:43) lists the flow wording (N4), the api.md link to Page cost, N5 docs, the ADR 0026 summary, L132 in findings, and the Clarifications blank line. These match the design-r2 F3 and F5 dispositions and README.md:129-133.
- F3 fixed: Change brief :8 records the default position and the saved-order behavior. This matches ui.md:48-49.
- F4 fixed with a structural budget: :70-71. The disposition is reasonable because ADR 0026 has no latency target. Gaps are F3 and F4 above.
- F5 fixed: T9 and T13 name codex:gpt-6.1-sol. Execution Context :97 names the records executor (T14-T15) and a fresh QA executor (T16-T19), and :102 keeps claude:opus for Codex-authored QA. Wording is F2 above.
- F6 fixed: T7 says "AC13 filter only" (:36). T16 keeps AC1-AC13, and T11 keeps the number link under N3.

Coverage: .agents/prompt-review.md (Required 1-6, delta rule); plan r1 review and dispositions; /tmp/qc-incoming-item/review-1a8d64e52.diff (matches git diff a77ada0e7..HEAD for the plan); full plan at HEAD. Delta claims were checked against packages/shared/src/qc/incoming/incoming.schema.ts:64-76, apps/api/.../internal/incoming-read.shared.ts (name selects, :265 fallback), docs/modules/qc/incoming-item/README.md (BR5, AC3, AC10-AC13, AB rows, Clarifications :125-133), ui.md:25-49 and :91, design-r2 findings F3-F5 with dispositions, docs/team.md:100-111 and :135-146, and ADR 0026 :63-75.
### Coverage (owasp.md), delta only; other rows are unchanged from r1
- Idempotency: n/a, read-only list.
- Race conditions: n/a, no write.
- N+1: not found. N4 requires one extra statement with one array bind; per-item binds now fail T7.
- A01 Access control / API1 / API5 / API7: not found. The delta does not change scope; IDs come only from the authorized page (N4, AC10, AB4).
- A02 Misconfiguration / API8: n/a, no config change.
- A03 Supply chain: n/a, no dependency.
- A04 Cryptography: n/a.
- A05 Injection: not found. N4 keeps a tagged query with one text array parameter (D04).
- A06 Insecure design / API6: not found.
- A07 Authentication / API2: not found. 401 and 403 tests are kept (N1, AB1, AB2).
- A08 Data integrity: n/a, read only.
- A09 Logging and alerting: n/a, a GET with no activity log.
- A10 Exceptional conditions: see F1 (an empty name could hit the missing-mapping guard). The schema side is closed by N5.
- API3 Object properties: not found. The element has slug and name only, and full items stay absent (N1, AC11).
- API4 Resource consumption: see F3. The take-500 bound and the statement bound are in place.
- API9 Inventory: not found. No new route; T14 updates the existing GET docs and Postman.
- API10 Third-party APIs: n/a.

Limitations: Read-only and delta-only. I ran no tests, gates, EXPLAIN or database reads. I did not re-review unchanged plan rows or module docs. I did not check whether development data holds rows where both names are empty.


## Dispositions and execution notes

- F1 accepted. T7 includes N5 through N4. Include the following regression case in the BE dispatch.
  Given two empty names, return an empty string with 200. Only an absent mapping is an error.
- F2 accepted. Under docs/team.md Review rules 2, the independent code reviewer alone reviews each track because Kujangga holds both positions.
- F3 accepted. Apply ADR 0026 section 3 under N4. Check page and count with each existing filter, search and sort at take 500.
  Stop T7 for ARC if a growing table requires an index migration after a sequential scan or full sort.
  Keep small master scans only with a ledger justification. BE cannot edit migrations.
- F4 accepted as a formatting limitation. Both paragraphs belong to N4. Timing is diagnostic and the structural limits determine the check result.
