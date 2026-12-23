# Security review: be track of the QC Hold texts and inspection form (T10–T15, contract T6–T8)

Date: 2026-12-22
Branch: feature/qc-ba-template-be
Plan: docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md (T16)
Position: BE (Orca worker, task `task_98cc767935d3`; this run is the `self-review BE`)
Diff: `git diff 63743280d..397e83761 -- apps/api packages/shared`: contract T6 `52709ebf8`, T7 `1376fdc60`, T8 `aea05935d`; track T10 `003111d32`,
T11 `d059d7948`, T12 `d095b52c1`, T13 `58b354fe8`, T14 `b50e31136`, T15 `397e83761`. The builder of the track wrote this review.
Fix round: CODE review round 1 of `a9f5e020b` (task `task_2372a467c020`): F1 `8104ba888`, F3 `45588807d`, F4 `54239ca46`, F7 `f68421206`.
Fix round, branch: CODE review round 1 of the whole branch (task `task_e49ea938b53a`): B1 `ef59a70a2`. The builder of the fix checked it
with the same checklist; no new finding is open.

Scope: apps/api (qc/incoming the two hold-action endpoints, the reads of the texts and of their history, the inspection form in the detail; qc/internal the lock rules of a HOLD; qc/attachment on those shared rules; app.ts `OMIT_BODY`; migration `20261222160000_qc_hold_actions`) and packages/shared/src/qc/incoming (request, params, response fields, inspection form calculation)
Skill: backend-security-review
Findings: 5 found, 0 open. Severity count: High 1, Medium 2, Low 2. SEC-03 (high, S05, API3), SEC-04 (medium, S22), and SEC-05 (medium, BR10)
come from the CODE review (F1, F3, F4) and are fixed. SEC-01 (low, S03, AB8): rejected, not reachable. SEC-02 (low, S06): accepted risk, older than this branch, follow-up for the owner of the attachment module.
Remediation: `8104ba888` (SEC-03), `45588807d` (SEC-04), `54239ca46` (SEC-05).
Re-review:
- On `bb34675ad` (after the branch fix round): `bun run --cwd apps/api test src/test/qc/` 1766 pass, 0 fail; `bun run --cwd apps/api gate`
  0 error, 0 warn, 74 arch tests pass; `bun run --cwd packages/shared gate` 2785 pass, 0 fail; exit 0 each.
- `bun run --cwd apps/api test src/test/qc/ src/test/middleware/` on `f68421206` (after the fix round): 2010 pass, 0 fail, exit 0.
- `check:conventions` 0 error, 0 warn; `check:arch` 74 pass; `typecheck` of apps/api and apps/web exit 0, all on `f68421206`.
- The next two lines are from before the fix round, which changed no migration and no file of packages/shared.
- `bun test --serial src/test/migration/qc-hold-actions.migration.test.ts`: 14 pass, 0 fail, exit 0.
- `bun run --cwd packages/shared gate`: 2784 pass, 0 fail, exit 0.
- Scan on `cbe6f545f`: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (base `63743280d`; no
  `git fetch`, because this shell has no SSH key, so the present `origin/main` was used) → `security-quality: PASS (48 changed files, 1 security scope(s))`, exit 0.
- Integration of `main` (`8037fb5a6`, full inspection), on `8f3c08d29`: the same checklist on the merged code, no new finding. See
  "Integration of full inspection" below.
- Scan of the integration: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (base `8037fb5a6`)
  → `security-quality: PASS (134 changed files, 2 security scope(s))`, exit 0.
Status: PASS

Status rule: PASS means no high or medium finding is open, and every low finding has a disposition.

## Routes reviewed

21 routes of the touched modules. Every one has `requirePerm` or `requireAnyPerm` first (BSEC001).

- `qc/incoming`: 18 (13 in `incoming.route.ts`, 5 in `incoming.decision.route.ts`).
  - New: `PATCH /:slug/decisions/:decisionSlug/hold-action` with `qc:incoming:decide`, and `PATCH /:slug/counts/:countSlug/hold-action`
    with `qc:incoming:count`. The order is permission, `validate("param")`, the 2 MiB body limit, `validate("json")`, handler.
  - Changed in its answer: `GET /:slug` (texts, history, inspection form). No write of the Incoming answers one of these fields.
- `qc/attachment`: 3. The rules under the lock moved to `qc/internal/hold-lock.shared.ts` without a change of behavior.

No `me/` route and no global lookup list is in scope.

## Items the launch names

- **No text in a log (AB8).** Three writers were checked.
  - Request log: `OMIT_BODY` covers both paths and is decided before the route runs. The route test sends the real `Content-Length`, so the
    logger may read a refused body again. It covers 200, a replay, 400, 401, 403, 409, 413, and 422 for both kinds. With one kind out
    of the pattern, two tests fail.
  - Activity log: the description holds the BA number, the Incoming number, and the slug, all from the server. A replay writes no row.
  - Error log: only an unhandled exception reaches it. See SEC-01.
- **`ba_number` is null on a replay.** The controller writes no activity log on a replay. A mutation that logs on a replay fails two tests.
- **404 before the lock.** `findHold` answers 404 before the PO category check (accepted by the orchestrator, AB4). An account with the route
  key and without the category key can tell a HOLD of an Incoming (403) from none (404). The slugs hold random UUIDs, and the
  answer holds no data. Not a finding.
- **Contract T6–T8.** The request is a strict object: revision, account, and time come from the server (S10). Each text has a bound of 2.000,
  refuses NUL, and is a required key. The six CHECKs, the insert guard, and the frozen guard hold I1–I6 also for a direct write.
  `buildInspectionForm` is a pure function on fields that the detail already returns, so it opens no new data to a reader.

## Integration of full inspection (merge `6b41259d8`, tests `c3bcf36f3` and `f7d2949f5`)

The builder of the integration wrote this part. It covers only what the two features do together. The security file of full inspection,
`2026-12-22-qc-full-inspection-main-be-security.md`, stays the evidence for its own rules and its five low findings.

- Routes: `qc/incoming` now has 19. `POST /:slug/full-inspections` comes from `main` with `qc:incoming:release` first (BSEC001), the param
  check, the 2 MiB limit, and the strict body. The merge changed no key and no order of a middleware.
- API3, SEC-03: every write of full inspection answers and stores through `loadIncoming`, which adds no text, no history, and no form. New
  tests cover both moves, both results, and the correction of a sort result, each with its replay and its stored result. When
  `loadIncoming` answers as the detail read, 15 tests fail, and all five new cases are among them.
- Races (D14): the move locks PO, Incoming, lot. The texts lock Incoming, lot. Both take the shared locks in the same order, and each
  raises the version of the lot. So a command that read the lot before the other one gets 409 `STALE_VERSION`.
- Integrity (S13): the move and both results change no row of the texts. A test proves that the detail keeps the texts through both.
- Inspection form: the calculation did not change. Tests on real rows prove the sample, the status HOLD, the last count, and the issues
  with a full sort, a full count, and a "Cek ulang". The form opens no field that the detail did not already return.
- Test reset: one TRUNCATE list holds `qc_hold_actions` and `qc_full_inspections`. Both reset tests stay.
- N/A: no new dependency, environment value, job, outbound call, or upload path comes from the integration.
- Checks: `apps/api test src/test/qc/` 1986 pass, 0 fail; `test:migration` 829 pass, 3 skip, 0 fail; `apps/api gate` 0 error, 0 warn, 74 arch
  tests pass; `packages/shared gate` 2832 pass, 0 fail; `check-parity --strict` 0 error. Exit 0 each.

## 🔴 High, fixed

1. **SEC-03 (F1) — the answer of a write gave the texts to an account without `qc:incoming:read` (S05, API3)**
   Risk: a receiver could change a supplier batch and read every text of the Incoming. A replay did the same after the loss of the key.
   Fix `8104ba888`: only the detail read, behind `qc:incoming:read`, loads and returns `hold_action`, `hold_action_changes`, and
   `inspection_form`. The answer of a write, its replay, and its stored result have none of them. A write reads no revision for its answer.
   Tests: `incoming.hold-action-answers.test.ts` runs each of the ten write services that answer an Incoming (13 cases) and reads the first
   answer, the replay, and the stored result. `incoming.hold-action.routes.test.ts` F1 uses accounts without the read key.

## 🟡 Medium, fixed

1. **SEC-04 (F3) — the history read the texts of every candidate row (S22)**
   Fix `45588807d`: the query ranks keys only and reads the texts of the 20 shown rows and of the rows before them. Test: 25 Holds with 100
   revisions on one lot give 100 keys and 40 rows with texts in the executed plan. The fix of SEC-03 removes the texts from every stored result.
2. **SEC-05 (F4) — a wrong clock of a host could change the order of the history (BR10)**
   Fix `54239ca46`: `changed_at` is the later one of now and the time of the revision before it.

## CODE review round 1, other findings

- F7 (low): fixed with tests in `f68421206`. Each part of the hash has its own conflict case, and each case fails alone when its part leaves
  the hash.
- F2 (medium) and F5 (low): rejected. F6 (low): accepted risk. The orchestrator recorded the reasons in
  `docs/reviews/2026-12-22-qc-hold-texts-code-be-r1.md`.

## CODE review of the branch, round 1

- **B1 (AB7): a tab from before this feature could lock texts that nobody compared.** Such a tab raises its lot version by itself after a
  refresh, so the version check alone let its upload of the signed BA through.
  Fix `ef59a70a2`: the upload has one optional field, `keeps_opening_version`. The new client sends it for "Unggah BA". Under the owner lock,
  after the replay check, an upload without it on a HOLD with a row in `qc_hold_actions` gets 409 `STALE_VERSION`. The version check stays.
  - The field is a claim of the client and gives no access. A caller who sends it still needs the keys and the present lot version (S10).
  - The field is not in the request hash, so a resend of a stored old upload still replays (S11).
  - The object that was stored before the refusal is removed. The rate limit and the body limit did not change (S19).
  - The other owner types ignore it.
  - Tests: `attachment.opening-version.test.ts`, both HOLD kinds: refused with texts and with cleared texts, stored without texts, the
    replay, the new client, and the route.

## 🟢 Low

1. **SEC-01 — `apps/api/src/middleware/error.handler.ts:53` — a Prisma validation error would write the query arguments to the error log
   (S03, AB8)**
   Evidence: a probe on the test database read the message of five refused inserts into `qc_hold_actions`. A CHECK, a trigger, a foreign
   key, and a too long value give an error without the text. A `PrismaClientValidationError` (wrong argument type) prints every
   argument, so also the texts.
   Reach: the strict schema gives the service only typed values. A second probe sent hostile bodies through the route: a lone surrogate, a
   reversed pair, control characters, NUL, 1.000 astral characters, malformed JSON, version 9e15, no content type, and an array.
   The answers were 200, 400, 409, or 422, with no line in the error log.
   Disposition: rejected for this track. No request reaches the error, and the handler is shared code outside the write scope. The AB8 route
   test also asserts that the error log stays empty.

2. **SEC-02 — `apps/api/src/modules/application/qc/attachment/attachment.route.ts:60` — the delete of an attachment reads a JSON body
   without a `bodyLimit` (S06)**
   Evidence: `validate("json", RemoveAttachmentSchema)` runs without a limit before it. The upload has one. The route is older than this
   branch, and the file is not changed here.
   Risk: a signed-in account with a write key can send a large body, which the server parses before the 422. No data changes.
   Disposition: accepted risk. The plan does not name this file. Follow-up: put a small `bodyLimit` before the validation, with a 413 test.

## Coverage (owasp.md)

- Idempotency: not found. The scope is the operation and the account. The hash covers the Incoming, the kind and slug of the HOLD, the
  version, and the trimmed texts; one test per part (F7). The key is on the audit event of the same transaction, with a unique constraint. Tests: replay after a
  lock and a correction, conflict, another account, and two parallel sends (AB6). L222: the upload and the delete of `qc/attachment` keep
  their keys.
- Race conditions: not found. The change locks the Incoming, then the lot, as the upload and every correction do. Then it reads the replay,
  the corrections, the active files, and the version. Held-lock tests run both orders against the upload and both corrections (AB2, BR8).
  The unique indexes and the insert guard are the database constraint of the revision number.
- N+1: not found. The current texts are one statement, and the history is one statement, whatever the number of lots. A test counts the
  statements of one lot and of five lots. The list reads no revision.
- A01 Access control / API1 / API5 / API7: not found. 401, and 403 for each missing key alone, on both paths. The PO category key is checked
  under the lock and again on every replay. A HOLD of another Incoming, a Release, and a "Cek ulang" answer 404. No outbound URL. Tenant: n/a (S09).
- A02 Misconfiguration / API8: SEC-02 (low, accepted risk). Both new routes have the 2 MiB limit with a 413 test. No CORS, header, or env change.
- A03 Supply chain: n/a, no dependency and no lockfile change.
- A04 Cryptography: n/a, no secret, token, or password is touched.
- A05 Injection: not found. Two new raw queries are tagged templates with bound arrays and a constant limit. No user text enters a log message
  or a header. The texts are stored as typed. The escape in the prints and on the page is the FE track (AB5).
- A06 Insecure design / API6: not found. The abuse walk is below. The signed file locks the texts, and the upload sends the lot version, so it
  refuses texts that it did not show (AB7).
- A07 Authentication / API2: n/a, no change to tokens, sessions, or route groups.
- A08 Data integrity: not found. Each change is a new row with the account and the time, and an UPDATE or a DELETE is refused by a trigger. An
  audit event is written in the same transaction. A row trigger does not see TRUNCATE; only the test reset uses it.
- A09 Logging and alerting: SEC-01 (low, rejected). One activity log for each first write, none for a refusal or a replay. No alerting rule exists.
- A10 Exceptional conditions: not found. Every refusal is an `AppError` with a fixed Indonesian message and a code. A unique violation becomes
  a replay or 409. The client gets no database text.
- API3 Object properties: not found. The detail adds the texts, the history (`changed_by` is the account email, as in the batch history), and
  the inspection form. No account id, file key, or internal id. The readers of the Incoming already see the BA and its files. SEC-03 is
  fixed: a writer without `qc:incoming:read` gets none of these fields, also in a replay.
- API4 Resource consumption: not found. Body 2 MiB, four texts of 2.000, 20 changes per lot with at most 20 keys read per HOLD through the
  unique index, and texts for the shown changes only (SEC-04). The stored result of a write has no text, no history, and no form. Known gap: no `statement_timeout` (S22).
- API9 Inventory: not found. Both endpoints are in `docs/modules/qc/form-templates/api.md`. The Postman request is a task of the records (T27).
- API10 Third-party APIs: n/a, no outbound call.

## ✅ Checked, no issue

- Business rules of the API: BR1, BR2, BR5–BR11, BR13, and BR15–BR20, BR22, BR24 each have an API or shared test. BR3, BR4, BR12, BR14, BR21,
  and BR23 are print rules of the FE track.
- Abuse cases: AB1–AB4 and AB6–AB8 each have an API test. AB5 belongs to the FE track.
- SQL: no unsafe raw query, no dynamic `orderBy`, no new search. Input: no `c.req.json()` in a controller, no `z.coerce`.
- Data exposure: no credential field. Configuration: no secret in code, tests, or fixtures. Jobs: n/a. Organization scope: no boundary added.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH `/qc/incoming/:slug/decisions/:decisionSlug/hold-action` | ok: strict body, server revision and account (422) | ok: one change, replay, conflict (AB6) | ok: 403 without `decide` or category read (AC11) | ok: 404 (AB4) | n/a: no quantity; 2.001 characters 422 (AC14) | ok: signed 409, corrected 400 (AB1) | n/a: plain text, FE escape (AB5) |
| PATCH `/qc/incoming/:slug/counts/:countSlug/hold-action` | ok: as above | ok: as above | ok: 403 without `count`, category read, or category receive (AC12) | ok: 404 (AB4) | n/a: as above | ok: as above | n/a: as above |
| POST, DELETE `/qc/attachment/...` (shared rules only) | ok: unchanged | ok: unchanged | ok: unchanged | ok: unchanged | n/a | ok: upload with an old version refused, and an old tab on a HOLD with texts (AB7, B1) | ok: magic bytes unchanged (S19) |
