# CODE review be r4 — item S3b-2 RM engine

- Reviewed commit: 62e448d39 (be, fix-only delta 87173a0f4..62e448d39 for QA finding Q3)
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`

## Reply

Verdict: APPROVED
Summary: [Certain] Q3 is fixed for skipped items with unreadable SKUs and for readable SKUs with corrupt item data. Counts and `skipped_items` remain consistent; the delta adds no high or medium defect.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:477
  evidence: If `batch` is empty with no skipped items, the fallback message has no cause and reports “0 RM dilewati”. The added tests do not cover this zero-candidate case.
  fix: Omit the zero-count suffix and provide a message for the no-candidate case, or return before calling this resolver.

Coverage: Read the full 96-line delta, prior CODE review and QA Q3 disposition, the resolver and its run call site, and the added tests. Checked cause counts, `skipped_rm_count`, SKU-only `skipped_items`, and that this delta does not change the existing tagged SKU query or add per-item queries.
Limitations: Did not run tests or gates, per review instructions. `bun run team:whoami` could not reach `origin/staging`; review remained read-only.
## Dispositions

- QA Q3 fixed and confirmed.
- F1 (low): accepted. Reachable at `rm-forecast.run.shared.ts:864` (global run with no eligible item). Fix dispatch `spec-be12.md`: the message is "Tidak ada RM yang direncanakan untuk di-run." with no "0 RM dilewati" suffix; then a fix-only delta round (r5) so the CODE review covers the head code.
