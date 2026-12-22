# QC Incoming item names — plan-r1

Reviewed SHA: a77ada0e7

Reviewer: claude:opus, high, Orca dispatch ctx_8e4d2c7f624f

Verdict: REVISE
Summary: PLAN round 1 at a77ada0e7 (author Codex, Full). The plan covers BR1-BR6, AC1-AC13, AB1/AB2/AB4, puts the contract first and keeps the user scope: three names after Supplier, +N lainnya popover with all names, no item search. One medium contract ambiguity blocks the lock, and five low gaps remain.

Findings:
- id: F1
  severity: medium
  rule: H01, H06, contract lock (flow 6.2)
  path: docs/plans/2026-12-21-qc-incoming-item.md:33 (T5); api.md:23
  evidence: T5 says "Also test missing, empty and malformed names" but no doc says whether an empty name is valid. RawMaterial.name and rm_name_snapshot are plain VarChar(255) with no non-empty check (schema.prisma:1982, RawMaterial name). If T5 adds min(1) and the server resolves "", web parseQCResponse(ResponseQCIncomingListSchema) (web incoming.service.ts:29) rejects the whole page, so the list, PO coverage (take 50) and Goods Issue picker all fail.
  fix: Pin the element schema in T5 and api.md: item_previews?: Array<{ slug: string; name: string }>, and state empty-name handling (accept "" and render the dash, or have the server guarantee non-empty and test that).

- id: F2
  severity: low
  rule: - (design-r2 dispositions)
  path: plan T14 (line 42); design-r2 dispositions F3, F5
  evidence: T14 says only "Align the page read wording with N4". The F3 parts (api.md:30 pointer to data.md Page cost, ADR 0026 section 3 paraphrase in README.md:37, L132 in Codebase findings) and the F5 blank line at README.md:131 are assigned but not listed.
  fix: List each item in T14 Verification.

- id: F3
  severity: low
  rule: - (user-set requirement)
  path: plan Change brief (lines 5-12); design-r2 F4 disposition
  evidence: The disposition says to disclose the "by default" narrowing (saved column orders get Item last) at the start bundle. The plan does not record it, so the start bundle can omit it.
  fix: Add one Change brief line for the start bundle.

- id: F4
  severity: low
  rule: - (verifiable step)
  path: plan N4 (lines 62-66), T7
  evidence: "Report the fixture size and any performance regression" has no pass/fail threshold, only the one-statement bound.
  fix: State the stop condition (for example: any page p95 regression above X ms at take 500 stops BE for the user).

- id: F5
  severity: low
  rule: template hand-off rows, prompt-review Team mode
  path: plan T9, T13, Execution Context
  evidence: T9/T13 require an "approved track review" but no row names the peer CODE review (BE reviews FE, FE reviews BE, with codex:gpt-6.1-sol). No executor is named for T14-T19, yet the reviewer choice depends on it ("claude:opus for Codex-authored QA").
  fix: Name the track reviewers in T9/T13 and the executor for T14 and T16-T19.

- id: F6
  severity: low
  rule: - (task scope)
  path: plan T7 Verification
  evidence: T7 claims AC13, which is a UI click in the module docs (QA). A service test covers only the PO prefix and status filter.
  fix: Write "AC13 filter part" in T7 and leave the click to T16.

Coverage: prompt-review.md; plan full; module README, api, data, flow, ui; design-r2 and dispositions; feature-plan templates/plan.md. Source checked: incoming-read.shared.ts:42-58, 247-320; api incoming.service.ts:158-190; shared incoming.schema.ts:600-615; web incoming.service.ts, incoming.queries.ts:37-43, use.incoming.ts:32, components/index.tsx:25, incoming-list-table.tsx:1-30, test incoming-list-table.test.tsx:1-25; issue-dialog.tsx:112; po-qc-coverage.tsx:17; package scripts (test:serial, test:logic/ui includes, typecheck, check:parity, postman:validate); postman file. No list setQueryData found, so cache rows keep previews. IncomingRow stays assignable to IncomingListRow after adding the item slug. Ownership: one owner per file; no wiring. Integrity: idempotency and races n/a (read only); N+1 not found (one batched query, no popover request); API3 slug plus name only; IDs from the authorized page; D04 tagged query.

Limitations: Read-only, no tests, gates, EXPLAIN or database reads. RM name data for empty values not checked. DESIGN content not re-reviewed.


## Dispositions

- F1 accepted. T5 explicitly permits empty strings like the existing detail. T7 and T11 verify fallback and display. T14 records the exact keys.
- F2 accepted. T14 now enumerates the remaining documentation corrections.
- F3 accepted. The brief records default and saved presentation.
- F4 accepted with a structural budget. N4 sets failure conditions without inventing a latency SLA or authorizing a load test.
- F5 accepted. T9 and T13 name the independent reviewer under the same-holder rule. The roster assigns records and QA.
- F6 accepted. T7 verifies the filter only. T16 owns navigation.
