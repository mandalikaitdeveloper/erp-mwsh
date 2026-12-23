# QC full inspection on main: DESIGN review, round 5

- Reviewed commit: b03a44701 (delta from 574fe32aa)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: APPROVED (0 findings)

## Reply of the reviewer

```text
Verdict: APPROVED
Summary: [Certain] Round 4 F1 is resolved at b03a44701. The refusal now states the required balance and names the documents to check without suggesting that staff reverse genuine consumption. No findings remain in the round 5 delta.

Findings:
- None.

Coverage: DESIGN round 5, 574fe32aa..b03a44701. Checked every hunk in docs/modules/qc/full-inspection/{README.md:180,api.md:83,data.md:149} and the main design r4 record against r1–r3 dispositions. Cross-checked ui.md actions, permission matrix and draft states, flow.md correction order and locks, BR19–BR20, AC36–AC48, AB12, A8–A10, I7, Codebase findings and SOP decisions. AC44 names screens. No empty permission cells, missing field sources or unconsumed endpoints in the delta.

Traced AC44 on a counted COUNT lot of 1,000 with RECHECK 5, HOLD 9 and a replacement HOLD 9 through “Cek lagi”. The replacement leaves zero waiting issues. A reasoned CONSUMPTION of 995 leaves five. Correcting the replacement would restore five waiting issues, so A10 refuses it without changing history. Both AC44 and the API specify a balance above five. “Balik Pengeluaran” restores 995 to HOLD for an erroneous issue, allowing a retry with current versions. Actual consumption leaves the correction blocked. A loan return of one instead leaves six and permits correction. See qc/internal/goods-issue.shared.ts:175–198, qc/issue/issue.service.ts:449,509,545–598 and qc/incoming/internal/incoming-decision-correction.shared.ts:31–46 under apps/api/src/modules/application/.

Checked AGENTS.md, CLAUDE.md, product context, review prompt, discovery §5, Consumer rule, testing policy, DESIGN messages, both rule catalogs and relevant review, security and auth checklists. Compared shared decision and final calculations, Incoming decision and final services, decision rules, view, count posting, corrections, relevant QC migration constraints, Goods Issue routes and service, Purchasing follow-up, decision forms, draft storage and refresh, quality print, issue detail and QCReasonDialog.

### Coverage (owasp.md)
- Idempotency: not found. Checked actor scopes, request hashes, audit uniqueness, replay order and reversal attempts. The documented legacy FS12 follow-up is unchanged.
- Race conditions: not found. Checked lot locks, aggregate debits, history after correction and atomic count replacement. No new transition.
- N+1: not found. Manually checked loaded histories, batched PO and photo selection and local message rendering. No additional per-row reads or requests.
- A01 Access control / API1 / API5 / API7: not found. Checked correction kind, PO category, issue reversal permission and photo membership. No supplied URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Existing application routes, headers and body limits unchanged.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No credential or transport changes.
- A05 Injection: not found. Fixed error text with a server quantity. No new SQL or HTML interpolation.
- A06 Insecure design / API6: not found. Checked erroneous and genuine consumption, loan return, higher count and repeated checks.
- A07 Authentication / API2: not found. Existing application identity and replay access checks remain.
- A08 Data integrity: not found. Checked waiting versus posted REJECT, reversal to the original condition and unchanged history on refusal.
- A09 Logging and alerting: not found. Checked correction and reversal audit events and activity logging. No new alerting behavior.
- A10 Exceptional conditions: not found. Checked 400 QC_STATE_INVALID, dialog error display, stale versions and failed draft reads. Round 4 F1 is closed.
- API3 Object properties: not found. Checked validated correction and reversal inputs, server balances and mapped responses.
- API4 Resource consumption: not found. Checked reason limits, recheck cap and use of existing history. No new list.
- API9 Inventory: not found. Existing screens consume the behavior. No added public or integration route.
- API10 Third-party APIs: n/a. No third-party response changes.

Limitations: Static DESIGN delta review only. No tests, gates, database, browser or earlier build branches. T07–T09 and FQ07 execution evidence belongs to CODE. team:whoami could not reach origin/main, but the requested SHA and evidence were available locally. A10 remains for user confirmation in the start bundle.
```
