# CODE review, whole branch, round 6: QC automatic SJ number

Reviewed commit: `0b80e418b` (the merge of `origin/main` `c7995607e`, PR 1078, after `0f949769e` of round 5) · Reviewer: Codex CLI, `gpt-6-luna`, effort high (Orca) · Date: 2026-12-23

Verdict: APPROVED
Summary: [Certain] The merge preserves the SJ replacement and hold text behavior, including timeline payloads in detail and write answers. I found one low documentation issue: the old lesson IDs remain cited in a prior plan ledger.
Findings:
- id: C1
  severity: low
  rule: -
  path: docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md:194
  evidence: This ledger still cites L610–L613, and line 208 repeats L610–L613, although L610–L612 were renumbered to L614–L616 on main (L652–L654 on staging); a reader following the current lessons index can reach unrelated lessons.
  fix: Update these historical ledger references to the current lesson IDs or label the IDs as historical at the time of that ledger entry.
Coverage: Compared `git show 4d34b2937 --cc -- apps packages`, `git diff c7995607e...0b80e418b -- apps packages`, and `git diff 8037fb5a6...0f949769e -- apps packages`; checked all six conflict resolutions and the previous round 5 approval. Checked `withSjChanges` in both `projectIncoming` and `loadIncoming`, SJ replacement replay/audit ordering, batch changes, hold actions, write answers, internal marks across incoming/detail/issue readers and print builders, migration order and old-row defaults, and source for the merged hold texts. OWASP coverage: Idempotency not found (S11/T08/FS10/FS12); Race conditions not found (D12–D14/T07); N+1 not found (D09/T09/FD06/FQ07); A01/API1/API5/API7 not found, tenant n/a under S09; A02/API8 not found; A03 n/a (no dependency changes); A04 n/a (no crypto changes); A05 not found (tagged SQL, escaping, and log text); A06/API6 not found; A07/API2 n/a (no auth changes); A08 not found (append-only records and SJ guard); A09 not found (activity/audit logging); A10 not found (error and replay paths); API3 not found; API4 not found (bounded requests, no per-row query); API9 not found (route/Postman state); API10 n/a (no third-party API changes). Limitations: Static read-only review only; I ran no tests, builds, gates, migrations, or browser checks. No per-file execution or runtime verification was performed.

## Dispositions

- C1 (low): rejected. `docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md` is the plan of PR 1078. Its L610 to L613 are the lessons of that PR, which keep these numbers on main (L648 to L651 on staging). Only the three lessons of this branch moved to L614 to L616 (L652 to L654 on staging).
