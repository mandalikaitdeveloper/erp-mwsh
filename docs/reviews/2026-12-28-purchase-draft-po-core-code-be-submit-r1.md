# CODE review r1 — purchase-draft-po-core, track be-submit

- Reviewed commit: `a2c0000059` (diff `1cec274f52..a2c0000059 -- apps packages`, tasks T28-T30)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slices: pu1-besubmit-c1-s1 pu1-besubmit-c1-s2; each in a detached review worktree; `git status --short` empty after each run
- Author: claude:sonnet (Orca worker)
- Verdict: REVISE (1 medium, 1 low)

## Reply — pu1-besubmit-c1-s1

Verdict: APPROVED  
Summary: [Certain] The bulk submit service follows the documented per-draft submit, authorization, replay, and race handling. One low-severity contract gap remains: the response schema accepts message values that violate its documented rule.

Findings:
- id: pu1-besubmit-c1-s1-F1
  severity: low
  rule: -
  path: packages/shared/src/purchase/po/po-draft.schema.ts:127
  evidence: The schema allows any `message: string | null` independently of `code` and `outcome` (lines 127–140). Its comment says the message is present only for `SUBMIT_REJECTED`, else null. For example, `{ outcome: "SUBMITTED", code: null, message: "unexpected" }` parses.
  fix: Add a cross-field refinement requiring a non-null message only for `FAILED` rows with `code === "SUBMIT_REJECTED"`.

Coverage: Read AGENTS.md, product context, the draft PO README, API and UI docs, plan rows T28–T30 and track ledger, the be-submit security evidence, backend rules and review/auth checklists, testing policy, focus files, and the saved diff. Checked bulk submit scenarios for idempotency, concurrent writes, and bounded per-draft queries.  
Limitations: Tests and gates were not run, as requested.

## Reply — pu1-besubmit-c1-s2

Verdict: REVISE  
Summary: [Certain] The route’s auth checks and bulk result coverage are present. The activity log does not meet T29’s requirement to record each slug with its individual outcome.

Findings:
- id: pu1-besubmit-c1-s2-F1
  severity: medium
  rule: S02
  path: apps/api/src/modules/application/purchase/po/approval/approval.controller.ts:38
  evidence: `bulkSubmitDescription` logs the slugs and aggregate submitted, published, and failed counts, but never associates each slug with its outcome. T29 requires “one `logActivity` call with each slug and outcome”; the route test at `po.bulk-submit.routes.test.ts:101-117` checks slugs and aggregate counts only. With mixed results, the log cannot show which PO failed.
  fix: Include each logged slug with its corresponding outcome, while keeping the description within the 255-character limit and summarizing omitted entries.

Coverage: Read AGENTS.md, docs/product-context.md, the draft PO README, api.md, ui.md, T28–T30 plan rows, Ownership row, be-submit ledger rows, security evidence, backend rule references, auth and code-review skills, testing policy, full focused controller/route/auth/fixture/race/service test files, shared schema files, and saved diff. Reviewed idempotency, concurrent writes, N+1 behavior, endpoint 401/403 and act-as handling, and relevant AC/AB test assertions.  
Limitations: Tests and gates were not run, as instructed.

## Dispositions

- pu1-besubmit-c1-s2-F1 (medium, S02): accepted. Fix `6a694be8a2`: the log pairs each slug with its outcome, failed drafts first, the rest as "+N lainnya", within 255 characters.
- pu1-besubmit-c1-s1-F1 (low): accepted (lows are fixed on the branch). Fix `e1855c6546`: the shared row schema refuses a message outside a FAILED row with the code SUBMIT_REJECTED.
