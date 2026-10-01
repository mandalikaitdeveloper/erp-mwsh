# Recipes review issue ledger

Updated:2026-10-01. User authorized fixing all discovered review issues. Source reports: backend security/quality and frontend security/quality in this directory. Current implementation commits:8980649,db3ab13,29f18501; final gate evidence:b9ebcad8. Existing user spec edits remain outside these commits.

| ID | Finding | Resolution / evidence | Status |
| --- | --- | --- | --- |
| S01 | Owner disclosure before enqueue/after job eviction | Validate owned cache/request marker before and inside lock; inaccessible UUID404; lifecycle/HTTP regressions | CLOSED |
| Q01 | New/empty recipes never counted as created | Outcome derives from prior material count; new/empty/populated tests | CLOSED |
| BQ01 | Retry double counts checkpointed groups in progress | Filter checkpointed groups before chunking; retry progress regression | CLOSED |
| BQ02 | Missing import/manual mutation barrier coverage | Four real PostgreSQL FG-lock cases: upsert/delete, both orderings, replay | CLOSED |
| F01 | Polling repeats401/403/429 | ApiClientError interval guard; RED3 -> GREEN6 | CLOSED |
| FQ01 | Hook imports helper from components (FL1-FL3) | Move pure recipe-print.ts to feature root; consumers/docs updated; web gate/build pass | CLOSED |
| FQ02 | Popup throw leaves print busy | Synchronous open inside try/finally; RED1 -> GREEN5 action tests | CLOSED |

No open code finding remains in the listed Recipes reports. Closed findings retain their original explanation for traceability; historical approval text is labeled explicitly.

## Separate verification limitations

- Browser UIT U01–U22: deferred by explicit user instruction; stays BLOCKED.
- Actual Excel opening: unavailable application/tooling; stays BLOCKED.
- Whole API suite:30 Purchase failures; isolated Purchase create returns422 instead of201. This is a verification failure, not a closed Recipes review finding. Root cause has not yet been established.
- Migration suite:two Purchase tests require a separate disposable database, inconsistent with the current user instruction to use existing .env.test. No guard weakened, database created or env overridden.

User confirmed “Fokus review Recipes”. Purchase failures remain outside this remediation scope and continue to be reported as verification limitations.

## DeepSeek recap

NOT RECEIVED. When provided, verify each point against current code, map duplicates to IDs above, add new verified findings with source/location, and record tests/remediation/re-review. This ledger does not claim review of a report that has not been supplied.
