# CODE review, track be, round 2

- Reviewed SHA: `4a38a123b` (delta `a9f5e020b..4a38a123b`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: APPROVED
Summary: [Certain] I reviewed the backend delta from a9f5e020b to 4a38a123b against the revised API and data rules. All accepted changes are present, including the agreed portion of F3. No high or medium finding remains open in this scope.

Round 1:
- F1 fixed — apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:278–286,405–416, incoming-count-view.shared.ts:108, incoming-decision-view.shared.ts:273, incoming-lock.shared.ts:103–106,113–120. Only GET detail builds the three fields. All ten write services store the projection without them. The 13 cases in apps/api/src/test/qc/incoming/incoming.hold-action-answers.test.ts:50–131 check the answer, replay and persisted payload. incoming.hold-action.routes.test.ts:72–99 covers both HOLD kinds and a batch writer without QC read.
- F3 fixed for the accepted scope — apps/api/src/modules/application/qc/incoming/internal/incoming-hold-action.shared.ts:70–104 and incoming-read.shared.ts:395–416. History ranks up to 20 keys per HOLD and fetches texts for up to 20 changes per lot and their predecessors. The 25-HOLD fixture checks 100 keys and 40 text rows in apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts:216–235. Candidate count still scales with HOLD count as agreed.
- F4 fixed — apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts:84–109 and internal/incoming-hold-action.shared.ts:72–83,103–104. Under lock the sole service writer takes the later of the current time and the previous revision time. Revision order therefore preserves the per-HOLD limit even on clock rollback. Equal times use revision then id. See apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:73–88 and incoming.hold-action-read.test.ts:134–165.
- F7 fixed — apps/api/src/test/qc/incoming/incoming.hold-action.test.ts:214–230 and incoming.hold-action.routes.test.ts:198–210. Cases vary the Incoming, HOLD within one Incoming, kind, version and each text independently. Outer whitespace replays and an internal change conflicts.
- F2 agreed — no application path found that rewrites the saved result or outcome. Manual SQL remains a risk.
- F5 agreed — the server generates both owner UUIDs. No caller can choose them.
- F6 agreed — accepted boundary risk for supplementary characters counted in UTF-16 units. No new evidence changes these dispositions.

Findings:
- No issues found.

Coverage: Full BE round 2, Claude Code claude-opus-5-6. The supplied diff matched git. Reviewed all 12 changed files, their callers, shared schemas, relevant constraints, the plan, module docs and security evidence. Checked BR6–BR11, AC11–AC14, AB1–AB4 and AB6–AB8. The author reports 2,010 targeted tests passing, conventions clean, 74 architecture checks passing and both type checks passing at f68421206. The security scan passed at cbe6f545f. Only the security record changed after these checks.

### Coverage (owasp.md)
- Idempotency: not found. Both PATCH paths scope the key by operation and actor. Reviewed first result, conflict, retry, parallel requests and category reauthorization.
- Race conditions: not found. Incoming then lot locks serialize revision, attachment and correction writes. Replay is checked again under lock. Unique owner and revision keys remain.
- N+1: not found. Two batched revision queries for detail with HOLDs. No revision query for a list, write projection or replay.
- A01 Access control / API1 / API5 / API7: not found. Checked explicit route permissions, category keys, foreign HOLD 404 and detail read gate. No outbound URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found in delta. Both PATCH routes retain the 2 MiB limit. No configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no credential or cryptographic change.
- A05 Injection: not found. Checked bound arrays, tagged SQL, fixed ordering and strict inputs.
- A06 Insecure design / API6: not found. Reviewed signed, corrected, ended and stale HOLD cases. Revision metadata comes from the server.
- A07 Authentication / API2: not found. Checked actor source and 401 and 403 tests for both paths.
- A08 Data integrity: not found. Verified append-only service writes and repeatable-read detail. LEFT JOIN retains revision one with null prior values. An older predecessor outside the window is still fetched. Results are oldest first.
- A09 Logging and alerting: not found. Checked body omission, activity metadata, replay suppression and stored payloads. No alerting change.
- A10 Exceptional conditions: not found. Reviewed unchanged, stale, signed, corrected, invalid and oversized request cases and rollback assertions.
- API3 Object properties: not found. Only authorized detail returns hold_action, hold_action_changes and inspection_form. Both check mappers omit hold_action when building a write result.
- API4 Resource consumption: not found in delta. Reviewed the history limits, deferred text retrieval and scan counts including loops. The current values still require one row per edited HOLD.
- API9 Inventory: not found. Revised api.md matches the projection. Postman remains scheduled for T27.
- API10 Third-party APIs: n/a, no external call changed.

Limitations: Read-only static review. No tests, builds, installs, database measurements or git writes. The plan tests force index scans. Replay assumes snapshots from the base or the reviewed code. The parser preserves optional fields if an intermediate unreleased build stored them. No evidence of such deployment was supplied. team:whoami could not reach origin/main. The full integration gate and frontend review are separate.
