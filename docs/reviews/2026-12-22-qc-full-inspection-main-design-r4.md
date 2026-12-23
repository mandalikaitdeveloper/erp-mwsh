# QC full inspection on main: DESIGN review, round 4

- Reviewed commit: 574fe32aa (delta from a86959feb)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: REVISE (1 medium)

| ID | Disposition |
|---|---|
| F1 | Accepted. The message names the number and the documents to check and promises no action; AC44 has the reversed issue and the real consumption |

## Reply of the reviewer

```text
Verdict: REVISE
Summary: [Certain] I checked the DESIGN delta at 574fe32aa against both round 3 findings and the corresponding code on main. The draft fix covers corrected checks, but the new recovery message gives two unusable actions after permanent consumption. Extend AC44 and the correction message to cover this case.

Findings:
- id: F1
  severity: medium
  rule: BR19, A10, AC44, DS-W03
  path: docs/modules/qc/full-inspection/data.md:149
  evidence: The new row claims two recoveries, repeated at api.md:83 and README.md:180. On a counted COUNT lot of 1,000, save RECHECK 5, HOLD 9, then another ordinary HOLD 9 through “Cek lagi”. No issues wait. Post CONSUMPTION of 995 from HOLD with a reason. Five remain, which passes goods-issue.shared.ts:175–198. Correcting the newer HOLD would restore five waiting issues, so A10 correctly refuses it. Neither suggested action works. Only LOAN accepts a return (issue.service.ts:449). Permanent consumption blocks count correction (incoming-count-posting.shared.ts:306 and qc.shared.ts:360–362,392–395). An erroneous consumption can instead be reversed to HOLD (issue.service.ts:570–578).
  fix: Keep the refusal and explain that more than five undecided units must remain. Give guidance appropriate to the blocking document. For an erroneous permanent issue, use “Balik Pengeluaran” with the existing permission, then retry. For actual consumption, keep the correction blocked and explain why. Never suggest restoring consumed stock on paper. Add an AC44 case for unchanged history on refusal and successful retry after reversing an erroneous issue.

Coverage: DESIGN round 4, a86959feb..574fe32aa. Checked all changed hunks in README.md, ui.md, data.md, api.md and the round 3 record. Compared relevant flow.md transitions and locks, round 1–2 dispositions, BR19–BR20, AC36–AC48, AB12, A8–A10, I7, Codebase findings and SOP decisions. Changed criteria name screens. No matrix gaps or new unconsumed endpoints. The existing detail supplies both draft slugs and correction flags.
Round 3 F1 is resolved. A new recorded slug survives reversal, and the active slug detects correction of an existing check. Restore and refresh compare both with the action. Uncertain attempts remain separate. Round 3 F2 resolves the low count and loan examples, distinguishes the two refusal messages and specifies COUNT for AC46. F1 above concerns the new exhaustive recovery wording.
Checked AGENTS.md, CLAUDE.md, product context, review prompt, discovery §5, consumer rule, testing policy, DESIGN messages, both rule catalogs, relevant detail rules and both layers of review, security and auth checklists. Compared shared decision and final calculations, Incoming services, decision rules, view, posting, count posting, corrections, QC migrations, issue routes and service, Purchasing follow-up, decision forms, draft storage, refresh, issue detail and quality print. Short backend references use apps/api/src/modules/application/qc/{internal,issue,incoming/internal}.
### Coverage (owasp.md)
- Idempotency: not found in the delta. Checked scoped keys, hashes, unique audit key, replay before version checks and uncertain payload isolation. The documented legacy FS12 follow-up remains unchanged.
- Race conditions: not found. Checked both draft slugs, two-device save and correction, lot locks, aggregate debits and count replacement. T07 execution belongs to CODE.
- N+1: not found. Manually checked ordered detail history, batched plan and PO reads, shared photo selection and local draft comparison. No new per-row calls. Verify T09 and FQ07 in CODE.
- A01 Access control / API1 / API5 / API7: not found. Checked correction kind, PO category, issue action keys, photo membership and account-bound drafts. No user URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Existing route groups and body limits remain. No CORS or header changes.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No credential, secret or transport changes.
- A05 Injection: not found. Checked fixed messages, bounded reasons, mapped print fields and structured queries. No new HTML or SQL.
- A06 Insecure design / API6: found F1. Checked replacement, correction, consumption, loan, settlement and return order.
- A07 Authentication / API2: not found. Existing application identity and replay access checks remain.
- A08 Data integrity: not found. Checked issue marker, waiting versus posted REJECT, corrected history, draft identity and rollback. F1 concerns guidance after refusal.
- A09 Logging and alerting: not found. Checked correction and issue audit paths and move activity logging. No alerting change.
- A10 Exceptional conditions: found F1. Checked draft read failures, stale versions, uncertain saves and correction recovery.
- API3 Object properties: not found. Checked strict request fields, server balances, actor and mapped history.
- API4 Resource consumption: not found. Checked reason and recheck limits and reuse of loaded history. No new list.
- API9 Inventory: not found. Existing screens consume the changed behavior. No new public or integration route.
- API10 Third-party APIs: n/a. No changed third-party response handling.
Limitations: Static delta review only. No tests, gates, browser, database or earlier build branches. team:whoami could not reach origin/main. The requested SHA and review evidence were available locally.
```
