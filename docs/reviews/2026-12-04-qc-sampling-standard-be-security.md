# Security review: QC sampling standard, be track (T16)

Skill: backend-security-review
Scope: apps/api (apps/api/src/modules/application/qc/sampling-standard, apps/api/src/modules/application/qc/incoming, apps/api/src/modules/application/qc/internal, apps/api/src/modules/application/qc/qc.route.ts, apps/api/src/app.ts)
Findings:

1. **Low, pre-existing (this change adds one field).** `apps/api/src/modules/application/qc/incoming/incoming.route.ts:107-113`
   (`POST /api/app/qc/incoming/:slug/decisions`). Rules S06, S22 (OWASP API4).
   - Risk: the decision route has no `bodyLimit`. `Bun.serve` sets no `maxRequestBodySize` (`apps/api/src/server.ts:21-25`).
     So the only bounds are the Bun default body size (128 MiB, [Likely]), the 60 s timeout, and the global rate limit.
   - Path: a user with `qc:incoming:decide` sends a JSON body of many megabytes. `validate("json")` parses the whole body.
     Only then does the cap of 100 decision items refuse it. The PO category check runs later, in the service.
   - The other JSON writes of `incoming.route.ts` have the same gap. This change adds `sampling_plan_key`: 64 characters
     per item, so the largest valid body grows by about 6.6 KB.
   - Proposed fix (BE, route file only, no contract change): put a `bodyLimit` before `validate` on the decision route.
     Size it above the largest valid body: 100 items at their text maxima is about 0.3 MB, or about 1.8 MB with JSON escapes.
     Add a 413 test that runs before the schema, as T13.5 does. Give the other Incoming JSON writes the same limit,
     or record them as a follow-up.
   - Disposition: rejected for this change.
   - Coordinator decision: REJECTED for this change (low). The gap is older than the track: `incoming.route.ts` at the
     fork SHA `a0b848780` holds no `bodyLimit`, and the track does not change that file (plan note N5). All five JSON
     writes of the Incoming route share the gap. A limit on one route alone leaves four routes open, and a limit on
     all five is its own change (`AGENTS.md` → Coding guidelines 6). The caller needs a token with `qc:incoming:decide`.
     The 60 s timeout, the global rate limit, and the cap of 100 items stay. This change adds about 6.6 KB to the
     largest valid body. The orchestrator reports the finding to the user as a follow-up for all Incoming JSON writes.

Remediation: none needed. Finding 1 is rejected for this change, with the reason in its disposition. No code changed after the review.
Re-review: The disposition changes no code, so the checks of the review launch on `96c572957` stand: `bun run --cwd apps/api test src/test/qc src/test/middleware` 1010 pass and 0 fail in 49 files; `typecheck:heap`, `check:conventions`, and `check:arch` exit 0. Scan after the disposition commit: `bun run check:security -- --base 8fbfa9104 --head HEAD` printed the line below.
security-quality: PASS (118 changed files, 1 security scope(s))
Status: PASS

## Security Review — QC sampling standard (be track)

Reviewed commit: `96c572957` (T9 to T15 and T37). Fork SHA `a0b848780`. No file under `apps/` or `packages/` changed in this launch.

### Entry points reviewed (9)

| Entry point | Permission (first middleware) | Body limit | Validation | Service |
|---|---|---|---|---|
| `GET /api/app/qc/sampling-standard` | `qc:incoming:read` (`sampling-standard.route.ts:40`) | – | `QueryQCSamplingStandardSchema` (`zListTake`, `withListWindow`) | `list` (`sampling-standard.service.ts:320`) |
| `POST /api/app/qc/sampling-standard` | `qc:sampling-standard:manage` (`:43`) | 64 KiB (`:44`) | `RequestQCSamplingStandardCreateSchema` (strict) | `create` (`:348`) |
| `GET /api/app/qc/sampling-standard/:slug` | `qc:incoming:read` (`:48`) | – | `ParamQCSamplingStandardSchema` | `detail` (`:333`) |
| `PUT /api/app/qc/sampling-standard/:slug` | `qc:sampling-standard:manage` (`:51`) | 64 KiB (`:52`) | param + `RequestQCSamplingStandardSaveSchema` (strict, refined) | `save` (`:379`) |
| `POST /api/app/qc/sampling-standard/:slug/publish` | `qc:sampling-standard:manage` (`:59`) | 64 KiB (`:60`) | param + `RequestQCSamplingStandardPublishSchema` (strict) | `publish` (`:418`) |
| `DELETE /api/app/qc/sampling-standard/:slug` | `qc:sampling-standard:manage` (`:67`) | no body | param + `QueryQCSamplingStandardDeleteSchema` | `remove` (`:458`) |
| `GET /api/app/qc/incoming/:slug` (changed read) | `qc:incoming:read` (`incoming.route.ts`, unchanged) | – | unchanged | `detail` (`incoming.service.ts:612`), category check `:615` |
| `POST /api/app/qc/incoming/:slug/decisions` (changed write) | `qc:incoming:decide` (`incoming.route.ts:109`) | none (finding 1) | `DecideIncomingSchema`, strict item with `sampling_plan_key` | `recordDecisions` (`incoming.service.ts:1555`) |
| `publishFirstSamplingStandard` (seed step, no route) | none: the development seed calls it (T27) | – | header from code | `sampling-standard-seed.shared.ts:40` |

`qc.route.ts:15` mounts the router. `app.routes.ts:23-24` run `authenticate` and `requireActive` before `/qc` (`:37`). T13.1 proves 401 on all six routes.

### 🔴 Must fix

None.

### 🟡 Should fix

1. Finding 1 above (low, S06, S22): no `bodyLimit` on the decision route.

### Abuse cases AB1 to AB15

| AB | Code that stops it | Test that proves it |
|---|---|---|
| AB1 Changed standard | `lockDraft` refuses a published row with 409 (`sampling-standard.service.ts:174`). Database: published guard and matrix guards | T11.9 (`sampling-standard.service.test.ts:381`), T12.5 (`sampling-standard.publish.test.ts:297`), T9.3 (`sampling-standard.database.test.ts:113`), T9.4 (`:138`) |
| AB2 Publish race | Row lock `FOR UPDATE` and the status check under it (`sampling-standard.service.ts:170-176`); publish guard | T12.6 (`sampling-standard.publish.test.ts:330`), T12.7 held lock (`:345`) |
| AB3 Two drafts | Partial unique index `qc_sampling_standards_one_draft_key`; P2002 maps to 409 (`sampling-standard.service.ts:370`) | T11.6 (`sampling-standard.service.test.ts:311`), T11.7 (`:322`), T9.2 (`sampling-standard.database.test.ts:98`) |
| AB4 Cross-scope read | The standard has no scope. `assertPurchaseCategory` on the detail (`incoming.service.ts:615`), the decision (`:1569`), and each replay (`loadReplay`, `:557`) | T14.12 (`incoming.routes.test.ts:461`), T15.16 (`incoming.routes.test.ts:472`) |
| AB5 Tampered plan | Strict item schema (`packages/shared/src/qc/incoming/incoming.schema.ts:195`); plan rows hold server values only (`incoming.service.ts:1625-1638`) | T15.15 (`incoming.routes.test.ts:472`), T15.1 (`incoming.sampling-decision.test.ts:118`) |
| AB6 Costly matrix | 1 to 50 ranges and seven cells per range (`sampling-standard.schema.ts:45-46`, `:67-69`, shared); publish guard of 50 ranges; `QTY_ABOVE_LIMIT` (`sampling-plan.calc.utils.ts:111`) | T13.4 (`sampling-standard.routes.test.ts:278`), T9.6 (`sampling-standard.database.test.ts:202`), T14.4 and T14.5 (`incoming.sampling-plan.test.ts:260`), T15.4 |
| AB7 Stale edit | `expected_version` check under the row lock (`sampling-standard.service.ts:175`) | T11.10 (`sampling-standard.service.test.ts:405`), T12.4 (`sampling-standard.publish.test.ts:281`) |
| AB8 Lost answer resend | Advisory key lock, then the replay read before every state guard (`sampling-standard.service.ts:115-124`); one key form (`:107`); scope per actor (`:106`); domain 404 code (`:51`) | T11.16 (`sampling-standard.idempotency.test.ts:115`), T11.17 (`:176`, `:213`), T11.18 (`:310`), T12.9 to T12.12 (`sampling-standard.publish.test.ts:422`, `:443`, `:457`, `:495`), T13.6 generic `NOT_FOUND` (`sampling-standard.routes.test.ts:332`), T13.7 (`:367`) |
| AB9 Oversized body | `bodyLimit` 64 KiB before `validate` (`sampling-standard.route.ts:33-36`); `.max()` on each text and array | T13.5 (`sampling-standard.routes.test.ts:307`), T13.4 (`:278`) |
| AB10 Guard bypass | Insert, published, publish, range, and cell guards with `FOR SHARE NOWAIT` and the isolation rule (migration SQL) | T9.6 (`sampling-standard.database.test.ts:202`), T9.18 (`sampling-standard.locks.test.ts:99`), T9.19 to T9.21 (`:138`, `:151`), T9.22 (`:197`), T9.24 (`:249`) |
| AB11 Delete races save | `lockDraft` in `remove` (`sampling-standard.service.ts:463`) | T11.15 held lock (`sampling-standard.service.test.ts:554`) |
| AB12 Changed stored plan | Trigger `qc_decision_sampling_plans_frozen_guard`; restrict foreign key to `qc_decisions` | T9.11 (`sampling-standard.database.test.ts:468`), T9.12 (`:497`) |
| AB13 Stale plan | Key form `^[0-9a-f]{64}$` (422); plan check after the lot locks (`incoming.service.ts:1575`, `:1590-1599`) | T15.1 key one, T15.5 key two (`incoming.sampling-decision.test.ts:225`), T15.7 (`:308`), T15.15 key three, T15.11 held lock (`incoming.sampling-decision.race.test.ts:68`) |
| AB14 Changed history | Trigger `qc_sampling_standard_events_append_only_guard`; no code path updates or deletes an event | T9.13 (`sampling-standard.database.test.ts:516`), T11.19 replay after refused update and delete (`sampling-standard.idempotency.test.ts:509`) |
| AB15 Decision key reuse | The item hash carries `sampling_plan_key` only when present (`incoming.service.ts:1546`) | T15.13 (`incoming.sampling-decision.test.ts:377`), T15.14 old retry (`:424`) |

### Abuse-case walk (skill questions 1 to 7)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST create | ok: body holds only the key (S10) | ok: key lock, replay (T11.16, T11.17) | ok: 403 (T13.2) | n/a: no scope (S05, README) | n/a | n/a | n/a |
| PUT save | ok: strict body; status, number, actors, dates stay server-owned | ok: key lock, replay; stale 409 (T11.10) | ok: 403 (T13.2) | n/a | ok: 422 on bounds (T13.4) | ok: 409 on published (T11.9) | n/a |
| POST publish | ok: body holds version and key only | ok: one publish (T12.6, T12.7, T12.9) | ok: 403 (T13.2) | n/a | n/a | ok: 409 on published (T12.5) | n/a |
| DELETE | ok: query holds version and key only | ok: replay after the delete (T11.17) | ok: 403 (T13.2) | n/a | n/a | ok: 409 on published (T11.9) | n/a |
| POST decisions | ok: plan values answer 422; key only refuses (T15.15, T15.7) | ok: one decision and one plan row (T15.10, T15.12) | ok: 403 (T15.16) | ok: 403 without the PO category (T15.16) | ok: existing quantity rules; plan bound (T15.4) | ok: frozen plan (T9.12) | n/a |

No standard write has a separation-of-duties rule beyond its key. The user decided: one dedicated key and no second approver (README → SOP decisions, S14).

### D09 review (N11)

Source: `/tmp/qc-sampling-standard/be-explain.out` (384 lines). PostgreSQL 17.12 on the track test database. Fixture of T11.20: one draft and 499 published versions.
Plus an Incoming of ten lots, five live plans, and five stored plans. Row counts at line 372: standards 500, ranges 514, cells 3,598, plans 5, lots 10, units 6, RMs 5.

| Query | `path:line` | Statements per request | Access path (quoted plan line of `be-explain.out`) |
|---|---|---|---|
| List page, no filter, `take` 500 | `sampling-standard.service.ts:325` | 3 per list request (page, count, active id; line 2) | line 23: `Seq Scan on qc_sampling_standards (cost=0.00..37.00 rows=500 width=251) (actual time=0.009..0.080 rows=500 loops=1)`; line 19-21: `Sort ... Sort Key: version_number DESC, id ... quicksort Memory: 153kB`; execution 0.199 ms (line 28) |
| List count, no filter | `sampling-standard.service.ts:326` | (in the 3) | line 34: `Seq Scan on qc_sampling_standards (cost=0.00..32.00 rows=500 width=16) (actual time=0.001..0.015 rows=500 loops=1)` |
| List page, `DRAFT` | `sampling-standard.service.ts:325` | 3 (line 40) | line 59: `Index Scan using qc_sampling_standards_active_idx on qc_sampling_standards ... rows=1` |
| List count, `DRAFT` | `sampling-standard.service.ts:326` | (in the 3) | line 69: `Index Only Scan using qc_sampling_standards_active_idx on qc_sampling_standards ... rows=1` |
| List page, `PUBLISHED` | `sampling-standard.service.ts:325` | 3 (line 77) | line 96: `Seq Scan on qc_sampling_standards (cost=0.00..40.74 rows=499 width=251) (actual time=0.002..0.085 rows=499 loops=1)`, filter removes 1 row; execution 0.204 ms (line 101) |
| List count, `PUBLISHED` | `sampling-standard.service.ts:326` | (in the 3) | line 107: `Seq Scan on qc_sampling_standards (cost=0.00..35.75 rows=499 width=16) (actual time=0.001..0.033 rows=499 loops=1)` |
| Standard detail | `sampling-standard.service.ts:335`, `samplingStandardInclude` (`sampling-standard.shared.ts:11-13`) | 4 (active id, standard, ranges, cells; line 114) | line 129: `Index Scan using qc_sampling_standards_slug_key`; line 145: `Bitmap Index Scan on qc_sampling_ranges_standard_id_lot_min_key ... rows=15`; line 163: `Bitmap Index Scan on qc_sampling_cells_pkey ... rows=105` |
| `findActiveSamplingStandardId` | `sampling-standard.shared.ts:32` (callers `sampling-standard.service.ts:327`, `:336`, `:444`) | 1 (line 207) | line 212: `Index Scan Backward using qc_sampling_standards_active_idx on qc_sampling_standards ... (actual ... rows=1 loops=1)` under `Limit` |
| `readActiveSamplingStandard` | `sampling-standard.shared.ts:27` (callers `incoming.service.ts:428`, `sampling-standard.service.ts:198`) | 3, one per table (line 172) | line 177: `Index Scan Backward using qc_sampling_standards_active_idx`; line 185: `Index Scan using qc_sampling_ranges_standard_id_lot_min_key`; line 201: `Bitmap Index Scan on qc_sampling_cells_pkey` |
| `readStoredSamplingPlans` | `sampling-standard.shared.ts:104` (caller `incoming.service.ts:444`) | 1 for all decisions | line 293 and 358: `Seq Scan on qc_decision_sampling_plans p (cost=0.00..1.08 rows=5 width=69) (actual time=0.001..0.001 rows=5 loops=1)`; line 301: `Index Scan using qc_sampling_standards_pkey`. The table holds 5 rows (one page) |
| `readLotUnits` | `lot-unit.shared.ts:22` (caller `incoming.service.ts:1591`) | 1 for all locked lots (at most 100) | line 265: `Seq Scan on qc_lots l (cost=0.00..1.16 rows=5 width=32) (actual time=0.002..0.002 rows=5 loops=1)`, filter removes 5 rows; lines 272, 277, 282: sequential scans of 5 items, 5 RMs, 6 units |
| Units read of the Incoming detail (query unchanged) | `incoming.service.ts:200` (include of `loadIncomingRows`, `:415`) | 1 | line 313: `Seq Scan on units (cost=0.00..1.10 rows=5 width=7) (actual time=0.002..0.002 rows=5 loops=1)`; master table of 6 rows |

Totals per request:
- Incoming detail: 31 statements (line 310). T14.11 proves an equal count for the small and the large input.
- Decision write: 62 statements for five lots (line 219). T15.17 proves an equal count for one and five lots. A replay sends 4 statements and no write.
- The decision write reads `qc_sampling_standards` once: the answer build gets the version through `known` (`incoming.service.ts:1665`).

List against ADR 0026 §3. Without a filter and with `PUBLISHED`, the page reads every row and sorts it.
The decision is: no index migration, so no finding for `ARC`. The reasons:
- The table gets one row per publish by Kepala QC. It is a versioned master, not a document, stock, or log table. ADR 0026 §3 lets such a table keep a sequential scan.
- At 500 versions the page costs 0.2 ms and 37 shared buffers. Real use adds a few versions per year [Likely].
- `withListWindow` caps `page × take` at 10,000, and both statements read only this table.
- The unique index `qc_sampling_standards_version_number_key` (line 383) already holds the sort key. A backward scan gives `version_number DESC NULLS FIRST`, so the planner has an index path when the table grows [Likely].
- The `PUBLISHED` filter keeps every row but the one draft. An index on `status` cannot filter it.

The other sequential scans (`readStoredSamplingPlans`, `readLotUnits`, units) come from tables of 5 to 10 rows in one page.
Each filter or join uses a primary key: `qc_decision_sampling_plans_pkey` (line 374), and the ids of `qc_lots`, `qc_incoming_items`, `raw_materials`, and `units`.
So the planner has index paths when these tables grow [Likely]. Both inputs are bounded: one Incoming, at most 100 locked lots.

### Gap "T09 helper missing" (N11)

ERP has no shared statement-count helper (rule T09). So D09 has no machine guard for every endpoint.
In its place, three cases count statements at the driver with `spyOn(pg.Client.prototype, "query")`:
- T11.5 (`sampling-standard.service.test.ts:264`, `:281`): the list sends an equal count for 1 and 26 rows. The detail sends an equal count for 1 and 50 ranges.
- T14.11 (`incoming.sampling-plan.test.ts:484`): the Incoming detail sends 31 statements for the small and the large input. Each of the three standard tables gets one read.
- T15.17 (`incoming.sampling-decision.test.ts:523`, `:545`): the decision sends 62 statements for one and five lots. A replay sends an equal count and no write.

The hand review found no `await` in a loop over rows in the 13 production files. `insertMatrix` and the seed step write the matrix with two `createMany` statements.

### Coverage (owasp.md)

- Idempotency: not found. Checked the four standard writes and the decision: scope per operation and actor, one lower-case key, request hash, replay before state guards, unique key on scope and key. Tests T11.16 to T11.19, T12.9 to T12.12, T15.10, T15.12 to T15.14.
- Race conditions: not found. Checked the one-draft rule, the version number, publish against save, delete against save, create against the seed, and the plan check after the lot locks. Tests T11.7, T11.14, T11.15, T12.6, T12.7, T37.5 to T37.7, T15.11, T15.12, T9.18 to T9.22.
- N+1: not found. No query in a loop; driver counts in T11.5, T14.11, T15.17; gap "T09 helper missing" recorded above.
- A01 Access control / API1 / API5 / API7: not found. `requirePerm` first on six routes; reads `qc:incoming:read`, writes `qc:sampling-standard:manage`; the PO category check on the detail, the decision, and each replay. No outbound URL. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: found, finding 1 (no `bodyLimit` on the decision route). CORS and `secureHeaders` unchanged; no debug or documentation route.
- A03 Supply chain: not found. `git diff a0b848780..HEAD -- apps/api/package.json package.json bun.lock` is empty, so `check:audit` is not needed.
- A04 Cryptography: n/a. No secret, password, or token handling changed. SHA-256 is used only for the plan key and the request hash, not for secrecy.
- A05 Injection: not found. Six raw SQL calls, all tagged templates with bound values; no `$queryRawUnsafe`, no `Prisma.raw`; no sort input (fixed order); no user text in a log message or a header.
- A06 Insecure design / API6: not found. Abuse-case walk done; the server computes status, number, actors, dates, and the plan; database guards back each rule. No flow needs a rate limit beyond the global limiter.
- A07 Authentication / API2: n/a. No change to `authenticate`, tokens, or sessions; the routes sit in the PASETO group (T13.1 proves 401).
- A08 Data integrity: not found. Activity log on each accepted write and none on a replay (T13.8); published versions, stored plans, and events are immutable through database guards (T9.3, T9.4, T9.12, T9.13). No job, so the outbox gap (J02) does not apply.
- A09 Logging and alerting: not found. `OMIT_BODY` keeps every sampling standard body out of the request log (`app.ts:84`, T13.9). Activity texts hold the server slug and numbers only. Alerting has no rule; nothing changed.
- A10 Exceptional conditions: not found. Every refusal is an `AppError` with a fixed Indonesian text. An unmapped database error answers the generic 500 of `errorHandler`. See observation 1.
- API3 Object properties: not found. Strict request objects refuse status, number, and actor fields. Responses are mapped DTOs without a credential. The plan key is a digest of shown values.
- API4 Resource consumption: found, finding 1. Otherwise bounded: `take` 1 to 500 with the 10,000 window, 50 ranges, seven cells, text maxima, 64 KiB body on the standard writes, lot bound 999.999.999.999.
- API9 Inventory: not found. Six new routes under `/api/app/qc/sampling-standard`, all authenticated; no public or integration route. The Postman collection is records work (T28).
- API10 Third-party APIs: n/a. The change calls no third-party API.

### Checklist sections

| Section | Result |
|---|---|
| 0 Business rules | No issue. BR1 to BR16 each name a test. BR1: T11.1, T13.10. BR2: T11.9, T12.5. BR3: T11.6, T11.7. BR4: T11.8, T11.11. BR5: T12.1, T13.4. BR6: T11.13, T14.3. BR7: calculation tests, T14.4, T15.6. BR8: T14.1. BR9: T14.2. BR10: T15.3, golden G-cases. BR11: calculation and golden tests (the steps render in `apps/web`). BR12: T15.1, T15.5. BR13: T14.4, T15.2. BR14: T13.2, T13.3. BR15: T11.1, T37.1. BR16: T11.4, T13.11 |
| 1 Authorization | No issue. Six routes gated, with 401 and 403 tests (T13.1, T13.2); the 403 tokens are not system tokens. The actor comes from `c.get("user")` |
| 2 SQL | No issue. Tagged templates only; fixed order with `id` as tie-break; `take` capped |
| 3 Input | Finding 1 (decision route body limit). The standard bodies pass `validate` and `getValidated`, with `.max()` on every text and array |
| 4 Data exposure | No issue. Mapped DTOs; the actor email is the documented identity field; no Prisma text in an answer |
| 5 Configuration | No issue. No secret, no new variable, no dependency |
| 6 Jobs and integrations | N/A. No job, no queue, no outbound call |
| 7 Organization scope | No issue. No tenant boundary added or claimed (S09) |
| 8 Fraud and integrity | No issue. S10, S11, S13, S14, S17, D12 to D14 hold; each AB row has a test (T11) |
| 9 Identity, outbound, cost, surface | Finding 1 (S22). S20, S21, S23, S24, S25, S26: no issue or n/a |

### Answers to the review points

1. S01, S05: `requirePerm` then `validate` before each of the six handlers; the reads use `qc:incoming:read` and the writes `qc:sampling-standard:manage`.
   A caller without the PO category grant learns no plan. The detail checks the category before the projection (`incoming.service.ts:615`).
   The decision checks it after the PO lock and before the plan check (`:1569`). Each replay checks it first (`loadReplay`, `:557`).
   The 409 text of `samplingPlanChanged` is fixed and holds no plan value.
2. S10: the decision stores only the server plan (`:1625-1638`). `sampling_plan_key` only refuses (`:1599`).
   The save body sets the header fields, the effective date, the notes, and the matrix. Status, version number, row version, actors, and timestamps stay server-owned.
   The strict schema refuses those fields (`sampling-standard.schema.ts:52`, shared).
3. S11, T08: each standard write scopes its key to the operation and the actor id (`sampling-standard.service.ts:106`). The key is lower case once (`:107`).
   The hash holds the path slug, the body without the key, and the delete query. The advisory lock and the replay read come before every state guard.
   A key of actor A sent by actor B is a first send of B (T11.18, T12.11). The decision scope is `QC_INCOMING_DECIDE` and the actor.
   Its replay re-checks the PO category. So no replay returns the answer of another actor.
4. D12 to D14, T07: one draft: partial unique index (T11.7, held table lock T11.14). Version number at publish: row lock, one draft, unique key (T12.6, T9.9).
   Publish against save: row lock (T12.7, held lock). First version step against a create: table lock `SHARE ROW EXCLUSIVE` (T37.5 to T37.7, held lock).
   Plan check after the lot locks: reads at `incoming.service.ts:1590-1591`, after `lockIncomingLots` at `:1575` (T15.11, held lock). Delete against save: T11.15 (held lock).
5. S03, S06, S22: the 64 KiB `bodyLimit` comes before `validate` on the three body routes (T13.5). The `OMIT_BODY` row covers accepted and refused requests (T13.9).
   No log, event, or error answer holds request free text or database error text. The event rows hold `before_state` and `after_state` with the notes.
   Only the service reads that table, by scope and key, for a replay of the same actor (`sampling-standard.service.ts:117-123`). No endpoint returns the states, so this is within data.md.
6. Raw SQL: `lockKeyAndReplay` (`:116`), `lockDraft` (`:170`), `LOCK TABLE` (`:356`, seed `:44`), `readStoredSamplingPlans` (`sampling-standard.shared.ts:104`), and `readLotUnits` (`lot-unit.shared.ts:22`).
   All are tagged templates with bound values or constants.
7. Error leakage: guard refusals map to 422 `SAMPLING_STANDARD_INCOMPLETE` with fixed texts (`sampling-standard.service.ts:303-314`). P2002 on the one-draft index maps to 409 (`:370`).
   An unknown slug answers 404 `SAMPLING_STANDARD_NOT_FOUND` (`:51`). P2025 cannot occur under the row lock; any unmapped error answers the generic 500. No constraint name or SQL text reaches an answer.
8. Resource limits: `take` 1 to 500, 50 ranges, seven cells per range, text maxima 50, 20, 200, and 1,000, lot bound 999.999.999.999 (T14.5, T15.4).
   Statement counts: T11.5 (3 and 4), T14.11 (31), T15.17 (62, replay 4). No `await` in a loop over rows.
9. D09 review: the section "D09 review (N11)" above.
10. Gap "T09 helper missing": the section above, with T11.5, T14.11, and T15.17.
11. Dependencies: `git diff a0b848780..HEAD -- apps/api/package.json package.json bun.lock` printed nothing.

### Observations (not findings)

1. [Likely] A text field that holds U+0000 answers 500, not 422. PostgreSQL `text` and `jsonb` refuse the NUL character, and no shared text schema refuses it.
   The pattern is older than this change, for example `StockNotesSchema`. No data leaks and nothing is stored. A shared fix would be `ARC` contract work. Not probed in this launch.
2. The permission dependency `qc:incoming:decide` → `qc:incoming:read` is UI metadata only (`apps/api/src/modules/application/rbac/permission/permission.service.ts:94`).
   A role with the decide key and without the read key gets the Incoming detail in the decision answer, as before. That answer now holds the plans of its lots.
   The plan is data of that Incoming, and the decider needs it. Not a finding.

### ✅ Checked, no issue

- Authorization: 6 routes gated with T02 tests (T13.1, T13.2); 0 `me/` routes; 0 global lookup lists. The changed Incoming read and write keep their keys and the PO category check (T14.12, T15.16).
- Act-as: the four writes have no `forbidActAs`. ADR 0007 asks for it only on approval and signature routes; an act-as write keeps the target identity (accepted risk R1).
- SQL and N+1: tagged templates only; fixed list order; three driver-count cases; EXPLAIN reviewed above.
- Fraud and integrity: server-owned status, number, actors, and dates; strict request objects; idempotency on the five writes; database guards for every invariant; immutable published versions, plans, and events.
- Logging: no request body of a sampling standard request in the log; activity texts without user values (L139 does not apply).
- Seed step: no route; one `READ COMMITTED` transaction with the table lock before the existence check; no organization data in the file.

### Checks run in this launch (commit `96c572957`)

- `bun run --cwd apps/api test src/test/qc src/test/middleware`: exit 0; 1010 pass, 0 fail, 3164 `expect()` calls, 49 files.
- `bun run --cwd apps/api typecheck:heap`: exit 0, no error.
- `bun run --cwd apps/api check:conventions`: exit 0, `0 error, 0 warn`.
- `bun run --cwd apps/api check:arch`: exit 0; 80 pass, 0 fail, 13 files.
- `git diff a0b848780..HEAD -- apps/api/package.json package.json bun.lock`: empty.
- `bun run check:security -- --base 8fbfa9104 --head HEAD` runs after the commit of this file. It reads only committed refs (L158), so its output goes to the worker report.
  With `Status: OPEN` it is expected to fail on the status line.

## Integration re-review (QA fixes, 2026-12-07)

Re-review: The QA final review (`docs/qa/2026-12-06-qc-sampling-standard.md`, Q14) asked for the integration range. The backend changes after this record: T41 (migration folder renamed after the staging merge), T43 (seed events and opt-in), T45 r1 fixes, and T50: QA Q4 adds the trigger `qc_decision_sampling_plans_published_standard_guard` (a plan row names a published version only; T50.1), Q5 refuses U+0000 in the four texts with 422 (T50.2), Q6 limits every Incoming JSON write to 2 MiB with 413 before parsing (T50.3). T47 adds HTTP cases for BB2–BB11. Checklist sections 1 (access), 4 (integrity), and 6 (input bounds) were repeated for these changes; no new finding. Scan on the integration range: `bun run check:security -- --base 4703c3476 --head HEAD` printed 202 files on `b182049f6`.
QA rerun (Q14): after `b182049f6` the branch adds four files, all docs (lesson L500 and the three `qa-fix` review records).
No code changes. On `e62a8dace` the same command printed the line below.
security-quality: PASS (206 changed files, 2 security scope(s))

