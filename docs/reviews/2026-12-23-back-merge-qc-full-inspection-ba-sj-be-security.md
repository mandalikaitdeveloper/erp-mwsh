# Security review — back-merge of main #1077, #1078, #1079 into staging (backend)

Scope: apps/api/src/modules/application/qc, apps/api/prisma (schema.prisma, migrations 20261222090500, 20261222160000, 20261222230000, 20261223090000), packages/shared/src/qc
Skill: backend-security-review
Findings: none. Rules checked: S01, S05, S10, S11, S12, S13, S14, D04, D12-D14, H02-H04, T07-T11.
Remediation: none needed.
Re-review: routes of the touched module were listed and read. The merge adds no route that main did not review. Each new route keeps its main gate:
POST /:slug/full-inspections (qc:incoming:release), PATCH /:slug/decisions/:decisionSlug/hold-action (qc:incoming:decide), PATCH /:slug/counts/:countSlug/hold-action (qc:incoming:count).
Each has validate("param"), a body limit, validate("json"), and a service check of the PO category key (QC category keys on staging: assertQcCategory). Each has tests for 401, 403, and the main errors.
The services keep the item model (BR2): lockItemLots, the item stock ledger, assertItemUnitQuantities. No raw SQL with interpolation was added.
The repair migration 20261223090000 renames only catalog-checked objects and replaces one trigger function body; it reads no user input. A test proves the defect and the repair (AC7, AC8).
Coverage: idempotency (replay tests of full inspection and hold actions pass), races (held-lock race tests pass), N+1 (statement-count tests pass), OWASP API1/API5 (category and key checks), API3 (strict bodies refuse computed fields): found none. Rest of the OWASP lines: n/a, no change.
Abuse-case walk: tamper, repeat, low-privilege, other category, negative quantity, posted record: all refused by the tests named above. File/CSV: n/a (hold-action upload keeps the main checks).
Addendum #1085 (merge of 6ce6ff1311): the merge removes code only (the destructive test, its Goods Issue posting, `special_sample_qty`, `special_test_id` of `qc_issues`), plus the migration `20261223090000_qc_no_destructive_test` (byte-equal to main; a guard refuses destructive data, then it drops the objects). It adds no route and no permission. The staging-only paths of BR9 hold no reference to the removed fields (AC14 `rg`: same lines as main). The repair migration moved to `20261223100000` so it runs after it (BR11); it reads no user input. Abuse cases: a stored old answer with `destructive` or `special_sample_qty` still parses and the request schema refuses the old `destructive` key (S10, tests pass). Coverage: idempotency, races, N+1: found none, tests pass; other OWASP lines n/a, code removal only.
Status: PASS
