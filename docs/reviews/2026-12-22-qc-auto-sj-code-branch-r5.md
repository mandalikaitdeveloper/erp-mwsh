# CODE review, whole branch, round 5: QC automatic SJ number

Reviewed commit: `0f949769e` (the merge of `origin/main` `8037fb5a6`, PR 1077, after `bfee5c7d8` of round 4) · Reviewer: Codex CLI, `gpt-6.3-astra`, effort high (Orca) · Date: 2026-12-23

Verdict: APPROVED
Summary: [Certain] The merge at 0f949769e preserves both changes. The internal SJ mark follows the extracted detail view, and both SJ inputs participate in first-error focus. Inspection and replacement serialize on the Incoming row and preserve each other’s writes.
Findings:
No issues found.
Coverage: Compared the 85-file approved diff at bfee5c7d8 with the 84-file result over 8037fb5a6 and checked the reverse comparison against main. Reviewed 8c399c08e, all ten conflicts, automatic merges and d526683aa. The only new main reader of an SJ number uses QCSjText with sj_number_internal at incoming-detail-view.tsx:181. Main already waits for the enabled warehouse selector in AC35, explaining the missing test diff. The detail test retains both date formatters. Both sets of schema tests, log tests, service methods, module notes and PRD entries remain. Other differences are context, blank lines, overlapping log cleanup and two new number-focus tests. Checked BR63–BR71, AC95–AC101, I22–I23, DS-O04, FF06 and the real date-trigger test. Both security records report PASS. The merge ledger reports 1,061 API, 2,793 shared, 5,668 logic and 1,580 UI tests passing.
### Coverage (owasp.md)
- Idempotency: not found. S11, T08, FS10 and FS12 retain separate command scopes, stored first answers, keyed retries and page-owned attempts.
- Race conditions: not found. D12–D14 and T07 checked. Inspection locks PO, Incoming and lot, checks versions and advances them. Replacement locks Incoming first, checks expected_sj_number and the mark, and leaves versions intact. Combined saves also check locked batches and lot eligibility.
- N+1: not found. D09, T09, FD06 and FQ07 checked. SJ history reads one filtered payload set. Both service tests assert exact calls.
- A01 Access control / API1 / API5 / API7: not found. Release and receive guards, category checks and lot ownership remain separate. No new URL input. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Both routes retain body limits and validation.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No key or token change.
- A05 Injection: not found. Checked tagged SQL, React text and withoutControlChars on request text, including the move lot slug and both SJ values.
- A06 Insecure design / API6: not found. The server checks the eligible HOLD and permits one marked SJ replacement.
- A07 Authentication / API2: n/a. No authentication change.
- A08 Data integrity: not found. Migration 20261222090500 adds nullable decision fields and defaults full_count to false. Migration 20261222230000 defaults the SJ mark to false. Old rows satisfy both sets of checks. Inspection status updates leave the SJ guard inactive.
- A09 Logging and alerting: not found. First saves retain activity logs, replays skip them and audit events remain distinct. No alert change.
- A10 Exceptional conditions: not found. Checked stale refusals, field mapping, focus after unlock, unknown outcomes and reload.
- API3 Object properties: not found. Strict requests and additive response fields preserve both features and older stored answers.
- API4 Resource consumption: not found. Existing request bounds remain. No additional per-lot request.
- API9 Inventory: not found. The merge preserves both registered routes and the approved SJ Postman examples.
- API10 Third-party APIs: n/a. No integration change.
Limitations: Static read-only review. I ran no tests, builds, gates, migrations or browser checks. Migration order and mixed-command concurrency were traced in code. team:whoami could not reach origin/main, so I used the supplied local commits.
