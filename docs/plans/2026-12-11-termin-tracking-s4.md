# Plan: termin-tracking S4 — minimal notification bell

Date: 2026-12-11 · Branch: `feature/purchase-termin-tracking-s4` (forks from the design commit of `-s2`) (flow §2.0) · Tier: Full
Modules: [notification](../modules/notification/README.md), [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md)

## Change brief

Each new payment on a PO creates one unread notification "Pembayaran tercatat, cek PO Tracking produksi" for every
active account whose role holds `purchase:tracking:write`, `purchase:tracking:read`, and the read key of the PO category,
except the actor (README BR31, A15, A16). The rows are written in the payment transaction through one `src/lib` helper.
A self-service route under `me/` lists, counts, and marks them read, filtered by the categories the token can read now
(BR32). A topbar bell shows the unread count and the latest 50; a click marks read and opens the PO Tracking detail.
Design: [notification README](../modules/notification/README.md), [ui.md](../modules/notification/ui.md),
[api.md](../modules/notification/api.md), [data.md](../modules/notification/data.md), [flow.md](../modules/notification/flow.md).

Non-goals: other events, mark all read, delete, email or push, real-time push (polling only).

The S4 branch forks from the design commit, not from the S2/S3 contract. It changes `recordPurchaseOrderPayment`, which
S2 also changes (auto-start). Whichever PR merges second merges `main` first (N4).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | `notification/ui.md` written (`1bc58bd0c`); SA self-review copied | ARC (Mikael) |
| ARC | Mikael | T4–T6, T14–T16 | Start bundle approved; contract SHA with the shared gate green; records (T14) | BE, FE (Mikael); after T15: QA |
| BE | Mikael | T7–T9 | Track tasks in the ledger, affected tests and API type check green, security evidence, CODE track review `APPROVED`, merged | ARC |
| FE | Mikael | T10–T13 | Same for the web app | ARC |
| QA | Mikael | T17–T20 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/notification/README.md`, `docs/modules/notification/ui.md` | `feature-design`, `module-documentation` | – | Screen flow, Elements, Permission matrix of the bell (`1bc58bd0c`) | – |
| T2 | docs | SA | self-review | – | `feature-design` | – | Ledger row `self-review SA`: BR31, BR32 have AC37–AC41, AC45; AB4, AB6 negative cases; every element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the termin-tracking README `## Ready`, next ARC. SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_notifications/migration.sql`, `apps/api/src/test/migration/notifications.migration.test.ts`, `packages/shared/src/me/notification/notification.schema.ts`, `packages/shared/src/me/notification/notification.schema.test.ts`, `packages/shared/src/enums.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D11, D13, H07, L546, L290 | One contract-lock commit. Two phases (O4): schema edit → `migrate diff --script` by the main session → SQL reviewed (table, enum, CHECK on `category`, unique key, list index, partial unread index; no unintended `DROP`). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; test db `migrate deploy`; `bun run test:migration` (fails first): unique `(account_id, payment_id, type)` refuses a duplicate, CHECK refuses category `X`, account delete cascades, payment delete is restricted. `cd packages/shared && bun test src/me/notification` (query `take` default 50, strict params, message text per type); `bun run --cwd packages/shared gate`; `bun run check:parity` (enum `NotificationType` mirrored); `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, `references/plan-checks.md` run | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA, next BE and FE (Mikael). ARC stops until T9 and T13 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/lib/notification.ts`, `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`, `apps/api/src/test/setup.ts`, `apps/api/src/test/purchase/po/payment/payment.fixture.ts`, `apps/api/src/test/purchase/po/payment/payment.notification.test.ts`, the cleanup files of N2 | `backend-database`, `backend-testing` | A08, D09, D12, D14, B1 | `bun run --cwd apps/api test src/test/purchase/po/payment/` (fails first): AC37 (P2 gets one, P1 and P3 none), A15 (role without tracking read gets none), system-position account without the keys gets none, suspended or soft-deleted account gets none, AC40 (replay writes none), AC41 (act-as excludes both ids), cancel leaves rows (A14), one recipient query and one `createMany` (D09). Cleanup files pass (N2). `bun run --cwd apps/api test src/test/arch/` (B1, slices); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | module, endpoint | `apps/api/src/modules/application/me/notification/notification.{schema,service,controller,route}.ts`, `apps/api/src/modules/application/me/me.route.ts`, `apps/api/src/test/me/notification/notification.routes.test.ts` | `backend-module`, `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S05, S09, A01, A04, H06, R001–R013 | `bun run --cwd apps/api test src/test/me/notification/` (fails first): 401 per route; own-row scope instead of 403 (S01 exception); AC39 (lost category read hides the row and the count); AB4 (import row not listed, not counted, mark read 404); AB6 (other account's slug 404, its `read_at` unchanged); mark read idempotent (first `read_at` kept, one activity row); AC45 (act-as: GET 200, POST 403); order `created_at` DESC, `id` DESC; take 50. `bun run --cwd apps/api typecheck`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T7 |
| T9 | be | BE | self-review, hand-off | – | `backend-security-review` | – | Affected tests and API type check green; evidence `docs/reviews/2026-12-11-termin-tracking-s4-be-security.md`; ledger row `self-review BE`; CODE track review `APPROVED`; merged into `-s4`; next ARC. BE stops | T8 |
| T10 | fe | FE | api-client | `apps/web/src/features/me/notification/notification.service.ts`, `notification.queries.ts`, `use.notification.ts`, `apps/web/src/test/me/notification/notification.service.test.ts`, `apps/web/src/test/me/notification/use.notification.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FQ01, FQ03, FT02 | `bun run --cwd apps/web test:logic src/test/me/notification` (fails first): exact calls of list, count, mark read; count query `refetchInterval` 60 s and `refetchOnWindowFocus` true; list infinite with `nextListPage`; mark read invalidates count and list; `useActionNotificationRead` typed `<Response, ApiClientError, slug>`. `bun run --cwd apps/web typecheck` | T6 |
| T11 | fe | FE | ui | `apps/web/src/features/me/notification/components/notification-bell.tsx`, `apps/web/src/features/me/notification/components/notification-list.tsx`, `apps/web/src/components/layout/topbar.tsx`, `apps/web/src/test/me/notification/notification-bell.test.tsx` | `frontend-ui`, `frontend-design`, `frontend-auth`, `frontend-testing` | DS-B05, DS-G06, DS-M01, DS-W05, FU04 | `bun run --cwd apps/web test:ui src/test/me/notification` (fails first): bell only with `purchase:tracking:write`; badge hidden at 0, "99+" above 99; `aria-label` and Tooltip; empty "Belum ada notifikasi."; error with `Coba lagi`; unread rows marked; AC38 (click marks read, navigates to `/purchase/tracking/$poSlug`, count 0); AC45 (act-as: no mark read call, navigation only); sentinel loads page 2. `bun run --cwd apps/web typecheck` | T10 |
| T12 | fe | FE | ui | – | `frontend-design` | L230 | Each `notification/ui.md` Elements row and permission matrix line checked against the components (L230). `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | T11 |
| T13 | fe | FE | self-review, hand-off | – | `frontend-security-review` | – | Affected tests and web type check green; evidence `docs/reviews/2026-12-11-termin-tracking-s4-fe-security.md`; ledger row `self-review FE`; CODE track review `APPROVED`; merged into `-s4`; next ARC. FE stops | T12 |
| T14 | docs | ARC | docs | `docs/modules/notification/`, `docs/modules/purchase/termin-tracking/README.md`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Notification docs and BR31, BR32 `implemented`; PRD row `qa`, `Next: QA`; Postman folder `Me / Notifications` with three items; `bun run --cwd apps/api postman:validate` | T9, T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T14 |
| T16 | docs | ARC | self-review | – | `module-documentation` | – | Ledger row `self-review ARC (records S4)` | T14 |
| T17 | qa | QA | black box | `docs/qa/2026-12-11-termin-tracking-s4.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per clause of AC37–AC41, AC45, AB4 (notification part), AB6; live Haiku QA with two accounts; every row PASS | T15 |
| T18 | qa | QA | white box | `docs/qa/2026-12-11-termin-tracking-s4.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR31, BR32, AB4, AB6 with `path:line` and its test; evidence PASS; CODE branch review `APPROVED` | T15 |
| T19 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T17, T18 |
| T20 | qa | QA | hand-off | `docs/qa/2026-12-11-termin-tracking-s4.md` → Sign-off | none (hand-off) | – | Sign-off, `branch-finish`, PR S4 to `main`, end stop | T19 |

Notes:

- N1 Fan-out point (T7): in `recordPurchaseOrderPayment` (`payment-term.service.ts:94`), after the `PAYMENT_RECORDED` change
  row (`:154-163`) and inside `PAYMENT_TX`, only on a new payment. The service passes the three required keys (from
  `PURCHASE_ORDER_PERMISSIONS`, `purchase/internal/purchase-order.shared.ts:97`), the category, the PO id, the payment id,
  and the excluded ids `actor.id` and `actor.act?.id` to `notifyAccounts(tx, …)` (`notification/flow.md#fan-out`).
  The helper never imports `src/modules` (B1).
- N2 Cleanup order (L290): `apps/api/src/test/setup.ts:72` deletes notifications before payments; the payment fixtures
  and the test files listed in `notification/data.md` → Delete strategy do the same. T7 greps
  `purchaseOrderPayment.delete` and `purchaseOrder.delete` under `apps/api/src/test/` again and fixes each hit.
- N3 Readable categories (T8): from the token permissions and `is_system`, mapped with the `@erp/shared` permission
  registry; the `me` module does not import `purchase/internal` (`notification/api.md` → Scope filter).
- N4 Merge with S2: `-s2` (auto-start) and `-s4` (fan-out) both edit `recordPurchaseOrderPayment`. The PR that merges
  second merges `origin/main` into its branch (`git merge --no-ff`, no custom subject) and keeps both calls: auto-start
  first, then the fan-out. Its CODE branch review and QA run on that merged head. Both migrations are independent tables
  and columns; Prisma applies them in timestamp order.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC — Mikael (claude:sonnet) | `Purchase-Flow-s4` / `feature/purchase-termin-tracking-s4` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/notifications.migration.test.ts`, `packages/shared/src/me/notification/`, `packages/shared/src/enums.ts` | `apps/web/`, `apps/api/src/modules/`, `apps/api/src/lib/` |
| be | BE — Mikael (claude:sonnet) | `Purchase-Flow-s4-be` / `feature/purchase-termin-tracking-s4-be` | `apps/api/src/lib/notification.ts`, `apps/api/src/modules/application/me/notification/`, `apps/api/src/modules/application/me/me.route.ts`, `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`, `apps/api/src/test/me/notification/`, `apps/api/src/test/purchase/po/`, `apps/api/src/test/setup.ts` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE — Mikael (claude:sonnet) | `Purchase-Flow-s4-fe` / `feature/purchase-termin-tracking-s4-fe` | `apps/web/src/features/me/notification/`, `apps/web/src/components/layout/topbar.tsx`, `apps/web/src/test/me/notification/` | `apps/api/`, `packages/` |
| docs | ARC — Mikael (orchestrator session) | `-s4`, after the tracks merge | `docs/modules/notification/`, `docs/modules/purchase/termin-tracking/README.md`, `docs/modules/README.md`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA — Mikael | `-s4`, after the records commit | `docs/qa/2026-12-11-termin-tracking-s4.md`, its review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No permission key is added. §6.3 wiring: `me.route.ts` (be) and `topbar.tsx` (fe); no new route file in the web app.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-11: "jangan lupa paralel kerjanya ya")
- Transport: `orca`
- Orchestrator: this session (claude:opus-5-5)
- Doc author: claude:opus-5-5 (this session; SA and ARC = Mikael)
- Doc reviewer: codex:gpt-6-luna, effort high (parallel slices)
- Main executor (contract): ARC = Mikael (claude:sonnet)
- Parallel executors: be = BE Mikael (claude:sonnet); fe = FE Mikael (claude:sonnet)
- Code reviewer: codex:gpt-6-luna, effort medium; parallel slices of at most 5 related files. Fallback: agy:gemini-4-neon-high
- Review cap: 5 per stage
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team (`docs/team.md` at `origin/main`)
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael
- QA report: `docs/qa/2026-12-11-termin-tracking-s4.md` (black box AC37–AC41, AC45; white box BR31, BR32; AB4 notification part, AB6)
- Contract SHA: `b3404062c`
- Fork SHA (track worktrees start here): `b3404062c`
- Base commit: `861dfa368`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): Redis 6384 (shared with the S2/S3 plan, own indexes). contract (`Purchase-Flow-s4`): `flamboyan_ptt2_s4` (clone), `_test`, index 6 / 7, API 3123. be (`Purchase-Flow-s4-be`): `flamboyan_ptt2_s4be` (clone), `_test`, index 8 / 9, API 3124. fe (`Purchase-Flow-s4-fe`): Vitest only, Vite 3132

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #80
- Issues: contract #913, be #914, fe #915, docs #916, qa #917
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | Mikael (claude:opus-5-5) | – → 1bc58bd0c | termin-tracking README `## Ready` S2–S4 hand-off | pass | BR31, BR32 have AC37–AC41, AC45; AB4, AB6; elements name sources |
| review-DESIGN | r1 | codex:gpt-6-luna high (slices A, B, C) | 1bc58bd0c | Orca worker-start, review worktree | REVISE (A: no usable finding; B: 1 high, 2 medium accepted; C: 1 medium accepted) | `docs/reviews/2026-12-11-termin-tracking-s2s4-design-r1-{A,B,C}.md` |
| review-DESIGN | r2 | codex:gpt-6-luna high (A full, B and C delta) | a498f51a3 | same | A REVISE (2 high, 1 medium accepted); B APPROVED; C APPROVED | `docs/reviews/2026-12-11-termin-tracking-s2s4-design-r2-{A,B,C}.md` |
| review-DESIGN | r3 | codex:gpt-6-luna high (A delta) | d84aa520e | same | APPROVED (1 low, fixed in df2c66d62) | `docs/reviews/2026-12-11-termin-tracking-s2s4-design-r3-A.md` |
| review-PLAN | r1 | codex:gpt-6-luna high (P2) | d84aa520e | same | APPROVED, 0 open | `docs/reviews/2026-12-11-termin-tracking-s2s4-plan-r1-P2.md` |
| self-review ARC | – | Mikael (claude:opus-5-5) | df2c66d62 | plan checklist; `references/plan-checks.md` (L290 cleanup N2, L135 parity me/notification, L115 enum `NotificationType`, L546 enum not CHECK) | pass | this plan |
| start bundle | – | user (Mikael) | bd9dfd568 | docs + plans + A14–A20 approved; mode 1; executors as the S1 roster | approved | user answer 2026-12-11 |
| contract | T4 phase A | Mikael (claude:sonnet), Orca ctx_8babf117cb84 | 861dfa368 → (uncommitted) | schema edit; `prisma validate` | checkpoint | two extra FK indexes (po_id, payment_id) accepted; deviation: first edit by a Python script |
| contract | T4 phase B | Mikael (claude:sonnet), Orca ctx_2f3874be6873 | 861dfa368 → b3404062c | `migrate diff` by the orchestrator (4 unintended DROPs removed); migrate deploy dev + test; test:migration 579 pass; shared test 11 pass; shared gate 2423 pass; check:parity 0 error; turbo typecheck api + web green | succeeded | migration `20261211190100_notifications` |
| fe | T10–T13 | Mikael (claude:sonnet), Orca ctx_c721bca8c972 | b3404062c → e365c10c3 | test:logic 7 (RED then GREEN); test:ui 13 (RED then GREEN); web gate 4793 pass; check:parity 0 error (1 warn orphan until be merges); check:security PASS | checkpoint | security F1 medium (bell caches not removed on logout), F2 low (raw key) |
| fe | security fix | Mikael (claude:sonnet), Orca ctx_c726d3b7c22d | e365c10c3 → c2b27cdfb | F1 bf396cb61, F2 78607fab0, evidence c2b27cdfb; test:logic 172, test:ui 13, web gate, check:security PASS | succeeded | `docs/reviews/2026-12-11-termin-tracking-s4-fe-security.md` (0 open) |
| be | T7–T9 | Mikael (claude:sonnet), Orca ctx_d8c8686b3adb | b3404062c → 360193496 | fan-out 9 tests (RED 6 fail → 9 pass); routes 23 tests (RED 16 fail → 23 pass); purchase suites 496 pass; arch 74; api gate | checkpoint | BE-SEC-01 low accepted (token, api.md); BE-SEC-02 low → fix; BE-SEC-03 low accepted (Record over the category union fails tsc on drift); forbid-act-as BR8 list line accepted |
| be | security fix | Mikael (claude:sonnet), Orca ctx_cb8a534fdb6b | 360193496 → bea996da5 | BE-SEC-02 chunked createMany (RED then GREEN); payment + me suites 296 pass; api gate; check:security PASS | succeeded | evidence updated (BE-SEC-01, -03 accepted with reasons) |
| review-CODE fe | r1 | codex:gpt-6-luna medium (cli, slices w1, w2) | c2b27cdfb | `codex exec -s read-only` | REVISE (w1 1 low, w2 1 medium accepted) | `docs/reviews/2026-12-12-termin-tracking-s4-code-fe-r1-{w1,w2}.md` |
| fe | CODE fix r1 | Mikael (claude:sonnet), Orca ctx_01616aa4d4a7 | c2b27cdfb → 34d61802f | test:logic 7, test:ui 15, typecheck | succeeded | `type: "all"` invalidation; AC38/AC45 badge tests |
| review-CODE fe | r2 | codex:gpt-6-luna medium (cli, delta) | 34d61802f | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-12-12-termin-tracking-s4-code-fe-r2.md` |
| merge | fe | orchestrator | 34d61802f → f3718d9d1 | `git merge --no-ff feature/purchase-termin-tracking-s4-fe` | clean | - |
| review-CODE be | r1 | codex:gpt-6-luna medium (cli, slices b1, b2) | bea996da5 | `codex exec -s read-only` | b1 APPROVED; b2 REVISE (1 medium, 1 low accepted) | `docs/reviews/2026-12-12-termin-tracking-s4-code-be-r1-{b1,b2}.md` |
| be | CODE fix r1 | Mikael (claude:sonnet), Orca ctx_4b03ff3fd267 | bea996da5 → b936c7531 | me + payment suites 297 pass; typecheck | succeeded | parallel mark read test; scoped reset |
| review-CODE be | r2 | codex:gpt-6-luna medium (cli, delta) | b936c7531 | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-12-12-termin-tracking-s4-code-be-r2.md` |
| merge | be | orchestrator | b936c7531 → ecc51419f | `git merge --no-ff feature/purchase-termin-tracking-s4-be` | clean | - |
| docs | T14 | orchestrator (ARC) | ecc51419f → 698eaf751 | module docs and BR31, BR32, AB6 implemented; AB4 notification part; modules README; PRD `qa`, `Next: QA`; Postman `Me / Notifications` (3 items); `bun run --cwd apps/api postman:validate` | pass | - |
| self-review ARC | T16 | orchestrator (ARC) | 698eaf751 | every S4 doc status matches the merged code; no `planned` left in `docs/modules/notification/` | pass | - |
| verify | O7 baseline | orchestrator | ecc51419f | check:bun, shared gate, api build, api gate, api test (parallel suite), test:migration, parity --strict, web gate, web build, check:security PASS | test:ui FAIL 2 (topbar mock) → fixed e7f4c18a9, test:ui 4047 pass on 0f91210de | `/tmp/purchase-termin-tracking-s2s4/verify-s4-1/` |
| review-CODE branch | r1 | codex:gpt-6-luna medium (cli, slices c1–c3) | 0f91210de | `codex exec -s read-only` | c1 BLOCKED (slice artifact, rejected) + F2 medium accepted; c2 F1 medium rejected with evidence; c3 F1 low accepted | `docs/reviews/2026-12-12-termin-tracking-s4-code-branch-r1-{c1,c2,c3}.md` |
| contract | branch fix | Mikael (claude:sonnet), Orca ctx_202d329.. | → b12364d58 | index plan test; test:migration 582 pass | succeeded | c1 F2 |
| fe | branch fix | Mikael (claude:sonnet), Orca ctx_b79327c.. | → 9f6360e36 | a11y unread text; test:ui notification + layout 87 pass | succeeded | c3 F1; merged 7dc4d79e5 |
| review-CODE branch | r2 | codex:gpt-6-luna medium (cli, delta) | 7dc4d79e5 | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-12-12-termin-tracking-s4-code-branch-r2.md` |
| qa | T17–T18 | Mikael (QA) + Haiku live runner | 7dc4d79e5 | BB1–BB24 from tests; live L1–L8 on `flamboyan_ptt2_s4_qa` | PASS | `docs/qa/2026-12-12-termin-tracking-s4.md`; Q1 rollout prerequisite (grant tracking keys) |
| self-review BE | T9 | Mikael (claude:sonnet) | b936c7531 | backend-security-review checklist; evidence `docs/reviews/2026-12-11-termin-tracking-s4-be-security.md` Status PASS; me + payment suites 297 pass | pass | hand-off to ARC at the be merge ecc51419f |
| self-review FE | T13 | Mikael (claude:sonnet) | e7f4c18a9 | frontend-security-review checklist; evidence `docs/reviews/2026-12-11-termin-tracking-s4-fe-security.md` Status PASS; full test:ui 4047 pass; web gate | pass | hand-off to ARC at the fe merges f3718d9d1, 0f91210de, 7dc4d79e5 |
| self-review QA | T19 | Mikael (QA) | a4b3ffc9f | `docs/qa/README.md` checklist: a BB row per AC clause (AC37–AC41, AC45, AB4, AB6), a WB row per BR (BR31, BR32), evidence check, no credential | pass | QA final review round next |
| lessons | close-out | orchestrator | e0c464ff7 | `lessons.ts check` | pass | L551 (contract worker psql on a test database, S2/S3 run), L552 (no development account holds the recipient keys). Repeats, no twin: L074 (topbar test after the bell hook, Q2), L002 (codex slices BLOCKED on long diffs; diffs now read in 150-line chunks). Fold due: 140 active lessons |
| review-QA final | r1 | codex:gpt-6-luna medium (cli) | 2836d16b3 | `codex exec -s read-only` (first try BLOCKED: no diff in the sandbox; retried with saved diffs) | APPROVED (1 low fixed: SHAs instead of "this commit") | `docs/reviews/2026-12-12-termin-tracking-s4-qa-final-r1.md` |
| verify | final (branch-finish §2) | orchestrator | 2228c44c9 | check:bun, shared gate, api build, api gate, api test (parallel), test:migration 582 pass, parity --strict, web gate, test:ui 4047 pass, web build, check:security PASS (83 files, 2 scopes) | pass | `/tmp/purchase-termin-tracking-s2s4/verify-s4-final/` |

| merge | #918 without ci-ok | user | - | - | - | User 2026-12-12: "Merge tanpa CI (keputusan Anda)"; CI never ran (draft PR, billing). Merged after #919/#920: main merged into -s4, payment-term.service.ts conflict resolved (auto-start, then fan-out, N4), affected tests and typecheck rerun locally |
| verify | after merge of main (S2 #919, S3 #920) | orchestrator | dd9b3a5af | api test, api gate, shared gate, test:migration, web gate, web test:ui | api 10157/0, migration 615/0, shared 2463/0, web gate 4886 + 11, ui 4195; payment-term.service.ts + payment.fixture.ts resolved from the preview merge (auto-start, then fan-out, N4); docs statuses set to implemented | pass |
| gate | check:plan-gate | orchestrator | 1c81a2aa7 | `bun run check:plan-gate` | exit 1 on b340406: false positive — the approval commit 861dfa368 is its ancestor and reached main with #919; security PASS, parity 0/0, commit-msg 37 ok | accepted, merged |
