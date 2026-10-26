# CODE review r1 slice docs — open issues batch 2 Part A

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5 execution). Reviewed commit: `8afdc6b4`. Diff: `git diff a1d94e57..8afdc6b4`, slice file list in the prompt.

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] No open high or medium findings. Three low documentation inconsistencies remain.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/docs/application/rbac/division/README.md:30
  evidence: Line 17 documents `visibility=hidden|all`; line 30 says no endpoint returns hidden Divisions.
  fix: Remove or update the stale out-of-scope statement.

- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-10-26-open-issues-batch-2.md:12
  evidence: Plan labels T1–T14 as Part A, but T14 defines design work for Part B’s open business rules.
  fix: Label Part A as T1–T13 and identify T14 as Part B design work.

- id: F3
  severity: low
  rule: H03
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:439
  evidence: `visibility` description says `hidden` and `all` require `system:division:manage`; the API docs and service also allow `is_system`.
  fix: Document the system-account bypass in the collection description.

Coverage: Required instructions, full plan, all files in `slice-docs.txt`, CODE diff in 150-line ranges, API docs and relevant Postman request. Read backend/frontend rule catalogs, OWASP checklist, testing policy, DESIGN, and requested review/auth skill checklists. Checked cited Division service, reject route, sequence/purge references, migrations, queue registration, and worker. Did not run tests or gates, per instruction.

### Coverage (owasp.md)
- Idempotency: found: Plan and BE evidence specify replay, parallel same-key requests, and purge idempotency; tests and runtime were not rerun.
- Race conditions: found: Checked documented atomic sequence allocation, attachment lock, and stop-migrate-start deployment order.
- N+1: found: Evidence specifies one purge batch query, capped at 200; source references confirm batch and per-row S3/update flow.
- A01 Access control / API1 / API5 / API7: found: Checked documented Division permission and system bypass; service contains hidden/all guard. Tenant isolation: n/a (S09); no user-supplied URL checked.
- A02 Misconfiguration / API8: n/a: This docs slice changes no security configuration or public route.
- A03 Supply chain: n/a: No dependency change.
- A04 Cryptography: n/a: No credential or cryptography change.
- A05 Injection: found: Evidence specifies tagged SQL and code-defined enum values; migration references reviewed.
- A06 Insecure design / API6: found: Evidence records sequence burn remediation, attachment cap, and purge retry behavior.
- A07 Authentication / API2: n/a: No login or refresh change.
- A08 Data integrity: found: Checked sequence constraints/backfill references and tombstone retention documentation.
- A09 Logging and alerting: found: Evidence specifies purge count logging and job failure; alerting has no repo rule.
- A10 Exceptional conditions: found: Evidence documents sequence exhaustion and S3 failure retry; source references show processor throws on partial failure.
- API3 Object properties: found: Evidence says Division response adds no field; shared response contract not revalidated in this docs review.
- API4 Resource consumption: found: Checked purge batch cap, attachment total cap, and Division `take` maximum in docs.
- API9 Inventory: found: Postman collection includes Division `visibility`; no public route added.
- API10 Third-party APIs: found: Evidence documents S3 failure handling and BullMQ retry; tests not rerun.

Limitations: Review used provided diff and current checkout at `8afdc6b4`. Did not run tests or gates. Verified cited implementation by read-only inspection; did not independently reproduce runtime behavior.

## Dispositions

- F1 (low): accepted. Removed the stale out-of-scope line in the division README.
- F2 (low): accepted. The plan brief now says Part A is T1–T13 and T14 is the Part B design step.
- F3 (low): accepted. The Postman `visibility` description names the system-account bypass.
