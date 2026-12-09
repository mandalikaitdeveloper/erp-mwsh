# Backend security review: QC sampling standard simplified (track be)

Scope: apps/api/src/modules/application/qc/sampling-standard, apps/api/src/modules/application/qc/incoming, apps/api/src/modules/application/qc/internal, apps/api/src/test/qc, apps/api (track diff `git diff 1b7a57979..HEAD -- apps/api`)
Skill: backend-security-review
Diff: `1b7a57979..18f0baf1a` (tasks T7–T13: `4d25e4550`, `0b362ac76`, `1c56496a1`, `f4d849700`, `50b1e0764`, `abc11c721`, `151e268c0`, `18f0baf1a`), branch `feature/qc-sampling-standard-simplify-be`. Plan task T14, orchestrator O6 (self-review BE, checkpoint launch). BE-continuation: `464ef1054..a45589ba4` (L1, L2).
Findings: no 🔴 and no 🟡. Three low items: L1 (test fixture hardening, T07), L2 (`chosen_reason` of a decision item that names the default, BR13), P1 (process: by-hand guard changes on the test slot during T9, L214). Item (a) of the launch: not a security finding (L2 is its follow-up). Item (b): not a finding (L1 is an optional hardening). Status after the BE-continuation: L1 fixed, L2 fixed, P1 no code action.
Remediation: none needed for PASS. The orchestrator accepted L1 and L2; the BE-continuation launch fixed both in `a45589ba4`. L1 — `insertLegacyStandard` opens its own SAVEPOINT around the trigger change. L2 — accepted as a code change, not the docs change proposed below: the decision write follows `data.md:36` and `api.md:43`. P1 — no code action; the orchestrator records it as a lesson. Details below.
Re-review: BE-fix-r1, slice CODE be r1 F1 (legacy part), F2, F3, F4 (round 3, L006), fix commit `85da942b3`. Checked again: the save diff (legacy cell check under the draft lock), the shared NUL rule and its reuse in the sampling standard text fields, the `OMIT_BODY` row of the decision route, the `DecideIncomingInput` type, and the ten new tests (eight RED on the old code, GREEN after the fix; the ISO-draft and reordered-cells cases guard present behavior). F4 is a type change with no security effect. Scan of `85da942b3`: `bun run check:security -- --base 18353e076 --head HEAD` (merge base of `origin/main`) exit 0, `security-quality: PASS (61 changed files, 1 security scope(s))`. This evidence-only commit changes only this file, which is already in that range. Round 2 (BE-continuation, L1 and L2, `a45589ba4`): PASS, 60 changed files; its exit codes are in Orca task_16e50f2e9264. The exit codes of this launch are in the BE-fix-r1 worker report (Orca task_aee5ed0c098b, dispatch ctx_0d1706673c9b).
Status: PASS

Review basis: the production source of the diff, every route of the two touched features, the `@erp/shared` schemas that those routes validate, and the test files for the T02, T07, T08, and T11 checks. Reviewer: claude:claude-opus-5-5 as BE (kujangga). This is a self-review of code of the same session family; the CODE track review (T15) is the cross-family gate.

## Routes reviewed: 20

`qc/sampling-standard/sampling-standard.route.ts` (10, all changed). `requirePerm` is the first middleware of each; the body limit (64 KiB) comes before `validate("json")`.

- `GET /` — `qc:sampling-standard:read`, `validate("query")` (was `qc:incoming:read`)
- `POST /` — `qc:sampling-standard:write`, body limit, current or legacy create shape
- `GET /iso-matrix` — `qc:sampling-standard:write`, `validate("query")` (pure, no row read)
- `GET /:slug` — `qc:sampling-standard:read`, `validate("param")`
- `PUT /:slug` — `qc:sampling-standard:write`, body limit, param, current or legacy save shape
- `POST /:slug/publish` — `qc:sampling-standard:publish`, body limit, param, json
- `DELETE /:slug` — `qc:sampling-standard:write`, param, strict query
- `POST /:slug/set-default`, `POST /:slug/archive`, `POST /:slug/restore` — `qc:sampling-standard:publish`, body limit, param, json

`qc/incoming/incoming.route.ts` (10). New: `GET /:slug/sampling-plans` — `requirePerm(qc:incoming:read)`, then `requirePerm(qc:incoming:sampling-choose)`, param, query; the service checks the PO category grant (`incoming.service.ts:669`). Changed behavior, unchanged gates: `GET /:slug` (`qc:incoming:read`, plan of the default version) and `POST /:slug/decisions` (`qc:incoming:decide`; the service adds the choose key per item). Unchanged: `GET /`, `POST /`, `PATCH /:slug`, `POST /:slug/cancel`, `/receive`, `/counts` (each with its `requirePerm`), and `/corrections` (`requireAnyPerm(qc:incoming:correct, qc:incoming:count)`).

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Low (🟢), with proposed fixes

1. **L1 — `apps/api/src/test/qc/sampling-standard/sampling-standard.fixture.ts:157-162` — the legacy-row fixture does not enforce its own transaction (T07, L214 context).**
   `insertLegacyStandard` runs `DISABLE TRIGGER qc_sampling_standards_insert_guard`, the insert, then `ENABLE TRIGGER`. Every caller today holds an open transaction: `database.test.ts` (`BEGIN` in `beforeEach`, `ROLLBACK` in `afterEach`, lines 74-80) and `commitTemplateDraft`/`commitTemplateVersion` (`committed()`, `BEGIN … COMMIT`, lines 431-468). So the trigger state never persists.
   Risk: a future caller on an autocommit client commits the `DISABLE` at once. If the insert then throws, the guard stays off in that test database, and later AB11 cases run without it. Product code is not affected.
   Fix: open `SAVEPOINT legacy_insert` before the `DISABLE` (PostgreSQL refuses a savepoint outside a transaction block), and `ROLLBACK TO SAVEPOINT` on error, `RELEASE` on success.
   **Fixed (BE-continuation, commit `a45589ba4`).** `insertLegacyStandard` opens `SAVEPOINT legacy_insert` before the `DISABLE TRIGGER`, releases it after the `ENABLE`, and rolls back to it on any error. Tests in `sampling-standard.database.test.ts`, describe "L1 the legacy fixture keeps the insert guard on": (1) on an autocommit connection the fixture is refused with 25P01 before any trigger change; no row is stored, `tgenabled` stays `O`, and the guard refuses an insert with `iso_based` false; (2) inside a transaction, a refused legacy insert (a name of spaces) leaves the transaction usable, `tgenabled` `O`, and the guard on. Both failed on the old fixture (resolved outside a transaction; 25P02 after the refused insert). A read-only probe after that RED run showed all 8 sampling triggers `O` and no standard row on `flamboyan_qcss_be_test`.

2. **L2 — item (a), docs: `chosen_reason` on a decision item that names the current default (BR13, H04 not affected).**
   Code: `incoming.service.ts:1735-1736` stores `was_default = (version is the default read under the table lock)` and `chosen_reason = the reason of any item with sampling_standard_slug`. Test: `incoming.sampling-decision.test.ts:755` ("a chosen version that is the default under the lock stores was_default true and keeps the reason").
   Docs: `flow.md:98-99` says `chosen_reason` "only with a slug", which matches the code. `data.md:36` ("Set only when the decision chose a version other than the default") and `api.md:43` ("empty for the default") do not.
   Security judgment: not a finding. The plan is server-computed from the named version (S10). The choose key is required also for the default slug (`incoming.service.ts:1656`; test `incoming.sampling-decision.test.ts:766-767`, row "the default 'Umum AQL 4,0'" → 403). The shared schema requires a reason with every slug (`incoming.schema.ts:306-311`), so the stored reason is the actor's own stated text. `was_default` true keeps "Riwayat" correct. The row passes `qc_decision_sampling_plans_chosen_reason_check`. A late default move to the chosen version changes the plan key (`[slug, version_number, name, is_default]`), so a dialog submit is refused with `SAMPLING_PLAN_CHANGED` before this case stores.
   Fix proposed at T14 (superseded): keep the code. T21 (ARC records) changes `data.md:36` to "Set when the decision item named its version (`sampling_standard_slug`); with the default named, `was_default` is true and the reason stays", and `api.md:43` to "empty when the item named no version". Rejected alternative: drop the reason for the default; it discards the actor's justification and needs a contract change to stop the 422 on a slug without a reason.
   **Disposition and fix (BE-continuation, commit `a45589ba4`).** The orchestrator accepted L2 as a code change: the docs stay, the code follows `data.md:36` and `api.md:43`. When `sampling_standard_slug` names the version that is the default read under the table lock, the stored plan has `was_default` true and `chosen_reason` null (`incoming.service.ts:1737`). The contract is unchanged: the shared schema still requires a reason with every slug. The request hash is unchanged (T13 rule, L464): it holds `sampling_standard_slug` and `sampling_reason` only when the item has them. Tests in `incoming.sampling-decision.test.ts`: "L2 a decision that names the default version with a reason stores was_default true and chosen_reason null" (stored row and "Riwayat"; it replaces the T13 test that kept the reason; failed on the old code with the reason stored), and "L2 the request hash keeps the reason of a decision that names the default" (another reason → 409 `IDEMPOTENCY_CONFLICT`, the same resend replays; it guards present code, so it was proven by a removal of the reason from the hash: it failed, and passed after the restore). Security judgment unchanged: the stored plan stays server-computed (S10), the choose key still gates the default slug (AB1), and the actor's reason stays in the idempotency record of the request hash only, not in the stored plan.

3. **P1 — process, L214: by-hand guard changes on the slot test database during T9 [Likely].**
   Scratch files of an earlier be task in `/tmp/qcss-be/` are labeled "T9 RED evidence". `break-guards.sql` disables `qc_sampling_standards_insert_guard`, `_state_guard`, `_default_exists` and drops `qc_sampling_standards_iso_check`; `break-name.sql` drops `qc_sampling_standards_name_check` and the index `qc_sampling_standards_name_key`. `restore-guards.sql` and `restore-name.sql` recreate them. `db-ab-red.txt` holds the RED run of `database.test.ts -t "AB11|AB7"`.
   Check of this launch (read-only `pg_constraint`, non-internal `pg_trigger` with `tgenabled`, `pg_indexes`, and `md5(prosrc)` of the `qc_sampling%` and `qc_decision_sampling%` functions): the test database `flamboyan_qcss_be_test` equals the dev database `flamboyan_qcss_be` (migrated with `prisma migrate deploy`) on all 69 objects. All 8 triggers have `tgenabled = 'O'`. So the GREEN evidence of T9–T13 ran on the migrated schema.
   Risk: none in the product. The RED evidence of those cases came from a database change, not from a code or test-file break, which the worker spec forbids.
   Fix: the orchestrator adds this incident to the evidence of L214 (`docs/lessons/`, not a BE path). For a guard RED proof, use the in-transaction probe pattern of `database.test.ts:390-407` and `:760-773` (`SAVEPOINT`, `DISABLE TRIGGER`, `ROLLBACK TO SAVEPOINT`).

### Notes (no action)

- `setDefault` on the version that is already the default (`sampling-standard.service.ts:535`) changes no row, writes a `DEFAULT_SET` event, and the controller logs it. `api.md` names no "already default" code, so this no-op success follows the design.
- The choose-key check of a decision runs before the replay read (`incoming.service.ts:1656`). A resend after the key was revoked gets 403 even when the first send committed. This fails closed; 403 is not a post-replay code, so the page keeps the uncertain outcome (FS12).
- The decision body now holds `sampling_reason` (≤ 500 characters per item, ≤ 100 items). The request logger logs the validated body as winston metadata, as it already logs `reason` and `notes` of the same route. The text is not a secret (S03, S26). `OMIT_BODY` keeps the whole `/api/app/qc/sampling-standard` prefix (`app.ts:84`), unchanged.
  **Superseded by CODE be r1 F3 (BE-fix-r1, commit `85da942b3`).** `OMIT_BODY` now also holds `^/api/app/qc/incoming/[^/]+/decisions/?$` (`app.ts:86`): the request log keeps the method, path, status, and request id of a decision request without its body, accepted or refused. Tests in `incoming.sampling-decision.test.ts`, describe "CODE be r1 F3": an accepted choice (201, one activity log row) and two refusals (422 with the re-read raw body, 403 after validation) log no body and no reason. All three failed before the row.
- No transaction `timeout` above the 60 s request timeout: `TX_OPTIONS` stays 30 s (pre-existing, S22).

## Item (b) of the launch — not a finding

Test fixtures disable a trigger inside a test transaction to build legacy rows (`iso_based` false, BR19) and to prove guards (L036).

- Where: `sampling-standard.fixture.ts:157-162` (`insertLegacyStandard`), `database.test.ts:401` (`_default_exists`, inside `SAVEPOINT rule_probe`), `database.test.ts:765` (`_state_guard`, inside `SAVEPOINT guard_probe`; the test then asserts `tgenabled = 'O'`).
- Precedent: `33cd5ba6c` added the same `DISABLE TRIGGER … state_guard` probe in `database.test.ts`; `bdb33423e` uses the pattern in `qc/reset-database.test.ts:30-32`.
- Transaction scope: every call runs inside an open transaction that ends in `ROLLBACK` (`database.test.ts`) or in `COMMIT` after the `ENABLE` (`committed()`). An `ALTER TABLE` is transactional in PostgreSQL, so no change outlives its transaction. The schema probe of P1 confirms all triggers enabled after 964 tests.
- Isolation: each parallel worker uses its own database clone (ADR 0011); a serial path run uses the slot database alone. The `ACCESS EXCLUSIVE` lock of the `ALTER TABLE` ends with the transaction.
- Production: no `DISABLE TRIGGER` or `session_replication_role` in `apps/api/src/modules`, `apps/api/src/lib`, or the seed.
- L214 forbids a by-hand schema change in the test slot. A committed, reviewed fixture whose change rolls back or re-enables in the same transaction is not such a change. The only gap was L1; the BE-continuation closed it (the fixture now needs an open transaction and rolls back to its own savepoint on error).

## Business rules → tests (L007)

Every BR of the be track has tests in `apps/api/src/test/qc` or the migration test, counted by rule ID in test names and comments: BR1 14, BR2 8, BR3 10, BR4 33, BR5 16, BR6 16, BR7 16, BR8 7, BR9 20, BR10 6, BR11 18, BR12 20, BR13 11, BR14 9, BR15 15, BR16 5, BR17 3, BR19 19, BR20 9. BR18 has 0: it is page-only (statuses and the maintainer note), covered by the fe track (T17). Abuse cases: AB1 12, AB2 6, AB3 6, AB6 11, AB7 12, AB8 14, AB9 13, AB11 10, AB12 5; AB4, AB5, AB10 use the existing Incoming and database tests.

## Coverage (owasp.md)

- Idempotency: not found. Each of the seven standard writes stores scope (operation + actor id), the lower-case key, and `request_hash` on its event row with a unique index, in the write transaction (`sampling-standard.service.ts:116`, `writeEvent`). The replay read runs under the key advisory lock and before every state guard (`:126-137`, L232). A `result_version` 1 event answers 409 `IDEMPOTENCY_REPLAY_UNAVAILABLE` (`:133`, BR20); the legacy create and save shapes never write (`:157-164`). Tests: `sampling-standard.idempotency.test.ts` (held-lock resend per write, another body → 409, upper and lower case one key, another actor → no replay, two parallel identical sends → one effect, AC32, AC33). The decision hash adds the new fields only when present (`incoming.service.ts:1614`, L464); test "T13 old retry (L464)".
- Race conditions: not found. Every standard write takes the key lock, then `LOCK TABLE qc_sampling_standards IN SHARE ROW EXCLUSIVE MODE` (`:148`), then rows `FOR UPDATE` in id order (`lockVersions`). The decision takes `SHARE` after its lot locks (`incoming.service.ts:1686`) and then reads the default and chosen versions (`:1625`). No standard write locks a PO, Incoming, or lot, so no cycle (D14). Database backing: one-default partial unique index, default-published CHECK, deferred `default_exists` trigger, state guard (D13). Tests: `sampling-standard.locks.test.ts`, `database.test.ts` (AB6, AB7 in one and two statements), `incoming.sampling-decision.race.test.ts` (AB12 held lock, AC18 held archive).
- N+1: not found (hand review, T09). List: three statements per page (`:324-342`). Detail and every write: `loadStandard` with one statement per table. `sampling-plans`: one Incoming read with nested selects and one version read; no query per lot. Decision: one `findMany` for the default and all chosen slugs (`:1625-1638`), one unit read.
- A01 Access control / API1 / API5 / API7: not found. 20 routes, each with `requirePerm` or `requireAnyPerm` first (BSEC001); keys match BR15 (read, write, publish) and the choose key. The PO category grant is checked in `samplingPlans` (`:669`) and in the decision (existing). T02 tests: `sampling-standard.routes.test.ts:203-286` (401, 403 per key, AC21, AC22, AC23 for all ten endpoints) and `incoming.routes.test.ts:649-725` (401, 403 without each key, 403 without the grant). The standard has no row scope (AB4, S05). Tenant isolation: n/a (S09). SSRF: n/a, no outbound call.
- A02 Misconfiguration / API8: not found. Body limit 64 KiB on the five sampling-standard body routes before validation; the decision keeps `incomingBodyLimit`. CORS, `secureHeaders`, and the 60 s timeout unchanged; no debug route.
- A03 Supply chain: n/a. No dependency changed (`package.json` and `bun.lock` not in the diff).
- A04 Cryptography: n/a. No secret, token, password, or key storage changed. `sha256` of the plan key is an integrity fingerprint, not a secret.
- A05 Injection: not found. Raw SQL is tagged templates and `Prisma.sql` only (BSEC003). The search uses `escapeLike` with `ILIKE … ESCAPE` and bound values (`:311`, `:321`). No sort parameter (fixed order, D05). No CSV or sheet output.
- A06 Insecure design / API6: not found. Abuse-case walk below. The server computes the matrix, plan, status, version number, default mark, `iso_based`, effective date, and actors (S10). The free version choice per lot is a user decision with its guards (README → Codebase findings): a dedicated key, a required reason, and archive.
- A07 Authentication / API2: n/a. No auth, token, or credential path changed.
- A08 Data integrity: not found. Activity log on all seven standard writes, only after the service accepted them (`sampling-standard.controller.ts:46-102`); the decision keeps its log. Events stay append-only and stored plans frozen (database guards, AB10). Published and archived content is frozen by the state guard (AC12).
- A09 Logging and alerting: not found. Log texts hold server slugs and numbers only. User values reach the request log as metadata; the sampling-standard prefix stays in `OMIT_BODY`. Alerting: no rule exists; nothing changed.
- A10 Exceptional conditions: not found. New refusals are `AppError` subclasses with fixed Indonesian texts. Driver messages are read only to classify the name index and the CHECK names; they never reach the client.
  **CODE be r1 F2, fixed (BE-fix-r1, commit `85da942b3`).** A `sampling_reason` with U+0000 passed the schema and the PostgreSQL text write answered 500. The shared item schema now refuses it with `refuseNulCharacter` (`packages/shared/src/qc/incoming/incoming.schema.ts`), the one QC text rule that the sampling standard text fields reuse. Tests: the shared schema case (issue on `decision_items.0.sampling_reason`) and the route case (422 `VALIDATION_ERROR` on that path; no decision, posting, or plan row). Both failed before the fix (the route case with 500).
- A06 and A08, CODE be r1 F1 (legacy part), fixed (BE-fix-r1, commit `85da942b3`): a save of a legacy draft (`iso_based` false) with the 15 ISO ranges and cells that differ from the ISO cells of the saved AQL value was stored. `save()` now checks `isSamplingIsoCells` under the draft lock and answers 422 `VALIDATION_ERROR` on `ranges` (BR19, AC30). An ISO draft keeps its corrections, which the detail marks `is_corrected` (disposition of the ISO part: rejected with evidence). Tests in `sampling-standard.service.test.ts`, describe "F1": old cells after an AQL change, a new name with old cells, and one corrected cell → 422 and nothing stored (all three failed before the fix); exact ISO cells in another order → saved, still legacy; an ISO draft with an AQL change and old cells → saved with the marks.
- API3 Object properties: not found. Request schemas are strict objects; status, default mark, `iso_based`, and actors are not request fields. Responses are mapped by `toListItem`, `toDetail`, and `toStoredPlan`; no credential field (BSEC004).
- API4 Resource consumption: not found. `take` capped by `zListTake` and `withListWindow` (D10); search ≤ 100 characters with the trigram index `qc_sampling_standards_name_trgm`; ranges ≤ 50; decision items ≤ 100; slugs ≤ 255; reason ≤ 500. Table-lock waits are bounded by the 30 s transaction timeout. Known gap: no `statement_timeout` (S22); no new unbounded query.
- API9 Inventory: not found. Five new app routes; none public, none under `/api/integration/v1`. The Postman collection is the T21 records task.
- API10 Third-party APIs: n/a. No third-party call.

## ✅ Checked, no issue

- Authorization: 20 routes gated, with T02 tests for the 11 new or changed endpoints; no `me/` route and no global lookup list in scope. The actor comes from `c.get("user")` in every handler (S10).
- SQL and N+1: tagged templates only; no `$queryRawUnsafe`; no `await` in a loop over rows.
- Input: every body, query, and param through `validate` and `getValidated`; no `z.coerce` (R009); the legacy shapes are strict objects and never write.
- Data exposure: mapped DTOs; no new secret field; errors carry no Prisma text.
- Configuration: no new environment variable, secret, or dependency.
- Jobs: n/a, no queue or worker change.
- Organization scope: no organization boundary added (S09).
- Fraud and integrity: server-computed plan and matrix; idempotency on every standard write; conditional transitions under locks with 409 codes; database constraints behind each invariant; separation of duties n/a (no approval of one's own document).

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/sampling-standard | ok: strict body; server sets status, default, `iso_based`, matrix (S10) | ok: key, one draft index, held-lock test (S11, T08) | ok: 403 without `write` (AC21) | n/a: no row scope | ok: AQL only the six values, 422 (AC28) | n/a | n/a |
| PUT /:slug | ok: strict body; ISO ranges only (BR4) | ok: key + `expected_version` (D12) | ok: 403 without `write` | n/a | ok: n ≥ 1, 0 ≤ Ac < n, ranges ≤ 50 (AC4) | ok: published or archived → 409 (AC12) | n/a |
| POST /:slug/publish | ok: body is key + version only | ok: key; `result_version` 1 → 409 (AC32) | ok: 403 without `publish` (AC22) | n/a | n/a | ok: only a draft publishes | n/a |
| DELETE /:slug | ok: strict query | ok: key | ok: 403 without `write` | n/a | n/a | ok: published or archived → 409 (AC12) | n/a |
| POST /:slug/set-default | ok: body is key + version only | ok: key; two parallel → one default (AB6) | ok: 403 without `publish` | n/a | n/a | ok: only `PUBLISHED` (409) | n/a |
| POST /:slug/archive | ok | ok: key; races set-default under the table lock (AB7) | ok: 403 without `publish` | n/a | n/a | ok: default → 409 (AC10) | n/a |
| POST /:slug/restore | ok | ok: key (AB9) | ok: 403 without `publish` | n/a | n/a | ok: only `ARCHIVED` (409) | n/a |
| POST /qc/incoming/:slug/decisions | ok: plan computed by the server; slug, reason, key only (AB5, S10) | ok: existing key; old hash kept (L464) | ok: 403 without the choose key, also for the default slug (AB1) | ok: PO category grant (existing) | ok: reason 1–500 without NUL, else 422 (AB3; NUL since CODE be r1 F2) | ok: closed version → 409, nothing stored (AB2, AC20) | n/a |
| GET /qc/incoming/:slug/sampling-plans | n/a (read) | n/a | ok: 403 without either key | ok: 403 without the grant | n/a | ok: draft or archived → 409 | n/a |
