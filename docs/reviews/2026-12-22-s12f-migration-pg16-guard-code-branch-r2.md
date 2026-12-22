# CODE review r2 — S12f migration guard for PostgreSQL before 18

- Stage: CODE (Bug tier), round 2 (delta only)
- Reviewed commit: d0f32d6958890874acd97c765822c4758712cc3f
- Delta: `git diff 9504f962b..d0f32d695` (only the r1 record; no code change since r1)
- Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only`, new session
- Verdict: **APPROVED**

## Findings and dispositions

- F1 (r1, medium, T05): closed. The reviewer accepted the r1 evidence: PostgreSQL 18.4 keeps the user-given NOT NULL name, and the assertion at `apps/api/src/test/migration/item-s12f.migration.test.ts:286-289` shows no generated `_not_null` row.
- No new finding.

## Candidate lessons

- L639 (the incident itself: an unguarded PostgreSQL 18 constraint name broke CI on postgres:16).
