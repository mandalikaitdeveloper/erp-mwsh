# QC full inspection on main: DESIGN review, round 3

- Reviewed commit: a86959feb (delta from 56f722a2c)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (2 medium)

| ID | Disposition |
|---|---|
| F1 | Accepted. The base also holds the newest recorded check, corrected ones included; ui.md → States, AC47 |
| F2 | Accepted. AC44 has both recoveries, and one message names both; AC46 names a COUNT incoming |

## Reply of the reviewer

```text
Verdict: REVISE
Summary: [Certain] I checked the DESIGN delta at a86959feb against the six round 2 dispositions and the code at that commit. A corrected check can revive stale entries, and the new recovery instruction can direct staff to a blocked count correction. Both cases need explicit acceptance criteria.

Findings:
- id: F1
  severity: medium
  rule: BR19, BR20, AC40, AC47
  path: docs/modules/qc/full-inspection/ui.md:190-195
  evidence: Device A stores five issues for the first check with base (null, check). Device B saves those five as RECHECK and a corrector reverses it before A reads again. The newest uncorrected slug is null again. Both reopening and accepting a new version pass the base comparison, restoring the five despite AC40. The same sequence after a first RECHECK restores a stale second check. The legacy exception only protects drafts without a base. Incoming already returns all decision slugs and reversed flags (incoming-decision-view.shared.ts:248-261).
  fix: Include the latest recorded quality decision slug, even when corrected, alongside the active predecessor and action. Compare both at restore and refresh. Test a save followed by correction before A sees either change, including a previously marked first draft. Preserve the separate uncertain attempt.
- id: F2
  severity: medium
  rule: A10, BR19, AC44, AC46
  path: docs/modules/qc/full-inspection/api.md:83
  evidence: On a counted COUNT lot of 1,000, save RECHECK five, HOLD nine, then replace that HOLD through Cek lagi with another HOLD of nine. No issue waits now. A loan of 995 from HOLD leaves five, which passes the positive HOLD guard (goods-issue.shared.ts:47-51,175-198). Correcting the newer HOLD would restore the five waiting issues. The new refusal instructs staff to correct the count first (data.md:149). That operation fails while the loan is outstanding (incoming-count-posting.shared.ts:305-306 and qc/internal/qc.shared.ts:360-362,392-395). The count was accurate. AC44 also says “The same refusal” after specifying “Koreksi Cek ulang dulu”, conflicting with the new correction message.
  fix: Distinguish the two recovery cases in AC44 and the error table. For a low count, correct the count. For a loan, restore enough HOLD through an actual return and retry the quality correction. Test unchanged history on refusal and successful retry after returning one unit in this example. Use COUNT or LEGACY for AC46 because DIRECT excludes manual HOLD issues.

Coverage: DESIGN round 3, 56f722a2c..a86959feb. Checked every changed hunk in README.md, ui.md, data.md, api.md and the round 2 record. Checked the relevant transitions and locks in flow.md and the round 1 dispositions. Reviewed BR19–BR20, AC36–AC48 including AC40, AC44, AC46 and AC47, AB12, A8–A10, I7, SOP decisions, Codebase findings, screen sources, endpoint consumers and permission cells. The changed ACs name screens. No empty matrix cells.
Round 2 F1 now covers refresh and F2 restricts unmarked drafts. F1 above covers the remaining marked-draft case. R2 F3 separates posted and waiting issues. R2 F4 resolves the low-count example only. R2 F5 adds both Goods Issue elements and names both legacy commands. The existing QCReasonDialog already displays their 400 messages. The deferred FS12 work remains a known deviation while those dialogs and hooks stay unchanged (DESIGN.md:916, backlog B5). R2 F6 adds the requested callers.
Checked AGENTS.md, CLAUDE.md, product context, review prompt, both rule catalogs, relevant rule details, auth, security and code review checklists, discovery §5, module consumer rules, DESIGN messages and testing policy. Compared both shared calculations, Incoming decision and final services, decision rules, view, posting, corrections, count posting, QC migrations, issue service and guards, Purchasing follow-up, decision forms, draft storage, refresh, report and mutation hooks. Short backend references are relative to apps/api/src/modules/application/qc/ or incoming/internal/ there.
### Coverage (owasp.md)
- Idempotency: not found in the delta. Checked actor scopes, payload hash, locked replay before version checks and uncertain draft isolation. Existing B5 limitation noted above.
- Race conditions: found F1. Checked two-device refresh, correction order, lot locks, aggregate HOLD debits and atomic count replacement. T07 execution belongs to CODE.
- N+1: not found. Manually checked batched PO history, shared photo selection, plan reads and lot grouping. No per-row HTTP call proposed. Verify T09 and FQ07 in CODE.
- A01 Access control / API1 / API5 / API7: not found. Checked correction kind, category, issue write and reversal keys, PO photo membership and actor scope. No supplied URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Existing application route group and limits remain. No header or CORS changes.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret, credential or transport change.
- A05 Injection: not found. Checked reason limits, mapped report data and structured filters. No new raw SQL or HTML.
- A06 Insecure design / API6: found F1 and F2. Checked repeated inspections, replacement, correction and loan order.
- A07 Authentication / API2: not found. Existing application identity and replay access checks remain.
- A08 Data integrity: found F1. Checked stale issue lines, settled REJECT, reversal, marker immutability and historical Purchasing lines. No job or callback change.
- A09 Logging and alerting: not found. Checked audit events for correction and stock effects, and move activity logging. No alerting change.
- A10 Exceptional conditions: found F1 and F2. Checked failed draft reads, stale versions, recovery messages and lost responses.
- API3 Object properties: not found. Checked strict inputs, server quantities, actor and mapped decision history.
- API4 Resource consumption: not found. Checked recheck and reason limits, existing body bounds and batched reads. No new list.
- API9 Inventory: not found. Changed operations have screen consumers. No public or integration route added.
- API10 Third-party APIs: n/a. No changed third-party response handling.
Limitations: Static delta review only. No tests, gates, browser runs, database queries or earlier build branches. team:whoami could not reach origin/main. The requested SHA and review evidence were available locally.
```
