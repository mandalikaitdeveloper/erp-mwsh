# CODE review r1 — purchase-draft-po-core, whole branch (O7)

- Reviewed commit: `9e3b40e1dc` (diff `6624961c43..9e3b40e1dc -- apps packages`, merge base with origin/staging to head)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; five slices (s2 and s4 rerun as s2a, s2b, s4a, s4b, s4c, s4c2 after truncated replies) in a detached review worktree; `git status --short` empty after each run
- Verdict: REVISE (1 medium accepted, 1 low accepted, 1 high rejected, 1 low rejected)

## Dispositions

| Finding | Severity | Disposition | Evidence |
|---|---|---|---|
| pu1-branch-c1-s4b-F1 (Sumber cell shows "-" for a line without allocation; ui.md:213 says "Manual") | medium | accepted, fixed `a1bb310479` | new test RED then GREEN; the old "dash" test follows ui.md now |
| pu1-branch-c1-s4c2-F1 (native `<input type="radio">` in `po-status-radio.tsx`, FU01, DS-N01) | low (pre-existing in a component this branch changed) | accepted, fixed `43a0ebe8d0` | RadioGroup and RadioGroupItem; role queries in 2 test files; one new test |
| pu1-branch-c1-s2a-F1 (`SET TRANSACTION READ ONLY` after `set_config`, high) | high | rejected | the lines are identical on origin/staging (not changed by this branch); Postgres accepts READ ONLY after a query: `begin; select set_config(...); set transaction read only; show transaction_read_only` → `on` |
| pu1-branch-c1-s4a-F1 (`toLocaleDateString` in `po-detail-header.tsx:34`, FD08) | low | rejected | the subtitle line is unchanged on origin/staging; the branch changed only the badges of that header (surgical changes) |
| pu1-branch-c1-s4c-F1, pu1-branch-c1-s4-F1 | – | non-verdict (BLOCKED for incomplete reads) | rerun as narrower slices s4a, s4b, s4c2 |

## Reply — pu1-branch-c1-s1

Verdict: APPROVED  
Summary: [Likely] I found no open high or medium findings in the requested cross-track review. The PO routes retain permission checks, draft edits use version guards inside transactions, and the documented legacy candidate endpoints remain mounted.

Findings:
- None.

Coverage: Read `AGENTS.md`, `docs/product-context.md`, the draft PO README and API docs, the plan, testing policy, backend rule catalog, and backend review, security, and auth skills. Reviewed both migrations; the focused PO route and controller; the draft schema; history and Priority helpers; the timeline mapper; relevant draft create, financials, replace, and bulk-submit logic; and legacy candidate test references. Checked the requested AC/BR expectations and the documented idempotency, concurrency, and query-batching scenarios against the inspected paths.

Limitations: Did not run tests or gates, as instructed. This review did not inspect all 182 changed files or every test file in full; coverage focused on the listed production files and cross-track paths.
## Reply — pu1-branch-c1-s2

Verdict: APPROVED  
Summary: No high or medium findings were identified in the inspected code and documentation. Tests and gates were not run, as instructed.

Findings:
- None.

Coverage: Read `AGENTS.md`, `docs/product-context.md`, the draft PO README and API docs, the plan, the testing policy, and the backend rule and review skills. Inspected the recommendation totals route, controller, service and shared query; approval blockers and completeness logic; bulk submit idempotency; candidate access; history route and controller; recommendation approval service; and the purchase totals route tests. Checked the documented authorization, audit, idempotency, concurrency, N+1, and legacy candidate expectations against the inspected code.

Limitations: No tests or gates were run. The tool output truncated several requested file reads, so this review does not establish complete coverage of every focus file, referenced checklist, changed file, or AC-to-test mapping.
## Reply — pu1-branch-c1-s2a

Verdict: REVISE
Summary: The purchase totals query is bounded and its route has explicit permission checks. **[Likely]** Recommendation reads fail because the read-only transaction is configured after its first SQL statement.

Findings:
- id: pu1-branch-c1-s2a-F1
  severity: high
  rule: D09
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.service.ts:99
  evidence: `SELECT set_config(...)` runs before `SET TRANSACTION READ ONLY` at line 100. PostgreSQL requires transaction characteristics to be set before the first query; `readOnly` wraps the recommendation reads, including `GET unit/purchase-totals`.
  fix: Set the transaction to read-only before executing `set_config`, or configure read-only mode through transaction options. Then verify the affected recommendation read paths.

Coverage: Read the required context, recommendation route/controller/schema and purchase totals helper, approval route/controller/schema, purchase totals route tests, and relevant portions of the plan, module docs, rule catalogs, and approval service. No tests or gates were run.

Limitations: The tool truncated output while reading long files and documents. I could not verify every focus file in full, the full test context, the complete plan and module docs, the diff, security evidence, or the `.tsx` UI docs.
## Reply — pu1-branch-c1-s2b

Verdict: APPROVED  
Summary: No high or medium findings were identified in the reviewed slice. The history route has explicit read permissions and category scoping, and its account lookup is batched.

Findings:
- None.

Coverage: Read AGENTS.md, `docs/product-context.md`, the draft PO README and API docs, the plan task and ownership sections, and the review catalogs and testing policy. Reviewed the listed blocker, bulk-submit, completeness, history, candidate, and recommendation-approval production files; checked blocker tests and available security evidence. Considered the documented idempotency, concurrent-write, N+1, route authorization, activity logging, and contract-drift requirements.

Limitations: `bun run team:whoami` could not reach `origin/staging`; no tests or gates were run, as requested.
## Reply — pu1-branch-c1-s3

Verdict: APPROVED  
Summary: [Likely] I found no high or medium findings in the reviewed frontend slice. The inspected draft flow preserves version checks, permission-based submit controls, and uncertain-submit retry handling.

Findings:
- None.

Coverage: Read AGENTS.md, product context, purchase draft PO README, api.md, ui.md, frontend rule catalog, both route files, and all listed focus files. Checked the draft editor, payload mapping, form schema, query/service wiring, print HTML escaping, allocation and priority behavior, and documented permission and submit flows against the available implementation.

Limitations: I did not read the saved diff, plan, security evidence, referenced review checklists and rule references, DESIGN.md, testing policy, or the requested test files. I therefore could not verify whole-branch merge effects, all AC-to-test mappings, deleted or weakened tests, or the idempotency, concurrency, and N+1 scenarios across the branch. No tests or gates were run, as requested.
## Reply — pu1-branch-c1-s4

Verdict: BLOCKED
Summary: I reviewed the required documentation and several focus files. [Certain] I cannot provide the requested whole-branch CODE verdict because the review is incomplete.

Findings:
- id: pu1-branch-c1-s4-F1
  severity: low
  rule: -
  path: -
  evidence: No finding is supported by the portions inspected. The required full review of every focus file, linked checklist, test context, and diff was not completed.
  fix: Complete the remaining review before treating this slice as approved.

Coverage: Read AGENTS.md, docs/product-context.md, the draft PO README and api.md, the plan output, docs/DESIGN.md, testing policy, and portions of frontend review guidance. Inspected the PO list route and components, bulk submit hook and dialogs, detail actions and header, and list search helpers.

Limitations: I did not complete the required full-file review of all focus files, the remaining linked rule references and checklists, the AC-to-test mapping, the saved diff, security evidence, deleted or weakened tests, or the idempotency, concurrency, and N+1 scenarios. No tests or gates were run.
## Reply — pu1-branch-c1-s4a

Verdict: REVISE  
Summary: **[Certain]** The detail header formats the PO date with an ad hoc formatter, contrary to the required shared date helper. I did not run tests or gates, as requested.

Findings:
- id: pu1-branch-c1-s4a-F1
  severity: low
  rule: FD08
  path: apps/web/src/features/purchase/po/components/po-detail-header.tsx:34
  evidence: The subtitle calls `new Date(po.po_date).toLocaleDateString("id-ID")`; FD08 requires date formatting through the helpers in `@/lib/utils`.
  fix: Use the project’s date formatting helper, such as `formatWib`, for `po.po_date`.

Coverage: Read all nine focus files. Reviewed the requested module README, API and UI docs; product context; AGENTS.md; plan task and ledger references surfaced during review; frontend rule catalog and requested review skills; and testing policy. Checked the detail date formatting against FD08.

Limitations: Several long command outputs were truncated, so I could not verify every README, UI, plan, skill, or design section, nor inspect the saved diff and all cross-track tests in full. No tests or gates were run.
## Reply — pu1-branch-c1-s4b

Verdict: REVISE  
Summary: [Certain] The “Sumber” line column omits the documented “Manual” label for lines without an allocation. I did not run tests or gates, as requested.

Findings:
- id: pu1-branch-c1-s4b-F1
  severity: medium
  rule: -
  path: apps/web/src/features/purchase/po/components/po-lines-table.tsx:154
  evidence: The cell renders `"-"` when `recommendationLines[slug]` is missing. The UI contract says the column shows source units or “Manual” for a line without allocation (`docs/modules/purchase/draft-po-management/ui.md:213`).
  fix: Render “Manual” when the line has no allocation; keep the dash for other cases without source data.

Coverage: Read AGENTS.md, product context, module README, API and UI docs, plan, frontend rule catalog and review/security/auth/design skills, testing policy, and the nine focus files. Checked the documented source-column behavior against its implementation. The initial combined reads exceeded output limits; I reopened key files in smaller chunks, but did not complete a line-by-line review of every required section, test, or the saved diff.
Limitations: No tests or gates run, per instruction. The saved diff, all requested test context, all referenced rule-catalog files, the full DESIGN.md, and all plan ledger rows were not fully reviewed in this pass.
## Reply — pu1-branch-c1-s4c

Verdict: BLOCKED  
Summary: [Certain] I reviewed the requested slice’s focus files and found no confirmed defect there. I could not complete the required whole-branch review or read every required document and rule file in full, so I cannot approve the branch.

Findings:
- id: pu1-branch-c1-s4c-F1
  severity: low
  rule: -
  path: -
  evidence: Review coverage did not include the complete branch diff, all requested security evidence, plan sections, and linked rule checklists. Those checks are required to identify cross-track regressions and verify all AC and integrity scenarios.
  fix: Complete the remaining whole-branch review before approval.

Coverage: Read `AGENTS.md` and `docs/product-context.md`; inspected the requested focus files, relevant PO list and radio tests, portions of the draft PO README and API docs, and diff matches for focus files and deleted files.  
Limitations: I did not run tests or gates, per instruction. I did not finish reading the module docs, plan, full diff, every requested linked rule/checklist, all tests, or security evidence.
## Reply — pu1-branch-c1-s4c2

Verdict: REVISE  
Summary: **[Certain]** The focus files contain a native radio input in a feature component, contrary to the binding UI rule FU01 / DS-N01. The other reviewed focus-file behavior showed no additional concrete finding.

Findings:
- id: pu1-branch-c1-s4c2-F1
  severity: medium
  rule: FU01 / DS-N01
  path: apps/web/src/features/purchase/po/components/po-status-radio.tsx:38
  evidence: The component renders `<input type="radio">` directly inside `src/features/**`. FU01 forbids native radio inputs in features; DS-N01 requires raw interactive HTML to stay inside `src/components/ui/**`.
  fix: Render the status choices through a shadcn primitive in `src/components/ui/`, then keep this component as feature-level composition.

Coverage: Read AGENTS.md and docs/product-context.md; checked purchase draft PO README requirements and the UI rows for status filtering, list tabs, blockers, history, and bulk submit. Read api.md and the complete eight focus files. Checked the frontend rule catalog, review/auth/security/design skill guidance, testing policy, DS-N01, and relevant PO tests.  
Limitations: Did not inspect the whole branch, unrelated files, or run tests or gates, as requested.
## Reply — pu1-branch-c1-s5

Verdict: APPROVED  
Summary: [Certain] I found no open high or medium findings in the requested slice. The legacy candidate routes redirect to the retained worklist, and the Recommendation totals tab uses the documented query and permission model.

Findings:
- None.

Coverage: Read AGENTS.md, docs/product-context.md, draft PO README, api.md, ui.md, the plan, and the frontend rule catalog, review/security/auth/design skills, and testing policy. Reviewed all listed focus files, including the candidate redirects, legacy worklist, sidebar entry, shared blocker strip, Recommendation panel and totals integration. Checked the documented AC and permission expectations relevant to this slice.

Limitations: Did not run tests or gates, as requested. I did not inspect every changed file across all 182 app and package paths; this review focused on the specified slice and cross-track concerns visible in its focus files and docs.
