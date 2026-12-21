# CODE review r1 — whole branch (parts no track review covered), back-merge QC final decision (#995)

Reviewed SHA: ce0b6ceb7 · Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` · Date: 2026-12-21
Scope: the contract lock f60aa5fc0..013311696 (apps/api/prisma, packages), T22 9cebe2450, records 3cd3e0202..ce0b6ceb7 (docs, Postman); 8 slices. The be and fe track diffs had their own CODE reviews (code-be-r1/r2, code-fe-r1); the T1 merge commit is a mechanical side pick of reviewed main and staging code (plan N4).

## Verdicts per slice

- ca: REVISE
- cb: APPROVED
- cc: APPROVED
- cd: APPROVED
- da: APPROVED
- db: REVISE
- ta: REVISE
- tb: APPROVED

## Findings

### ca
- id: ca-F1
  severity: low
  rule: G14
  path: apps/api/prisma/migrations/20261221090300_qc_lot_quality/migration.sql:126
  evidence: Komentar memakai frasa Indonesia “baris cacat”; aturan repo mewajibkan komentar kode berbahasa Inggris.
  fix: Ganti frasa itu dengan istilah bahasa Inggris yang sesuai domain.


### db
- id: db-F1
  severity: low
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:401
  evidence: Rollout says run every command from repo root, but `bunx prisma migrate status` lacks `--cwd apps/api` or `cd apps/api`. It does not match deploy command’s working directory.
  fix: Run status with `bun run --cwd apps/api prisma migrate status` or state that it must run from `apps/api`.
- id: db-F2
  severity: low
  rule: -
  path: docs/modules/qc/final-decision/flow.md:127
  evidence: Adapter steps say receive keeps one posting group per receipt row, then say caller stores the group ID. Penyerahan section says one group per document action and stores `receive_posting_group_id`. Current handover service calls `postReceipt` and stores one returned group ID; adapter reference points to a separate per-row receive helper.
  fix: Name incoming receipt and Penyerahan receive separately. State each group cardinality and stored field for each path.


### ta
- id: ta-F1
  severity: low
  rule: H01
  path: apps/web/src/test/qc/issue/issue-item-display.test.tsx:55
  evidence: `itemIssue()` still includes `released_qty` and `releases` after T22 removed both from the shared issue response contract. Schema parsing strips them, so fixture no longer represents valid wire data.
  fix: Remove both properties from the fixture.


## Dispositions

- ca-F1 rejected: the comment is in main's migration SQL, renamed only; plan BR9 and Design → Migrations step 1 forbid an edit of its SQL (a changed file changes its checksum on every applied database).
- db-F1 accepted (low, fixed with the next batch): the Rollout note runs `migrate status` from `apps/api`.
- db-F2 accepted (low, fixed with the next batch): flow.md names the incoming receipt (one group per receipt row) and the Penyerahan receive (one group per document action, `receive_posting_group_id`) apart.
- ta-F1 accepted (low, fixed with the next batch): the web issue fixture drops `released_qty` and `releases`.
- Only low findings are open, so the round counts as APPROVED (review-loop step 6).

Low findings db-F1, db-F2, ta-F1 fixed in aab9cc7a8.
