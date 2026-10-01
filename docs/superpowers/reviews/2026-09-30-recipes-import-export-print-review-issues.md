# Recipes review issue ledger

Updated:2026-10-01. User authorized fixing all discovered review issues. Source reports: backend security/quality and frontend security/quality in this directory. Current implementation commits:8980649,db3ab13,29f18501; final gate evidence:b9ebcad8. Existing user spec edits remain outside these commits.

| ID | Finding | Resolution / evidence | Status |
| --- | --- | --- | --- |
| S01 | Owner disclosure before enqueue/after job eviction | Validate owned cache/request marker before and inside lock; inaccessible UUID404; lifecycle/HTTP regressions | CLOSED |
| Q01 | New/empty recipes never counted as created | Outcome derives from prior material count; new/empty/populated tests | CLOSED |
| BQ01 | Retry double counts checkpointed groups in progress | Filter checkpointed groups before chunking; retry progress regression | CLOSED |
| BQ02 | Missing import/manual mutation barrier coverage | Four real PostgreSQL FG-lock cases: upsert/delete, both orderings, replay | CLOSED |
| F01 | Polling repeats401/403/429 | ApiClientError interval guard; RED3 -> GREEN6 | CLOSED |
| FQ01 | Pure print helper lived under `components/`, creating a feature-layer ownership violation | Move pure `recipe-print.ts` to the feature root; consumers/docs updated; web gate/build pass. This is separate from the machine-gated FL1–FL3 schema/service/query boundaries. | CLOSED |
| FQ02 | Popup throw leaves print busy | Synchronous open inside try/finally; RED1 -> GREEN5 action tests | CLOSED |

No open code finding remains in the listed Recipes reports. Closed findings retain their original explanation for traceability; historical approval text is labeled explicitly.

## Separate verification limitations

- Browser UIT U01–U22: deferred by explicit user instruction; stays BLOCKED.
- Actual Excel opening: unavailable application/tooling; stays BLOCKED.
- Whole API suite: the historical 30 Purchase failures are CLOSED by the local CI remediation below.
- Migration suite: the historical two Purchase URL guard errors are CLOSED; exact local `.env.test` and CI database targets are now accepted, with isolated schemas and cleanup preserved.

User originally confirmed “Fokus review Recipes”. On 2026-10-01 the user expanded scope to fix CI and verify every CI job locally; this supersedes the earlier Purchase exclusion.

## DeepSeek recap

RECEIVED2026-10-01. Verified against HEAD3cc693ba and working content. Fresh initial security gate PASS80 files/2 scopes; recap gate failures describe an earlier revision.

| Recap ID | Evaluation / resolution | Status |
| --- | --- | --- |
| C1a | Combined evidence already covers both scopes; dedicated frontend evidence also renamed to recognized suffix | CLOSED |
| C1b | Exact Status: PASS already committed | CLOSED / previously fixed |
| C1c | Helper move already committed29f18501; no missing committed path | CLOSED / previously fixed |
| C1d | Corrected stale hash path, recalculated current hashes, refreshed contract/integration docs and this ledger | CLOSED |
| D3 | Corrected the helper relocation label: it is feature-layer ownership, not the machine-gated FL1–FL3 schema/service/query rule set | CLOSED |
| D5 | Security gate now reports `SECURITY_SOURCE` for a changed production path missing from the working tree instead of throwing; regression test added | CLOSED |
| S1 | Use actual typed QueryClient cache queries; no `as never` in the polling regression test. Pre-existing backend `import.service.test.ts` casts were outside this fix. | CLOSED |
| S2 | CREATE vs UPDATE decided from prior ingredient count under same FG lock; HTTP audit regression | CLOSED |
| S3 | Compress owned internal snapshot gzip-base64; repeated1000-row regression proves reduced storage and same preview | MITIGATED; full rows and temporary result summary remain in Redis by design, no database checkpoint |
| S4 | Public group schema removes master PKs; private backend snapshot retains them; shared/HTTP regression | CLOSED |
| S5 | Completed result uses validated BullMQ returnvalue; active progress/result uses Redis summary; malformed returnvalue remains an explicit failed-job path | CLOSED |
| S6 | Runtime shared schema parsing for list/detail/upsert/delete/material pagination; malformed4-response regressions | CLOSED |
| S7 | Remove whole-form items watch; selected RM subscription belongs to row via exact useWatch; memoized saved labels | CLOSED |
| S8 | Explicit type=button on every non-submit recipe action | CLOSED |
| N1 | Central RECIPE_IMPORT_CACHE_PREFIX used by service/worker/cache helper | CLOSED |
| N2 | Remove redundant truncation of fixed orphan messages | CLOSED |
| N3 | Ordinal key distinguishes allowed duplicate RM rows in stateless read-only detail; no reorder/edit state | RETAINED with rationale |
| N4 | Local namespaced UI URL schema derives shared fields; approved exception, no wire mirror | RETAINED; advisory warning reported |
| N5 | Memoize columns; printList/printSingle callbacks stable | CLOSED |
| N6 | Count join already proves material existence; use base FG filters without redundant EXISTS | CLOSED |
| R1–R4 | Previously committed fixes remain; scoped tests repeated after this batch | CLOSED |

No scope expanded to Purchase. User spec edits are preserved. No browser UIT executed. Test counts below come from fresh commands, not reviewer estimates.

DeepSeek fixes committed as44c68d11. Fresh post-commit security gate PASS85 files/2 scopes. Final fresh scoped counts: API93,shared333,FE logic766/UI667; gate/build/Postman PASS. Optional S3 global capacity remains documented; N3/N4 retained with rationale.

## Local CI remediation — 2026-10-01

- PO HTTP fixtures use September dates but production correctly rejects PO dates before the current month. October runs therefore returned422 on create and caused30 downstream failures. Freeze the test clock before token minting and fixture setup; restore the real clock after the suite. Production date validation is unchanged.
- Query the amendment audit by its exact description rather than ordering same-timestamp events under the frozen clock.
- Purchase migration guards accept only the existing loopback `Flamboyan`/`flamboyan_test`:5432 target (optional `schema=public`) or CI `purchase_test`/`purchase_hardening_test`:55439 target. Other URL options/hosts/databases remain rejected. Unique fixture schemas, rollback/drop cleanup and migration-path discovery guards remain in place. No new database or environment override.
- Fresh CI-equivalent verification: API2344 pass/0 fail; migrations79 pass/3 existing skips/0 fail; shared333 pass; frontend logic766 pass/UI667 pass; uncached monorepo gate, root tooling75 tests, workflow/typecheck/parity/security all PASS. See verification report for commands and logs.
- Browser UIT remains explicitly deferred. Local results do not claim remote CI has passed.
- GitHub run36835471209 exposed one Forecast lock-test unhandled rejection despite local PASS; all30 Purchase failures were gone and the four other CI jobs passed. Both lock helpers now observe rejection immediately and rethrow after COMMIT for the original assertion. Fresh Forecast119 tests/full API2344 tests/uncached gate PASS; remote rerun pending push of this follow-up.
