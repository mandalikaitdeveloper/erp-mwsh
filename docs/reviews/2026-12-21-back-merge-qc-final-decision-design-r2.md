# DESIGN review r2 — back-merge QC final decision (#995) into staging

Reviewed SHA: bd6bbfb1e (delta f40a476bc..bd6bbfb1e) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: Round 1 F1–F6 and F8–F9 dispositions are addressed; F7 remains underspecified. Delta introduces an audit remapping defect because source_id identifies source document, not source line.

Findings:
- id: F11
  severity: high
  rule: D13, S17
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:189
  evidence: Staging penyerahan.service.ts writes audit rows per line but sets source_id to document.id and posting_group_id to that line’s group (HEAD lines 300-304, 364-369). Therefore source_id cannot identify the new per-line qc_handovers row. Remapping by source_id cannot uniquely associate events when source document has multiple lines; it risks linking all events to one target or leaving invalid linkage.
  fix: Map each event using posting_group_id to the source line’s posting_group_id or reverse_posting_group_id, then set handover_id to that line’s target document; precheck missing or duplicate mappings.
- id: F12
  severity: medium
  rule: D06
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:193
  evidence: F7 disposition asked for exact final Prisma/shared enum sets, but “Every other QC enum = main’s set plus any staging-only value that a dormant A1 column holds” leaves the sets conditional and unnamed. Plan gives no inventory of those enums/values or migration handling, so parity and retained-value proof cannot be reviewed.
  fix: Enumerate every final QC enum and exact values, identify each dormant column retaining staging-only values, and specify casts/backfill or removal for all other values.

Coverage: Confirmed HEAD bd6bbfb1e; reviewed plan delta f40a476bc..bd6bbfb1e, round 1 dispositions, D/S11/A08 rules, staging Penyerahan audit writes, item ledger and stock locks, main QCHandover/QCHandoverItem/QCAuditEvent schema, and cited main QC migrations. Confirmed BR11 stock_place correction and lock-order/idempotency additions.
Limitations: No tests or migrations run, as instructed; review limited to delta and named evidence.
## Dispositions

- F11 accepted. Verified: `penyerahan.service.ts:300-304` writes `source_id: document.id` and the line's `posting_group_id`. The remap now matches by posting group, with a one-match precheck.
- F12 accepted. The enum inventory is parsed from both schemas and written as a table; only `QCAuditEventType` and `QCPenyerahanStatus` have staging-only values.
- Added from a teammate session note (verified): `qc_handover_items` leaves the frozen legacy table list (`frozen-legacy-tables.arch.test.ts:29`); the #995 port names no other frozen table.
