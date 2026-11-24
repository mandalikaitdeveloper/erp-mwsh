# Plan: Signatures on the Recommendation and the Work Order approval

Date: 2026-11-23 · Branch: `feature/wo-recommendation-signature` (flow §2.0) · Tier: Full
Modules: [forecast/wo-signature](../modules/forecast/wo-signature/README.md) (with cross-links in
[prodev](../modules/prodev/README.md) and [purchase](../modules/purchase/README.md))

## Change brief

A planner signs the Recommendation of one unit (RM group and month, Prodev Projection and month,
Discontinue month). The sign-off stores the signer and the id of the signer's active
`UserSignature` row. Each WO approval stores the approver's signature row id and name. The four
screens and their prints show a "Dibuat Oleh" box and one "Disetujui Oleh" box per approver.
A content fingerprint, computed again on each read, makes a sign-off stale when its unit
changes ([flow.md](../modules/forecast/wo-signature/flow.md#unit-content-and-fingerprint)). The
Prodev Recommendation and Discontinue get a new print.

Design: [ui.md](../modules/forecast/wo-signature/ui.md), [api.md](../modules/forecast/wo-signature/api.md),
[data.md](../modules/forecast/wo-signature/data.md), [flow.md](../modules/forecast/wo-signature/flow.md).
Rules BR1–BR19, examples AC1–AC35, abuse cases AB1–AB6: [README.md](../modules/forecast/wo-signature/README.md).
DESIGN review closed at r3 (`docs/reviews/2026-11-23-wo-recommendation-signature-design-r1..r3.md`).

Non-goals: certified electronic signature, a "Diketahui Oleh" signer, a gate between sign-off
and approval, a backfill of old approvals, a signature on the PO document, a change to any WO
writer other than the two approve paths and the DRAFT demotion.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo
mode: one developer holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-23); SA self-review copied as the `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T22–T23 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row, Postman | BE, FE (Mikael Aditya N); after T22: QA |
| BE | Mikael Aditya N | T7–T14 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into `feature/wo-recommendation-signature` | ARC for records |
| FE | Mikael Aditya N | T15–T21 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged | ARC for records |
| QA | Mikael Aditya N | T24–T27 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/wo-signature/README.md`, `docs/modules/forecast/wo-signature/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-23 (commit `112d244e6`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off: commit `888c09886` (design approved), next ARC (Mikael Aditya N). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_recommendation_sign_off/migration.sql`, `apps/api/src/test/migration/recommendation-sign-off.migration.test.ts`, `packages/shared/src/forecast/sign-off/sign-off.schema.ts`, `packages/shared/src/forecast/sign-off/sign-off.schema.test.ts`, `packages/shared/src/enums.ts` | `backend-database`, `backend-module`, `backend-testing` | D06, D11, D13, H06, H07 | One contract-lock commit (L111), additive only (L212). Two phases (`orchestrator` O4): schema edit → main session runs `migrate dev --create-only --name recommendation_sign_off` (or `migrate diff`, L085) → worker adds the CHECKs and partial unique indexes of data.md by hand, reviews the SQL (no unintended `DROP`). Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` with the new `recommendation-sign-off.migration.test.ts` (written before the SQL, fails first): scope-shape CHECK, end CHECK, month and year CHECKs, the three partial unique indexes (second active row rejected, ended rows allowed), `rm_work_orders_approval_snapshot_check` (DRAFT with a snapshot rejected), existing APPROVED rows pass. Then `cd packages/shared && bun test src/forecast/sign-off` (fails first; the package exports `./*`, so no barrel edit); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247). See N1, N2 | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, Consumer rule, AC → task map (N7) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE (Mikael Aditya N) | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/forecast/internal/sign-off/sign-off-content.shared.ts`, `apps/api/src/modules/application/forecast/internal/sign-off/sign-off.shared.ts`, `apps/api/src/test/forecast/sign-off/sign-off-content.test.ts`, `apps/api/src/test/forecast/sign-off/sign-off.test.ts` | `backend-database`, `backend-testing` | D09, D12, D13, S10, S17 | `bun run --cwd apps/api test src/test/forecast/sign-off/` (fails first). Covers BR1, BR2, BR4–BR9, BR19; AC1–AC3, AC7, AC9–AC11, AC13–AC17, AC30–AC32, AC35. AC10 is a parallel race test. See N3, N4, N5 | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/forecast/rm/sign-off/sign-off.{schema,service,controller,route}.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (mount), `apps/api/src/test/forecast/rm/sign-off/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, S10 | `bun run --cwd apps/api test src/test/forecast/rm/sign-off/` (401, 403, act-as 403 fail first). Covers BR3, BR16, BR18; AC5, AC12, AC18, AC26, AC29, AC33; AB1, AB2 (replay of the same sign → 409 and one row; replay of revoke → 404 and no second end), AB4, AB5. Response parsed with the `@erp/shared` view schema | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/forecast/discontinue/sign-off/sign-off.{schema,service,controller,route}.ts`, `apps/api/src/modules/application/forecast/discontinue/discontinue.route.ts` (mount), `apps/api/src/test/forecast/discontinue/sign-off/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S10 | `bun run --cwd apps/api test src/test/forecast/discontinue/sign-off/` (fails first): 401, 403, act-as 403 on sign and revoke, sign, revoke, sign replay 409 with one row, revoke replay 404, 422 without WO, activity log row on sign and on revoke (BR18), view parsed with the shared schema | T7 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/prodev/sign-off/sign-off.{schema,service,controller,route}.ts`, `apps/api/src/modules/application/prodev/prodev.route.ts` (mount under `/projections/:id`), `apps/api/src/test/prodev/sign-off/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, S10 | `bun run --cwd apps/api test src/test/prodev/sign-off/` (fails first). Covers AC4, AC6; act-as 403 on sign and revoke (BR16, AB5); sign replay 409 with one row, revoke replay 404 (AB2); activity log row on sign and on revoke (BR18); 404 for an unknown Projection; ASSUMPTION A4 (any Projection status) | T7 |
| T11 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts`, `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`, `apps/api/src/test/purchase/po/candidates/` (approve tests), `apps/api/src/test/forecast/rm/` (work order save test) | `backend-database`, `backend-testing` | D09, D12, S10, S17 | `bun run --cwd apps/api test src/test/purchase/po/candidates/ src/test/forecast/rm/` (new cases fail first). Covers BR11, BR12, BR13; AC19–AC22, AC27 (existing); AC8 storage part (the snapshot id stays after the signature is deactivated). Bulk path reads the signature once (D09). See N6 | T7 |
| T12 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/candidates/candidates.{route,controller}.ts`, `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` (approvers read), `apps/api/src/test/purchase/po/candidates/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S05 | `bun run --cwd apps/api test src/test/purchase/po/candidates/` (approvers cases fail first): 401, 403, 400 bad query, AC8 read part (a deactivated signature still shows its image), AC23, AC24 (two approvers), AC25 | T11 |
| T13 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api build` (writes `dist/rpc.d.ts` for the web track); security evidence file `docs/reviews/2026-11-23-wo-recommendation-signature-be-security.md`; ledger row `self-review BE` | T8, T9, T10, T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/wo-recommendation-signature-be` settled; CODE track review loop `APPROVED`; next ARC for records. BE stops | T13 |
| T15 | fe | FE | api-client | `apps/web/src/features/forecast/sign-off/sign-off.{service,queries}.ts`, `apps/web/src/features/forecast/sign-off/use.sign-off.ts`, `apps/web/src/test/forecast/sign-off/` | `frontend-api-client`, `frontend-testing` | FA02, FA03, FQ01, FQ07, FT02 | `bun run --cwd apps/web test:logic src/test/forecast/sign-off` (fails first): exact `apiFetch` call list for RM and Discontinue view, sign, revoke; `useActionSignOff` and `useActionRevokeSignOff` invalidate the view key | T6 |
| T16 | fe | FE | api-client | `apps/web/src/features/prodev/sign-off/sign-off.{service,queries}.ts`, `apps/web/src/features/prodev/sign-off/use.sign-off.ts`, `apps/web/src/features/purchase/po/candidates/candidates-approvers.{service,queries}.ts`, `apps/web/src/test/prodev/sign-off/`, `apps/web/src/test/purchase/po/candidates/` (approvers) | `frontend-api-client`, `frontend-testing` | FA02, FA03, FQ01, FQ07, FT02 | `bun run --cwd apps/web test:logic src/test/prodev/sign-off src/test/purchase/po/candidates` (fails first): exact call lists | T6 |
| T17 | fe | FE | ui | `apps/web/src/components/signature/signature-panel.tsx`, `apps/web/src/components/signature/sign-off-dialogs.tsx`, `apps/web/src/lib/utils/print-signature.ts`, `apps/web/src/test/components/signature/`, `apps/web/src/test/lib/print-signature.test.ts` | `frontend-design`, `frontend-ui`, `print-report`, `frontend-testing` | FU04, FU08, DS-B01, DS-M01–M04, DS-N01, DS-P01, FS6 | `bun run --cwd apps/web test:ui src/test/components/signature` and `bun run --cwd apps/web test:logic src/test/lib/print-signature.test.ts` (fail first): states VALID, STALE, UNSIGNED, image error retry once; print HTML escapes names and only puts an `https:` URL or a same-origin URL into `src`. See N8 | T6 |
| T18 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/index.tsx`, `apps/web/src/features/forecast/rm/planning-report.ts`, `apps/web/src/features/forecast/components/forecast-print.ts`, `apps/web/src/features/forecast/rm/use.planning-report.ts`, `apps/web/src/features/forecast/discontinue/components/material-tab.tsx`, `apps/web/src/features/forecast/discontinue/discontinue-print.ts`, `apps/web/src/features/forecast/discontinue/use.discontinue-material.ts`, `apps/web/src/test/forecast/rm/`, `apps/web/src/test/forecast/discontinue/` | `frontend-ui`, `frontend-forms`, `print-report`, `frontend-testing` | FU04, DS-F02, DS-P01, FQ01 | `bun run --cwd apps/web test:logic src/test/forecast/rm src/test/forecast/discontinue` and `bun run --cwd apps/web test:ui src/test/forecast` (new cases fail first): print HTML has the sign-off and approver boxes (AC28, AC33, AC34); `visual: /forecast/rm?group=FFO` and `/forecast/discontinue` tab material | T15, T17 |
| T19 | fe | FE | ui | `apps/web/src/features/prodev/components/recommendation/index.tsx`, `apps/web/src/features/prodev/recommendation-print.ts`, `apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx`, `apps/web/src/features/purchase/po/candidates/candidates-print.ts`, `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`, `apps/web/src/test/prodev/`, `apps/web/src/test/purchase/po/candidates/` | `frontend-ui`, `frontend-forms`, `print-report`, `frontend-testing` | FU04, DS-F02, DS-P01, FQ01 | `bun run --cwd apps/web test:logic src/test/prodev src/test/purchase/po` and `bun run --cwd apps/web test:ui src/test/prodev src/test/purchase` (new cases fail first): Prodev print (AC34), candidates print approver boxes (AC24, AC25); `visual: /prodev/$id` tab rekomendasi and `/purchase/po` candidates card | T16, T17 |
| T20 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run check:parity` (no `--strict` in the track, L135); security evidence file `docs/reviews/2026-11-23-wo-recommendation-signature-fe-security.md`; ledger row `self-review FE` | T18, T19 |
| T21 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/wo-recommendation-signature-fe` settled; CODE track review loop `APPROVED`; next ARC for records. FE stops | T20 |
| T22 | docs | ARC | docs | `docs/modules/forecast/wo-signature/`, `docs/modules/forecast/README.md`, `docs/modules/prodev/README.md`, `docs/modules/purchase/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; statuses `implemented`; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T14, T21 |
| T23 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA (Mikael Aditya N). ARC stops | T22 |
| T24 | qa | QA | black box | `docs/qa/2026-11-23-wo-recommendation-signature.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC35 with negative, boundary, and permission cases, live in the browser (user said yes in the start bundle, or the case runs by API); every row PASS | T23 |
| T25 | qa | QA | white box | `docs/qa/2026-11-23-wo-recommendation-signature.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR19 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T23 |
| T26 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status; QA final review round `APPROVED` | T24, T25 |
| T27 | qa | QA | hand-off | `docs/qa/2026-11-23-wo-recommendation-signature.md` → Sign-off | none (hand-off) | – | QA sign-off by the user in the end stop, then `branch-finish` (finish: stop before push) | T26 |

T4 is the contract lock: one task and one commit for the migration, the enums, and the shared
schemas (L111). No permission key is new: sign uses `forecast:rm:finalize` and `prodev:manage`.

Notes (only decisions a skill template cannot show):
- N1: Contract shapes (names only; the worker writes the Zod): `RecommendationSignOffViewSchema`
  (status `VALID | STALE | UNSIGNED`, `fingerprint`, signer fields nullable, `signature_url`
  nullable, `signed_at` nullable, `approvers[]`), `SignOffApproverSchema` (`email`, `name`,
  `signature_url` nullable, `approved_at`), request schemas per scope (`.strict()`, `fingerprint`
  64 lowercase hex), query schemas with `zQueryNumber`, error code constants
  `SIGN_OFF_EXISTS`, `SIGN_OFF_STALE`, `SIGN_OFF_NO_WORK_ORDER`. The candidates approvers
  response is `{ approvers: SignOffApprover[] }`, a new schema; no existing schema gets a field
  (H06, L034).
- N2: Migration SQL holds by hand: the three partial unique indexes, the CHECKs of data.md, and
  the `rm_work_orders_approval_snapshot_check`. Before the CHECK, grep fixtures that insert
  APPROVED WOs (L137); the new columns are nullable, so they stay valid. Exact-list
  assertions of constraint names: none found for `rm_work_orders` (searched
  `apps/api/src/test/migration/` 2026-11-23; `forecast-discontinue.test.ts:88-94` drops named
  indexes of an older shape only; `purchase-database-contract.test.ts:71` builds its own stub
  table). Recheck in T4 (L148).
- N3: `RM_GROUP` membership reuses the planning group CASE of
  `forecast/rm/internal/rm-planning.scope.shared.ts:240` over the whole month, not one page.
  One set-based query per unit; never a per-RM loop (D09, L145).
- N4: Sign transaction order: compute the fingerprint and the WO count, read the actor's active
  `UserSignature`, end a stale active row with a guarded update (count 1 or 409), insert. P2002
  → 409 `SIGN_OFF_EXISTS`. No advisory lock, no WO row lock (flow.md → Sign).
- N5: The signer name comes from the user row of the token account (`me/me.shared.ts:28`
  pattern); the fallback is the email. Under act-as the route guard refuses first.
- N6: Approval snapshot: single path sets the two columns in its existing update; bulk path
  reads the actor's signature before the guarded `UPDATE ... FROM unnest` and sets them in the
  same statement; the DRAFT demotion in `rm-forecast.service.ts:258` nulls them. The `APPROVED`
  change row `after` gets `approved_signature_id`. No other WO writer changes (grep `approved_by`
  repo-wide before the task, L167).
- N7: AC → task: AC1–AC3, AC7, AC9–AC11, AC13–AC17, AC30–AC32, AC35 → T7; AC5, AC12, AC18,
  AC26, AC29, AC33 → T8 (AC18 and AC33 also T18); Discontinue cases → T9; AC4, AC6 → T10; AC8 →
  T11 (store) and T12 (read); AC19–AC22, AC27 → T11; AC23–AC25 → T12 (and T19 print); AC28, AC34 → T18, T19. Every AC also
  has a BB case in T24.
- N8 (amended 2026-11-24, user, QA round 2: an `http:` image is also allowed when the app page is `http:`; see ui.md → Print): Print image source: the HTML uses only the `signature_url` from the API response, after
  a URL check (`https:`, or `http:` only when the app page is `http:`; ui.md → Print). The print waits for `load` before `print()`
  (`paintedPrintTrigger` pattern, `forecast-print.ts:143`). The candidates print and the new
  prints go through `printHtmlInHost`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (ARC) | `feature/wo-recommendation-signature` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/recommendation-sign-off.migration.test.ts`, `packages/shared/src/forecast/sign-off/`, `packages/shared/src/enums.ts` (no route, flow §6.2) | `apps/web/`, `apps/api/src/` except `apps/api/src/test/migration/recommendation-sign-off.migration.test.ts` |
| be | claude:sonnet (BE) | `feature/wo-recommendation-signature-be` | `apps/api/src/modules/application/forecast/internal/sign-off/`, `apps/api/src/modules/application/forecast/rm/sign-off/`, `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts`, `apps/api/src/modules/application/forecast/discontinue/sign-off/`, `apps/api/src/modules/application/forecast/discontinue/discontinue.route.ts`, `apps/api/src/modules/application/prodev/sign-off/`, `apps/api/src/modules/application/prodev/prodev.route.ts`, `apps/api/src/modules/application/purchase/po/candidates/`, `apps/api/src/test/forecast/`, `apps/api/src/test/prodev/sign-off/`, `apps/api/src/test/purchase/po/candidates/`, `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` (route list only; added 2026-11-24, be security F3), `docs/reviews/*-be-security.md`; after the lock also the contract paths (solo) | `apps/web/`, `apps/api/src/modules/application/app.routes.ts` (not needed) |
| fe | claude:sonnet (FE) | `feature/wo-recommendation-signature-fe` | `apps/web/src/features/forecast/sign-off/`, `apps/web/src/features/forecast/rm/`, `apps/web/src/features/forecast/components/forecast-print.ts`, `apps/web/src/features/forecast/discontinue/`, `apps/web/src/features/prodev/sign-off/`, `apps/web/src/features/prodev/components/recommendation/`, `apps/web/src/features/prodev/recommendation-print.ts`, `apps/web/src/features/purchase/po/candidates/`, `apps/web/src/components/signature/`, `apps/web/src/lib/utils/print-signature.ts`, `apps/web/src/test/`, `docs/reviews/*-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (this session, ARC) | `feature/wo-recommendation-signature`, after the tracks merge | `docs/modules/`, `docs/prd/README.md`, Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session (QA) | `feature/wo-recommendation-signature`, after the records commit | `docs/qa/2026-11-23-wo-recommendation-signature.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

`apps/api/src/test/forecast/` is owned by `be` only; `fe` writes only under `apps/web/src/test/`.
No new permission key, so `permission-scopes.ts` is not touched. No new route file under
`apps/web/src/app/`, so `routeTree.gen.ts` is not touched.

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-24, design + plan + ASSUMPTION A1–A4)
- Browser QA: `yes` (user, start bundle 2026-11-24): T24 runs live in the Orca browser split pane
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`, read-only
- Main executor (contract; solo): `claude:sonnet` (chosen by the user in the roster question, 2026-11-23, `start-feature` step 4.7)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (each chosen by the user in its own roster question, 2026-11-23)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`, read-only
- Review cap: 5 per stage (Full)
- Finish: `stop before push`
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-23-wo-recommendation-signature.md` (black box AC1–AC35, white box BR1–BR19)
- Contract SHA: `5f98885cc`
- Fork SHA (track worktrees start here): `8bd56b2c7` (worktrees `../wosig-be`, `../wosig-fe`)
- Base commit: `ffe7a549b`
- Environment per track: contract (this worktree) dev `flamboyan_wosig_contract` / test `flamboyan_wosig_contract_test`, REDIS_DB 14 / 10; be dev `flamboyan_wosig_be` / test `flamboyan_wosig_be_test`, REDIS_DB 14 / 12; fe no database. Live QA: API 3000, Vite 3001 in this worktree

## GitHub

- Milestone: #29
- Issues: contract #410, be #411, fe #412, docs #413, qa #414
- Branch cleanup: `PENDING` (repo setting not verified; asked at `branch-finish`)

## Workflow change (2026-11-24): DRAFT → DIAJUKAN → DIRILIS

Brief: the user changed the order of work during QA round 2. WOs stay hidden from the approver and Purchase until the maker signs the unit (per Recommendation group, Prodev Projection, Discontinue month); the maker sign-off locks the WOs; the approver checks (correction as a proposal, approve) and signs "Diketahui" when all WOs are APPROVED; only then Purchase can add the WOs to POs. Rules BR9, BR12, BR15 changed and BR21–BR30 new; AC38–AC50; AB7–AB11 (`docs/modules/forecast/wo-signature/README.md`). Design: data.md, api.md, flow.md ("Unit stages", lock order), ui.md ("Workflow change"). DESIGN review closed at workflow r4 (`docs/reviews/2026-11-24-wo-signature-workflow-design-r1..r4.md`). Same branch (user). Non-goals: a "Disetujui Oleh" (COO) digital signature; notifications.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T28 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, new migration folder `<ts>_recommendation_workflow`, `apps/api/src/test/migration/recommendation-workflow.migration.test.ts`, `packages/shared/src/forecast/sign-off/sign-off.schema.ts` + test, `packages/shared/src/enums.ts`, `packages/shared/src/purchase/po/candidates/candidates.schema.ts` (bulk code `RECOMMENDATION_NOT_SUBMITTED`) + its test, and the web narrowings of that enum (grep `PurchaseRmCandidateBulkApproveCode`, `SELF_APPROVAL` in `apps/web/src`; solo: fixed in this task, L115) | `backend-database`, `backend-module`, `backend-testing` | D06, D11, D13, H06 | Two phases (O4). Migration test first: `role` default MAKER on old rows; one active MAKER and one active APPROVER per unit (partial uniques); `REPLACED_STALE` only on MAKER; the setting row exists with `released_at`. `bun run test:migration`; `cd packages/shared && bun test src/forecast/sign-off src/purchase/po/candidates` (fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247). Rehearse the migration on the QA clone `flamboyan_wosig_qa` (memory: production DB never reset) | – |
| T29 | be | BE | service | `apps/api/src/modules/application/forecast/internal/sign-off/` (stage, unit lock helper, legacy helper, approver sign and revoke core, view fields), `apps/api/src/test/forecast/sign-off/` | `backend-database`, `backend-testing` | D09, D12, D13, D14, S10 | `bun run --cwd apps/api test src/test/forecast/sign-off/` (fail first): stage from MAKER/APPROVER rows and staleness (A8); approver sign rules BR26 (422 not submitted, 422 not all approved, 409 stale fingerprint, 409 exists); approver revoke BR27 (409 has PO); maker revoke 409 when released (BR23, AC42); AB9 held-lock race (maker revoke vs approver sign) | T28 |
| T30 | be | BE | service | WO writers: `forecast/rm/rm-forecast.service.ts` (save, reset), `prodev/work-order/work-order.service.ts` (upsert, discard), `prodev/recommendation/recommendation.service.ts` (corrections), `forecast/discontinue/material/material.service.ts` (save); their tests | `backend-database`, `backend-testing` | D12, D14, S10 | Tests first per writer (AC40, AB8): DIAJUKAN and DIRILIS → 409 `RECOMMENDATION_LOCKED`, nothing changes; DRAFT → as today; AC41 (recall keeps APPROVED WOs, changed WO → DRAFT); unit lock shared before row locks | T29 |
| T31 | be | BE | service | approve single and corrections `forecast/rm/internal/rm-work-order.shared.ts`, bulk approve `purchase/po/candidates/candidates.service.ts`, their tests | `backend-database`, `backend-testing` | D09, D12, D14, S10 | Tests first: AC39 (single 422, bulk row code), AC47 (correction keeps maker VALID; refused in DRAFT 422 and DIRILIS 409), legacy WO approvable (BR30); SUPPLIER_CATEGORY then unit locks then the D14 order | T29 |
| T32 | be | BE | service | PO allocation writers: every caller of `createItemsAndAllocationsBatch` (`purchase/po/po.service.ts:1353`) and every other `pOWorkOrderAllocation` insert (grep repo-wide, L167; list them in the report), their tests | `backend-database`, `backend-testing` | D12, D14, S10 | Tests first: AC46 (422 `RECOMMENDATION_NOT_RELEASED` until DIRILIS, then allowed), AC48 (legacy WOs allocatable), AB11 held-lock race (allocation vs approver revoke); lock order per flow.md (SUPPLIER_CATEGORY → unit locks → lockDraftResources → WO rows → stage check) | T29 |
| T33 | be | BE | endpoint | approver sign and revoke routes: `forecast/rm/sign-off/`, `forecast/discontinue/sign-off/`, `prodev/sign-off/` (route, controller, schema re-export), their route tests; `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` (route list) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S05, S10 | Route tests first: 401, 403 (no key, AC44 wrong category key), act-as 403 (AB10), 201/200, activity log rows, response parsed with the shared schema; AC43, AC45 | T29 |
| T34 | be | BE | endpoint | candidates list filter and approvers response (`purchase/po/candidates/candidates.service.ts`, `candidates.approvers.service.ts`, `candidates.open-work-orders.shared.ts`), their tests | `backend-endpoint`, `backend-testing` | S05, D09 | Tests first: AC38 (DRAFT unit WOs not listed, info unit present), AC50 and the BR24 leak case (no name, signature, approval of a DRAFT unit's non-legacy WO in the response), `approver_sign_off` of the main group, `units[]` fields per stage | T29 |
| T35 | be | BE | self-review | – | `backend-security-review` | – | api gate, affected tests, build, parity; security evidence Re-review lines (gates, locks, leak) | T30–T34 |
| T36 | fe | FE | api-client | approver sign and revoke services, queries, hooks in `features/forecast/rm/sign-off/`, `features/forecast/discontinue/sign-off/`, `features/prodev/sign-off/`; candidates approvers new fields; tests | `frontend-api-client`, `frontend-testing` | FA02, FA03, FQ01, FQ07 | `bun run --cwd apps/web test:logic` on the touched test folders (fail first): exact call lists, invalidation of the view and the candidates queries | T28 |
| T37 | fe | FE | ui | `components/signature/` (stage pill, approver actions in the panel), the WO dialogs and actions on RM Recommendation, Prodev, Discontinue (lock hints), prints (Diketahui from `approver_sign_off`), tests | `frontend-design`, `frontend-ui`, `frontend-forms`, `print-report`, `frontend-testing` | FU04, DS-B01, DS-M01–M04, DS-W, DS-P01 | UI tests first: stage pills, approver buttons per stage and key, disabled hint "Semua WO harus disetujui dulu", lock hints; AC49 prints | T36 |
| T38 | fe | FE | ui | `features/purchase/po/candidates/` (status unit region, approver actions, "Tambah ke PO" disabled for non-released, panel Diketahui from `approver_sign_off`), tests | `frontend-design`, `frontend-ui`, `frontend-testing` | FU04, DS-G, DS-M | UI tests first: AC38 DRAFT row text, AC43 approver sign from the candidates, AC46 disabled add-to-PO | T36 |
| T39 | fe | FE | self-review | – | `frontend-security-review` | – | web gate, test:ui, verify-greps, parity; security evidence Re-review lines | T37, T38 |
| T40 | docs | ARC | docs | module docs statuses, PRD row, Postman (+6 approver endpoints) | `module-documentation` | – | `postman:validate`; `check-parity --strict`; links | T35, T39 |
| T41 | qa | QA | black box, white box | `docs/qa/2026-11-23-wo-recommendation-signature.md` → "Workflow change" section | `frontend-testing`, `backend-testing` | – | Live black box AC38–AC50 in the Orca browser (MinIO :9100), one row per stage transition and per gate; white box BR21–BR30; QA final review | T40 |

Ownership: as the original table. Additions: `be` may write `packages/shared/src/purchase/po/candidates/` after the contract SHA (solo), `apps/api/src/modules/application/purchase/po/po.service.ts` and the other PO writers T32 lists, `apps/api/src/modules/application/prodev/work-order/`, `prodev/recommendation/`, `forecast/discontinue/material/`; `fe` may write `apps/web/src/features/forecast/rm/components/work-order-dialog.tsx`, `features/prodev/components/recommendation/`, `features/forecast/discontinue/components/`. The contract task (T28) also writes the web narrowings of the bulk code enum.

Execution Context (workflow change): Execution mode `PENDING` (start bundle); executors as before (contract `claude:sonnet`, be `claude:sonnet`, fe `claude:sonnet`, chosen by the user 2026-11-23); reviewers as before; QA report as before plus AC38–AC50, BR21–BR30.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `112d244e6` | feature-discovery Definition of Ready | pass | README `## Ready`; BR1–BR19 each have an AC; rejecting BRs (BR3, BR6–BR8, BR16, BR19) have negative ACs |
| review-DESIGN | r1 | codex:gpt-6-luna (high) | `6a1116ad1` | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-23-wo-recommendation-signature-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna (high) | `f3a9528c3` | `codex exec -s read-only` (delta) | REVISE, 1 medium | `docs/reviews/2026-11-23-wo-recommendation-signature-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6-luna (high) | `d616f1e01` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-design-r3.md` |
| review-PLAN | r1 | codex:gpt-6-luna (high) | `fecee200e` | `codex exec -s read-only` | REVISE, 6 medium (5 accepted, 1 rejected) | `docs/reviews/2026-11-23-wo-recommendation-signature-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high) | `9e6209834` | `codex exec -s read-only` (delta) | REVISE, 1 medium | `docs/reviews/2026-11-23-wo-recommendation-signature-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna (high) | `6c189cf4f` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-plan-r3.md` |
| self-review ARC | – | claude:claude-opus-5-5 | `6c189cf4f` | feature-plan checklist | pass | Owner, REQUIRED SKILL, Rules, Verification on every task; groups in hand-off order with self-review and hand-off rows; no path in two tracks; every endpoint of api.md has a consumer in ui.md; AC → task map N7; Execution mode PENDING |
| smoke | O3 | claude:sonnet (Claude 2.1.323, Orca 1.4.271) | `ffe7a549b` (throwaway `probe/wosig-sonnet` in child worktree `wosig-probe`) | `orca orchestration worker-start --environment local --spec-file probe.spec --worktree new-child --agent claude --model sonnet` | pass | commits `9d25c6df0`, `f167d1227`; bun 1.3.14, pg_isready, redis-cli PONG; no file left; `worker_done` outcome succeeded |
| readiness | O3 | orchestrator | `ffe7a549b` | createdb ×4; env files; migrate deploy ×2; prisma generate; api build | pass | Slots: contract dev `flamboyan_wosig_contract` REDIS_DB 14, contract test `flamboyan_wosig_contract_test` REDIS_DB 10; be dev `flamboyan_wosig_be` REDIS_DB 14, be test `flamboyan_wosig_be_test` REDIS_DB 12; fe: Vitest only, no slot. Indexes 10, 12, 14 had dbsize 0 and no `.env` use (L105) |
| execute | T4 phase A | claude:sonnet (orca) | `3fb63a92c` → uncommitted | worker-start ctx_b07ee7f6cca2 | succeeded (checkpoint) | schema.prisma additions only; `prisma validate` 0; format hunks reverted (L182) |
| migrate diff | T4 | orchestrator | uncommitted | `prisma migrate diff --from-config-datasource --to-schema` (L085) | 0 | `20261123170808_recommendation_sign_off`; 3 unintended `DROP INDEX` found, removed in phase B |
| execute | T4 phase B | claude:sonnet (orca) | `3fb63a92c` → `5f98885cc` | worker-start ctx_f412b971013c | succeeded | migrate deploy dev/test 0; test:migration 359 pass; shared gate 1884 pass; check:parity 0; turbo typecheck api+web 0. Orchestrator recheck: no DROP in SQL, checksum file = dev = test (`f3759381…`), `bun test src/forecast/sign-off` 17 pass. Names follow repo convention (`ResponseSignOffSchema`), accepted |
| hand-off | T6 | orchestrator (ARC) | `5f98885cc` | contract SHA recorded | pass | next BE and FE (Mikael Aditya N) |
| launch | T7–T13 | claude:sonnet (orca) | `8bd56b2c7` | worker-start ctx_3cf1b784538e, worktree `wosig-be` | running | spec /tmp/wo-signature/be.spec; slot `flamboyan_wosig_be_test` REDIS_DB 12 |
| launch | T15–T20 | claude:sonnet (orca) | `8bd56b2c7` | worker-start ctx_6dc60bc5ace7, worktree `wosig-fe` | running | spec /tmp/wo-signature/fe.spec; Vitest only |
| security checkpoint | T7–T13 | claude:sonnet (orca) | `8bd56b2c7` → `b1bb47989` | ctx_3cf1b784538e | checkpoint, 0 high 0 medium 4 low | `docs/reviews/2026-11-23-wo-recommendation-signature-be-security.md`; gate, build, parity 0; 996 affected tests pass. Orchestrator rerun T7: 44 pass. Dispositions: F1 accepted risk (low, no change); F2 accepted (unit content follows the list RM scope, flow.md updated); F3 accepted (ownership + route list); F4 accepted (held-lock race test) |
| security checkpoint | T15–T20 | claude:sonnet (orca) | `8bd56b2c7` → `2177c2702` | ctx_6dc60bc5ace7 | checkpoint, 0 high 0 medium 2 low | `docs/reviews/2026-11-23-wo-recommendation-signature-fe-security.md`; web gate 0 (3745 logic tests), test:ui 1668 pass, verify-greps 0, parity 0. Orchestrator rerun T17 print-signature: 23 pass. Dispositions: F1 accepted (`toastMessage` fallback); F2 accepted with a partial-print note (ui.md updated) |
| continuation | T7–T13 | claude:sonnet (orca) | `b1bb47989` → `24598a172` | ctx_569521a2a773 | succeeded | F2 `d2a53a787` (list RM scope, `excludedBarcodeSql` exported in `rm-planning.scope.shared.ts`, allowed by the continuation spec), F3 `d5d066303`, F4 `689054fac`; gate 0, 2105 affected tests, build 0, parity 0; evidence Status PASS. Orchestrator rerun T7: 48 pass |
| continuation | T15–T20 | claude:sonnet (orca) | `2177c2702` → `291035dda` | ctx_ca1aee3e75f4 | succeeded | F1 + F2 `03ef48970`; web gate 0 (3763 logic tests), test:ui 1669, verify-greps 0, parity 0, check:security 0; evidence Status PASS |
| review-CODE fe | r1 | codex:gpt-6-luna (medium) | `291035dda` | `codex exec -s read-only`, 7 slices | APPROVED, 0 high 0 medium, 1 low (accepted, fix dispatch ctx_66865266b1a8) | `docs/reviews/2026-11-23-wo-recommendation-signature-code-fe-r1.md` |
| review-CODE be | r1 | codex:gpt-6-luna (medium) | `24598a172` | `codex exec -s read-only`, 5 slices | REVISE, 1 medium, 1 low (both accepted) | `docs/reviews/2026-11-23-wo-recommendation-signature-code-be-r1.md` |
| fix | fe CODE r1 low | claude:sonnet (orca) | `291035dda` → `c941ded63` | ctx_66865266b1a8 | succeeded | `51a6ab7bd`: visibility other than ALL is a partial print (backend default ALL, `rm-forecast.read.shared.ts:403`); web gate 3768, test:ui forecast 681. Orchestrator rerun test:logic forecast/rm: 221 pass |
| fix | be CODE r1 | claude:sonnet (orca) | `24598a172` → `f49ee311c` | ctx_7959edf1b1a9 | succeeded | `5502b28bf` corrections only for RMs with a WO in the unit; `f5f4272b0` no actor email in activity text; gate 0, 2107 affected tests, build 0, parity 0. Orchestrator rerun T7: 50 pass |
| review-CODE be | r2 | codex:gpt-6-luna (medium) | `f49ee311c` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-code-be-r2.md` |
| hand-off | T14 | orchestrator (BE) | `f49ee311c` | be track settled | pass | CODE track loop APPROVED r2; next ARC records |
| hand-off | T21 | orchestrator (FE) | `c941ded63` | fe track settled | pass | CODE track loop APPROVED r1 (low fixed in `51a6ab7bd`, covered by the branch review); next ARC records |
| integrate | O7 | orchestrator | `424e28066` → `83e7cd596` | `git merge --no-ff --no-edit` be, then fe | 0, no conflict | merge commits `5b9e09a96` (be), `83e7cd596` (fe) |
| execute | T22 | orchestrator (ARC) | `83e7cd596` | module docs implemented, PRD `qa`/QA, Postman +12 requests | postman:validate 0; links 0 broken; diff --check 0; check-parity --strict **1 error** (`features/forecast/sign-off` vs BE `forecast/rm/sign-off` + `forecast/discontinue/sign-off`, L135) → fe fix dispatch | Postman diff additions only (L044) |
| fix | O7 parity | claude:sonnet (orca) | `c941ded63` → `33545bf9e` | ctx_0a507e4f01f3 | succeeded | `a21a505bf` split into `features/forecast/rm/sign-off` and `features/forecast/discontinue/sign-off` (33 tests, was 25); web gate 3776, test:ui 696 |
| integrate | O7 | orchestrator | `62318ae80` → `2499fcc79` | `git merge --no-ff --no-edit` fe | 0 | `bun scripts/check-parity.ts --strict`: 0 error, 0 warn (T22 Verification now green) |
| baseline | O7 backend | orchestrator | `62318ae80` (api code = `2499fcc79`) | check:bun; prisma generate; api gate; shared gate; api test; test:migration | all 0 | api test 7594 pass 0 fail; test:migration 362 tests 0 fail; log /tmp/wo-signature/baseline-be.log |
| baseline | O7 frontend | orchestrator | `f66aa1b3c` | api build; web gate; web test:ui; web build; verify-greps; check:security | all 0 | web logic 3776 pass; test:ui 2685 pass; build ok; security-quality PASS (123 files, 2 scopes); log /tmp/wo-signature/baseline-fe.log |
| review-CODE branch | r1 | codex:gpt-6-luna (medium) | `fc1988632` | `codex exec -s read-only`, 4 slices | REVISE, 1 medium (docs, accepted) | `docs/reviews/2026-11-23-wo-recommendation-signature-code-branch-r1.md` |
| review-CODE branch | r2 | codex:gpt-6-luna (medium) | `d1dbc88e3` | `codex exec -s read-only` (delta) | APPROVED, 0 (first launch exit 1: empty prompt from the orchestrator fill script, rerun) | `docs/reviews/2026-11-23-wo-recommendation-signature-code-branch-r2.md` |
| hand-off | T23 | orchestrator (ARC) | `d1dbc88e3` | records done, branch review APPROVED | pass | next QA (Mikael Aditya N) |
| merge main | O7 | orchestrator | `cd24e41c4` → `21f0198d5` | `git merge --no-edit origin/main` (199 commits, PR #415) | 0, auto-merge, no conflict | overlap only Postman + PRD (both valid after merge); new migration `20261123100000_qc_counts_reason_check_relax` (earlier timestamp, other tables); bun install; migrate deploy dev/test. PR diff unchanged, approvals stay valid (`prompt-review.md` rule 4) |
| baseline | O7 after main merge | orchestrator | `21f0198d5` | check:bun; api gate; shared gate; api test; test:migration; api build; web gate; test:ui; web build; parity --strict; verify-greps; check:security; bun audit | all 0 except bun audit 1 | api 7654 pass; web logic 3804; test:ui 2751; parity 0/0; security PASS (125 files). bun audit: 11 (6 high, 5 moderate: brace-expansion, minimatch via archunit/ts-morph/exceljs; csv-parse <7.0.2), inherited from main; this branch changes no dependency file (diff vs origin/main empty), so outside scope; reported to the user. Log /tmp/wo-signature/baseline2.log |
| migration rehearsal | QA | orchestrator | `21f0198d5` | pg_dump local dev DB `flamboyan` → `flamboyan_wosig_qa`; `migrate deploy` | 0 | 10 pending migrations applied on a data clone, including `20261123170808_recommendation_sign_off`; the snapshot CHECK passed every existing APPROVED WO |
| qa black box | T24 | orchestrator (QA) + general-purpose subagent (API part) | `bd58392fe` | API cases on `flamboyan_wosig_qa`; Orca browser split pane for screens and prints | 38 BB rows PASS | `docs/qa/2026-11-23-wo-recommendation-signature.md`; S3 keys of the dev env invalid (Q1), images not loadable live; login rate limit cleared in our REDIS_DB 14 after the API run |
| qa white box | T25 | Explore subagent + orchestrator | `bd58392fe` | BR1–BR19 mapped to `path:line` and tests | 19 WB rows PASS | same report; AB1 docs mismatch fixed in `bd58392fe` |
| review-QA final | r1 | codex:gpt-6-luna (high) | `f4214b0e9` | `codex exec -s read-only` | REVISE, 1 medium (AC16 PO allocation had no test; accepted) | `docs/reviews/2026-11-23-wo-recommendation-signature-qa-final-r1.md` |
| fix | QA final r1 | claude:sonnet (orca) | `f49ee311c` → `8ccef36c1` | ctx_cead3fbbc4f7 | succeeded | `sign-off-allocation.test.ts` via the real `addToDraft` path; RED by a temporary tuple mutation; 51 pass, api gate 0. Merged `627a58e1a`; orchestrator rerun 51 pass |
| review-CODE branch | r3 | codex:gpt-6-luna (medium) | `b7ddf6621` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-code-branch-r3.md` |
| review-QA final | r2 | codex:gpt-6-luna (high) | `eb410df16` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-qa-final-r2.md` |
| self-review QA | T26 | orchestrator (QA) | `eb410df16` | docs/qa/README.md checklist | pass | every AC has a BB row (38), every BR a WB row (19), every finding has a status, QA final review APPROVED |
| verify | O8 final | orchestrator | `71d792813` | check:bun; api gate; sign-off tests; parity --strict; check:security; check:arch without env in a clean detached worktree (L065) | all 0 | 51 sign-off tests; parity 0/0; security PASS (130 files); arch 33 pass with no `.env`; web and shared unchanged since the O7 baseline after the main merge (`21f0198d5`), reused. Log /tmp/wo-signature/final-verify.log |
| close-out | lessons | orchestrator | `71d792813` | `lessons.ts check` | 0 (fold warning: 72 active) | New L266 (fingerprint scope: design r1/r2, be security F2, be code F1), L267 (AC clauses: plan r1 F2, QA final F1), L268 (login limit), L269 (print dialog). L135 repeat (FE folder parity): owner line in `feature-plan` improved. L014 guard worked (migrate diff DROP INDEX). No lesson: S26 and FS06 slips (rules exist), api.md and AB1 status-code doc slips (module-documentation rule 10), empty review prompt and partial plan-edit commit (scratch-script slips), dev S3 keys and port conflict (environment) |
| review-DESIGN+CODE delta | r4 | codex:gpt-6-luna (high) | `8716db53e` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-final-delta-r4.md` |
| qa round 2 API | T24 | general-purpose subagent | `0476356da` | full permission matrix (14 endpoints × 10 actors), 229 validation, 39 business + concurrency, 7 integrity | 435 PASS, 0 product FAIL | /tmp/wo-signature/qa2/results.md; 415 for text/plain is the global sanitizer (api.md gap, low) |
| qa round 2 browser | T24 | orchestrator (QA) | `0476356da` → `d0564a1fd` | UI1–UI17 in the Orca browser | UI1–UI12, UI15–UI17 PASS; user finding: prints dropped "Diketahui Oleh" (fixed `238bb5d3d`), then user changed the box roles (BR10, BR15) | docs `4a1637d9e`, `d2c4ba455`; fix dispatch ctx (fe-fix4) |
| fix | QA round 2 (user) | claude:sonnet (orca) | `54b7b9856` → `88da3a9a1` | ctx_524c829fa3a5, ctx_57fec12c5594, ctx_620e3c300d43 | succeeded | `238bb5d3d` Diketahui box kept, `f3a19cb33` box roles (BR10, BR15 changed by the user), `b0955660e` no double parentheses; web gate 3790, test:ui 1669 |
| verify | after QA round 2 | orchestrator | `4dc35ed43` | web gate; test:ui; web build; verify-greps; parity --strict; check:security; check:bun | all 0 | logic 3818, UI 2751, security PASS (139 files); backend unchanged since `71d792813` |
| review-CODE+DESIGN delta | r5 | codex:gpt-6-luna (high) | `ad0a64a85` | `codex exec -s read-only`, 2 slices | code APPROVED; docs REVISE 2 medium 1 low (accepted, fixed `18553001e`) | `docs/reviews/2026-11-23-wo-recommendation-signature-r5.md` |
| review-DESIGN delta | r6 | codex:gpt-6-luna (high) | `18553001e` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-r6.md` |
| close-out | lessons round 2 | orchestrator | `ad0a64a85` | `lessons.ts check` | 0 (fold warning: 74 active) | L270 (Orca worker visibility, user), L271 (map existing print signature boxes, user) |
| fix | image source rule (user) | claude:sonnet (orca) | `88da3a9a1` → `85c4763ca` | ctx_d42186c94449 | succeeded | `0bd8a0e02` http image allowed only on an http page; web gate 3799, test:ui 1669, security evidence PASS (FS03 reasoning) |
| qa MinIO retest | T24 | orchestrator (QA) | `7ca8c71f7` | dev `.env` S3 → user MinIO `http://127.0.0.1:9100`; upload, approve, sign via UI; Orca browser | PASS | images load on screen and print (RM, candidates); Q1 closed, Q10 fixed |
| review-CODE+DESIGN delta | r7 | codex:gpt-6-luna (high) | `509426476` | `codex exec -s read-only` (delta) | APPROVED, 2 low (text, fixed) | `docs/reviews/2026-11-23-wo-recommendation-signature-r7.md` |
| fix | BR20 be | claude:sonnet (orca) | `8ccef36c1` → `3a576f999` | ctx_7119dafbac2c | succeeded | `8abba633d` candidates approvers carry `sign_off` of the main RM group; shared gate, api gate, 206 affected tests, build, parity 0; evidence PASS |
| fix | BR20 fe | claude:sonnet (orca) | `5493500cd` → `be5341ea8` | ctx_987217e03cd1 | failed (gate) → fixed by orchestrator | `5518b898a` screen and print; gate failed only on missing deps after the forward merge (orchestrator had forbidden `bun install`, L272); after `bun install` web gate 3828, test:ui 874 |
| qa BR20 | T24 | orchestrator (QA) | `e9958d1ee` | Orca browser, approver | PASS | AC36, AC37 on screen and print |
| review-CODE+DESIGN delta | r8 | codex:gpt-6-luna (high) | `4d91a81de` | `codex exec -s read-only`, 2 slices | code APPROVED; docs REVISE 3 medium (accepted, fixed `041c9e2df`) | `docs/reviews/2026-11-23-wo-recommendation-signature-r8.md` |
| review-DESIGN delta | r9 | codex:gpt-6-luna (high) | `041c9e2df` | `codex exec -s read-only` (delta) | APPROVED, 0 | `docs/reviews/2026-11-23-wo-recommendation-signature-r9.md` |
| verify | after BR20 | orchestrator | `e9958d1ee` | shared gate; api gate; affected api tests; api build; web gate; test:ui; web build; verify-greps; parity --strict; check:security | all 0 | api 1251 pass; web logic 3828, UI 2751; security PASS (145 files); 0 behind main; later commits are docs only |
| qa approver signature | T24 | orchestrator (QA) | `0d80aeee6` | flow.md approver section; AS0–AS9 live (Orca browser, MinIO :9100) | PASS | AS7 by API (act-as session cannot open the PO page) |
| review-DESIGN+QA delta | r10 | codex:gpt-6-luna (high) | `f1aef7248` | `codex exec -s read-only` | REVISE 2 medium 1 low (accepted, fixed `ee54f7350`) | `docs/reviews/2026-11-23-wo-recommendation-signature-r10.md` |
| review-DESIGN+QA delta | r11 | codex:gpt-6-luna (high) | `ee54f7350` | `codex exec -s read-only` (delta) | APPROVED, 1 low (fixed) | `docs/reviews/2026-11-23-wo-recommendation-signature-r11.md` |
