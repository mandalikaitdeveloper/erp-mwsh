# Plan: Purchase Payment (PU5)

Date: 2026-12-28 · Branch: `feature/purchase-payment` (flow §2.0) · Tier: Full
Modules: [purchase/payment](../modules/purchase/payment/README.md) (new), deltas in
[notification](../modules/notification/README.md) and [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md)

## Change brief

PU5 adds one `Purchase Payment` page for Purchasing (request items 24–27): six cards, a term list with derived status and flags,
the payment history, invoice monitoring, and a weekly forecast ([ui.md](../modules/purchase/payment/ui.md)). Five new reads live
under `/api/app/purchase/payment` ([api.md](../modules/purchase/payment/api.md)). The term status is derived on each read
(BR3), never stored. A `SUPPLIER_INVOICE` upload gets an invoice number, an invoice date, and an idempotent replay (BR11, S11).
A daily BullMQ job at 08:00 Asia/Jakarta writes reminder events and bell rows (BR12–BR15, [flow.md](../modules/purchase/payment/flow.md)).
A new key `purchase:payment:read` gates the page; a data migration grants it to the roles that pay now (D4).
`Catat Pembayaran` on the page reuses the existing payment endpoint and dialog (BR18, BR19).

Non-goals (README → Ready summary): term create and edit, the "Missing Terms" blocker (PU1), PO revision (PU3), payment edit,
Accurate, email or push, a reminder settings screen.

Cross-slice facts (the user's request, 2026-12-27):
- PU1 (`feature/purchase-draft-po-core`) and PU4 (`feature/purchase-tracking-delivery`) are built in parallel with PU5.
- Files shared with other slices: `apps/web/src/components/layout/sidebar.config.ts`, `packages/shared/src/rbac/permissions.ts`,
  `apps/api/prisma/schema.prisma`, `apps/api/src/worker.ts`, `apps/api/src/config/queue.ts`. PU5 owns only the rows named in
  `## Ownership` → Function-level ownership.
- Any slice that adds a `NotificationType` re-adds `notifications_source_check` with every branch. The branch that merges second
  rebases on `staging`, renumbers its migration timestamps, and re-adds the CHECK with the branches of both slices.
- The newest migration on `origin/staging` at plan time is `20261230000100_recommendation_approval`. PU1 takes
  `20261230000200` and `20261230000300`, PU4 `20261231040000`; PU5 takes `20261231050000` to `20261231050200` (N2).

Codebase findings for the plan (plan-checks greps, 2026-12-28):
- The required `idempotency_key` of the upload request breaks these callers at the lock (API and web type checks):
  `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts` (about 17 `uploadTermDocument(` calls),
  `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx:89`,
  `apps/web/src/test/purchase/po/use.po.test.tsx:776`, `apps/web/src/test/purchase/po/po.service.test.ts:485` and `:499`.
  Basis tasks T7 and T8 fix them before the fork (N3).
- `apps/web/src/test/layout/sidebar.permissions.test.ts:180` asserts the exact `Purchasing` menu list (owner: fe-page, T27).
- `notifications_source_check` keeps its name. `notifications.migration.test.ts:322-325` and `qc-lot-count.migration.test.ts:176,189`
  list it by name and replay only their own migration files; they stay green. No `_count: true` on `PurchaseOrder` exists.
- `permission-scopes.ts` shows an unknown key in the `unknown` scope; the new key needs its own scope row (T27).
- `TermDocumentUploadDialog` has one caller, `po-detail.tsx`; `TERM_DOCUMENT_TYPE_OPTIONS` is also imported by
  `payment-document-fields.tsx` (T35 moves it). 27 web test files mock `use.po`; PU5 adds no export to `use.po.ts` (N7).
- `apps/api/src/test/setup.ts:85` deletes all notifications, `:100` deletes all PO; reminders go between them (T18).

## Per position

Hand-off order: SA → ARC (plan, contract lock) → BE and FE (basis) → ARC (fork) → BE and FE (six tracks) → ARC (merges) →
BE and FE (integration) → ARC (records) → QA (`docs/team.md` → Hand-offs). One person holds every position (team mode, one
holder). Each position still stops at its hand-off and asks the boundary question.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael (mikaeladityan.99@gmail.com) | T1–T3 | Ready stop passed (2026-12-27); README Self-review Part A is the SA self-review (copied to the ledger) | ARC (same holder) |
| ARC | Mikael | T4–T6, T9, T39–T41, T45, T46 | Start bundle approved, `self-review ARC` row, contract lock commit with `packages/shared` gate green and the app type checks showing only the N3 callers; Fork SHA after T7 and T8; merges in the N10 order; rehearsal counts; records (module docs `implemented`, PRD row `qa`, Postman) | BE and FE for T7, T8; after T9 the six tracks; after T39 integration; after T46 QA |
| BE | Mikael | T7, T10–T26, T42 | Per track: tasks in the track ledger table, affected tests and API type check green, security self-review with its evidence file, Codex CODE review of the track `APPROVED` | ARC (T9 after T7; T39 after each track hand-off; T45 after T44) |
| FE | Mikael | T8, T27–T38, T43 | Per track: tasks in the track ledger table, affected tests and web type check green, security self-review with its evidence file, Codex CODE review of the track `APPROVED` | ARC (T9 after T8; T39 after each track hand-off; T45 after T44) |
| QA | Mikael | T47–T50 | Full gate green on the merged branch, CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once in T47 on the merged branch, in the QA session. `branch-finish`
reuses that evidence when no commit follows it (orchestrator O7).

## Tracks

The worktree name is `<branch>-<track>` with `<branch>` = `feature/purchase-payment`. One launch group is one worker launch
(L215: one large backend task per launch, one commit, one layer). After the fork (T9) no task depends on a task of another
parallel track (N4). Test slots come from `## Execution Context` → Environment per track.

| Track | Position | Worktree | Tasks | Launch groups | Depends root | Gate |
|---|---|---|---|---|---|---|
| contract | ARC | `<branch>` | T4–T6 | T5 (two phases, O4) | T5 ← T4 | T4 self-review; contract SHA = T5 commit |
| basis | BE (T7), FE (T8), ARC (T9) | `<branch>`, one after the other (one checkout) | T7–T9 | L1 T7; L2 T8 | T7 ← T6 | T9 records the Fork SHA (type checks green) |
| be-reads | BE | `<branch>-be-reads` | T10–T13 | L1 T10; L2 T11 | T10 ← T9 | T12 self-review, T13 hand-off |
| be-upload | BE | `<branch>-be-upload` | T14–T17 | L1 T14; L2 T15 | T14 ← T9 | T16, T17 |
| be-reminder | BE | `<branch>-be-reminder` | T18–T23 | L1 T18; L2 T19; L3 T20; L4 T21 | T18 ← T9 | T22, T23 |
| be-notify | BE | `<branch>-be-notify` | T24–T26 | L1 T24 | T24 ← T9 | T25, T26 |
| fe-page | FE | `<branch>-fe-page` | T27–T33 | L1 T27; L2 T28; L3 T29; L4 T30; L5 T31 | T27 ← T9 | T32, T33 |
| fe-po-docs | FE | `<branch>-fe-po-docs` | T34–T38 | L1 T34; L2 T35; L3 T36 | T34 ← T9 | T37, T38 |
| rehearsal | ARC (orchestrator, read-only) | `<branch>` plus a disposable clone of a production dump | T40, T41 | – | T40 ← T5; T41 ← T39 | counts and `EXPLAIN ANALYZE` recorded for the QA report |
| merge | ARC | `<branch>` | T39 | – | T39 ← T13, T17, T23, T26, T33, T38 | N10 merge order; type checks and the affected suites green after each merge |
| integration | BE (T42), FE (T43), ARC (T44) | `<branch>`, one after the other | T42–T44 | L1 T42; L2 T43 | T42 ← T39 | T44 hand-off |
| records | ARC | `<branch>` | T45, T46 | – | T45 ← T44 | T46 hand-off to QA |
| qa | QA | `<branch>` | T47–T50 | – | T47 ← T46 | T50 sign-off |

Parallel shape: after T9 the six tracks be-reads, be-upload, be-reminder, be-notify, fe-page, and fe-po-docs start together.
None waits for another. T40 starts right after T5 and runs beside the basis and the tracks. T41 waits for the merge (T39).

## Tasks

One table. Rows are grouped by position and track in hand-off order. An `AC` or `AB` id names the exact README row
(`README.md` → Acceptance criteria, → Abuse cases); the Verification names a test that proves each clause and can fail first
(L268, L471). A proof that needs two parallel tracks sits in an integration task (T42, T43). `Rules` lists BR ids and catalog
rule ids. A UI task proves the rendered value (L217). Commands run from the repo root; test databases and Redis indexes come
from the track environment. `self-review` and `hand-off` rows are run by the holder session, never by a worker. Every file a
Verification names is in the `Files` cell and in the Ownership row of its track. A test written after its code gets a mutation
check: break the code once, see the test fail, restore (N9).

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery, design | `docs/modules/purchase/payment/` (README BR1–BR24, AC1–AC36, AB1–AB6; ui, api, data, flow), deltas in `docs/modules/notification/` and `docs/modules/purchase/termin-tracking/` | `feature-discovery`, `feature-design`, `module-documentation` | – | Ready stop 2026-12-27 (`1c60ac8470`); DESIGN review r2 `APPROVED` (`153aefd7b9`). Done before this plan | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from README → Self-review Part A | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note: design commits up to `f03d9dd81d`, review record `153aefd7b9`, next ARC (same holder). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist of `feature-plan`, the `references/plan-checks.md` greps (Change brief → Codebase findings), every endpoint has a consumer, every AC and BR maps to a task (Notes → Coverage matrix) | T3 |
| T5 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`; `apps/api/prisma/migrations/20261231050000_purchase_payment_reminder_type/migration.sql`; `apps/api/prisma/migrations/20261231050100_purchase_payment_reminder/migration.sql`; `apps/api/prisma/migrations/20261231050200_purchase_payment_read_key/migration.sql`; `packages/shared/src/purchase/payment/payment.schema.ts` and `payment.schema.test.ts` (new); `packages/shared/src/purchase/payment/payment-term-status.ts` and `payment-term-status.test.ts` (new); `packages/shared/src/purchase/po/term-document/term-document.schema.ts` and `.test.ts`; `packages/shared/src/me/notification/notification.schema.ts` and `.test.ts`; `packages/shared/src/enums.ts`; `packages/shared/src/rbac/permissions.ts`, `permissions.test.ts`, `permission-dependencies.ts`, `permission-levels.ts` | `backend-database`, `backend-endpoint`, `backend-auth` | BR3, BR4, BR11, BR13, BR15, BR17, BR20; D01, D03, D09, D10, D13, D14, H01, H06, H07, S01, S11 | One contract-lock commit (L111), content in N1. Two phases (O4, N2). Then from `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `bun run --cwd packages/shared test src/purchase/payment src/purchase/po/term-document src/me/notification src/rbac` (AC2, AC3, AC4, AC26 fail first in `payment-term-status.test.ts`); `bun run --cwd packages/shared gate`; `bun scripts/check-parity.ts --strict` (NotificationType lists); `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the N3 callers (flow §6.2 step 4, L247). No path under `apps/api/src/` | T4 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA, the N3 caller list with each type error, next BE (T7) then FE (T8). ARC stops until T8 | T5 |
| T7 | basis | BE | lock callers (API tests) | `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts` | `backend-testing` | H06; N3 | Each `uploadTermDocument(` call gets `idempotency_key: randomUUID()` and nothing else changes; `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api test src/test/purchase/po/term-document/` green (the service ignores the key until T14) | T6 |
| T8 | basis | FE | lock callers (web) | `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx` (the `upload.mutate` call and one key per dialog open), `apps/web/src/test/purchase/po/use.po.test.tsx`, `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx` | `frontend-forms`, `frontend-testing` | H06, FS10; N3 | `record-payment-dialog.test.tsx`: a new case asserts that the upload sends one `idempotency_key` and `Coba unggah lagi` sends the same key (fails first); test literals get a key; `bun run --cwd apps/web typecheck` green; `bun run --cwd apps/web test:logic src/test/purchase/po` and `bun run --cwd apps/web test:ui src/test/purchase/po/components/record-payment-dialog.test.tsx` green | T7 |
| T9 | basis | ARC | fork | – | none (hand-off) | – | `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green on `<branch>` HEAD; that HEAD is the Fork SHA (Execution Context). Hand-off to the six tracks | T7, T8 |
| T10 | be-reads | BE | service | `apps/api/src/modules/application/purchase/payment/payment.schema.ts` (re-export), `apps/api/src/modules/application/purchase/payment/payment.service.ts` (new), `apps/api/src/test/purchase/payment/payment.fixture.ts`, `apps/api/src/test/purchase/payment/payment.service.test.ts` (new) | `backend-module`, `backend-database`, `backend-testing` | BR1, BR2, BR3, BR5, BR6, BR7, BR8, BR9, BR16, BR22; A04, A05, D03, D04, D13, S05 | `bun run --cwd apps/api test src/test/purchase/payment/payment.service.test.ts` fails first, then green. Cases: AC1, AC5, AC6, AC7, AC8, AC9, AC10, AC20, AC30, AC31, AC32, AC33, AC34; the cards sum every filtered row, not one page (BR23 server part); the status comes from the shared `derivePaymentTermStatus` (no second rule); `jakartaDay` read once per call; no `await` in a loop over rows (D13) | T9 |
| T11 | be-reads | BE | endpoint | `apps/api/src/modules/application/purchase/payment/payment.controller.ts`, `payment.route.ts` (new); `apps/api/src/modules/application/purchase/purchase.route.ts` (one import and one `.route("/payment", paymentRoute)` line); `apps/api/src/test/purchase/payment/payment.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing` | BR10, BR17, BR18, BR19; A01, H06, S01, S05, S13 | `bun run --cwd apps/api test src/test/purchase/payment/payment.routes.test.ts` fails first. Per read: 401; 403 without `purchase:payment:read`; 403 without any category read; 400 on a bad query and on a forecast `month` before the current month. AC11, AC18, AC19, AC24 (API part), AC25 (API part), AB1, AB6; strict response parse of each read with the shared schema (L034). `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T10 |
| T12 | be-reads | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; security evidence file; ledger row `self-review BE (be-reads)` with the security checklist. No full gate here | T11 |
| T13 | be-reads | BE | hand-off | – | none (hand-off) | – | Codex CODE review of the track `APPROVED` (cap 5); track branch ready; next ARC (T39). BE stops | T12 |
| T14 | be-upload | BE | service | `apps/api/src/modules/application/purchase/po/term-document/term-document.service.ts`, `term-document.utils.ts`, `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts`, `term-document.fixture.ts` | `backend-database`, `backend-testing`, `file-upload` | BR11; S10, S11, D03, D09, D14 | `bun run --cwd apps/api test src/test/purchase/po/term-document/term-document.service.test.ts` fails first. Cases: replay with the same key and the same `request_hash` returns the first document and `replayed: true` and uploads no second S3 object; same key with a changed tuple → 409 `IDEMPOTENCY_CONFLICT`; two parallel uploads with one key store one row (P2002 → replay path); invoice date after the Jakarta today → 422 before S3; the S3 object is deleted on every failure after the upload; `PAYMENT_PROOF` and `OTHER` store no invoice fields; the hash is SHA-256 of the JSON tuple of api.md | T9 |
| T15 | be-upload | BE | endpoint | `apps/api/src/modules/application/purchase/po/term-document/term-document.controller.ts`, `term-document.route.ts`, `apps/api/src/test/purchase/po/term-document/term-document.routes.test.ts` | `backend-endpoint`, `backend-testing` | BR11; H06, S01, S05, S10, S11, A01 | `bun run --cwd apps/api test src/test/purchase/po/term-document/` fails first. 401 without a token; 403 for a token with no `purchase:po:<cat>:document` key (route `requireAnyPerm` of the three document keys); 403 for a token with only `purchase:po:local:document` on an IMPORT PO (the service checks the document key of the PO category); each refused case stores no document row and puts no S3 object (S3 spy not called). AC27 (201; the term loses `Missing Invoice` is proven in T42), AC28, AB5; 422 at `idempotency_key` without it (api.md field table); a replay writes no second activity log row (the controller logs only when `replayed` is false); response body unchanged and strict (L034) | T14 |
| T16 | be-upload | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; security evidence file (upload, replay, S3 cleanup); ledger row `self-review BE (be-upload)` | T15 |
| T17 | be-upload | BE | hand-off | – | none (hand-off) | – | Codex CODE review of the track `APPROVED`; track branch ready; next ARC (T39). BE stops | T16 |
| T18 | be-reminder | BE | migration test, test reset | `apps/api/src/test/migration/purchase-payment.migration.test.ts` (new), `apps/api/src/test/setup.ts` (one `purchaseOrderPaymentReminder.deleteMany` between `:85` and `:100`), `apps/api/src/test/setup.reset.test.ts` | `backend-database`, `backend-testing` | BR11, BR12, BR13; D09, D10, D11, D14 | `bun run --cwd apps/api test:migration` and `bun run --cwd apps/api test src/test/setup.reset.test.ts`. The migration test replays the three T5 files on a scratch schema (pattern `notifications.migration.test.ts:224-243`): old notification and document rows keep every value; each of the four types takes exactly its own source and every other set of 0–4 sources is refused by `notifications_source_check`; the composite FK refuses a reminder of another PO; the reminder offset, remaining, term number, and category CHECKs accept every job value (−7, −3, −1, 0, 1, 8, 15) and refuse 2, −2, and 0 remaining; the document CHECKs of the data.md validity table; the key grant reaches only roles with a `:pay` key and runs twice without a second key. Mutation check (N9) | T9 |
| T19 | be-reminder | BE | lib | `apps/api/src/lib/notification.ts` (`notifyAccountsBatch`, `NotificationSource` gets `{ reminder_id }`), `apps/api/src/test/lib/notification.batch.test.ts` (new) | `backend-database`, `backend-testing` | BR15; A08, D13, D14 | `bun run --cwd apps/api test src/test/lib/notification.batch.test.ts` fails first: one query set for N reminders (no `await` in a loop over rows); recipients hold every key the caller passes; a system position alone is no recipient; `skipDuplicates` keeps one row per account and reminder. `src/lib/` imports no module (A08); `bun run --cwd apps/api check:arch` | T18 |
| T20 | be-reminder | BE | job service | `apps/api/src/modules/application/purchase/payment/reminder/payment-reminder.service.ts` (new), `apps/api/src/test/purchase/payment/reminder/payment-reminder.service.test.ts` (new) | `backend-jobs`, `backend-database`, `backend-testing` | BR12, BR13, BR14, BR15, BR21; D04, D13, D14, J05, S11 | `bun run --cwd apps/api test src/test/purchase/payment/reminder/payment-reminder.service.test.ts` fails first. AC12, AC13, AC14, AC15, AC16, AC21, AC22, AC23, AC29 (snapshot `missing_invoice`), AB3 (two runs in parallel). Candidates `due_date <= today + 7` with keyset pages of 500; offset table of flow.md; one transaction per page with `INSERT … ON CONFLICT DO NOTHING RETURNING` then `notifyAccountsBatch`; a term with remaining 0 gets nothing | T19 |
| T21 | be-reminder | BE | queue, worker | `apps/api/src/modules/application/purchase/payment/reminder/payment-reminder.queue.ts`, `payment-reminder.worker.ts` (new); `apps/api/src/config/queue.ts` (one `PURCHASE_PAYMENT_REMINDER` entry); `apps/api/src/worker.ts` (one `attachWorkerLogging` line and one bootstrap call); `apps/api/src/test/purchase/payment/reminder/payment-reminder.job.test.ts` (new) | `backend-jobs`, `backend-testing` | BR12; J01, J03, J04, J06, J07, J08, J09 | `bun run --cwd apps/api test src/test/purchase/payment/reminder/payment-reminder.job.test.ts` fails first (pattern `item-retention.test.ts`): repeat `0 8 * * *` with `tz` Asia/Jakarta and the fixed jobId; attempts 3 with backoff 60 s; payload `{}` strict; a second run while the Redis lock `purchase-payment-reminder` is held does nothing; the lock is released by compare-and-delete in `finally`; concurrency 1. `bun run --cwd apps/api typecheck` | T20 |
| T22 | be-reminder | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; security evidence file (job payload, lock, recipients); ledger row `self-review BE (be-reminder)` | T21 |
| T23 | be-reminder | BE | hand-off | – | none (hand-off) | – | Codex CODE review of the track `APPROVED`; track branch ready; next ARC (T39). BE stops | T22 |
| T24 | be-notify | BE | service | `apps/api/src/modules/application/me/notification/notification.service.ts` (select, scope filter, `toNotification`), `apps/api/src/test/me/notification/notification.reminder.test.ts` (new), `apps/api/src/test/me/notification/notification.reminder-read.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing` | BR15, BR21; S05, S09 | `bun run --cwd apps/api test src/test/me/notification/` fails first: a reminder row lists with `payment_term_reminder` fields and the message of the shared schema; a token without `purchase:payment:read` neither lists nor counts reminder rows (unread count too); in `notification.reminder-read.routes.test.ts`, `POST /api/app/me/notifications/:slug/read` of the recipient's own reminder row with a token without `purchase:payment:read` answers 404 and `read_at` stays null (the same filter as the list, notification api.md delta), and with the key answers 200; AC17 (API part), AB2, AB4 (list, count, and mark read); old payment, count, and receipt rows unchanged. The test builds reminder rows with Prisma and deletes its own notification and reminder rows in `afterAll` (N6) | T9 |
| T25 | be-notify | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; security evidence file; ledger row `self-review BE (be-notify)` | T24 |
| T26 | be-notify | BE | hand-off | – | none (hand-off) | – | Codex CODE review of the track `APPROVED`; track branch ready; next ARC (T39). BE stops | T25 |
| T27 | fe-page | FE | route, menu, permission scope | `apps/web/src/app/(application)/purchase/payment/index.tsx` (new), `apps/web/src/routeTree.gen.ts`, `apps/web/src/features/purchase/payment/payment-access.ts`, `payment-search.ts` (new), `apps/web/src/components/layout/sidebar.config.ts` (the `Purchase Payment` item only), `apps/web/src/features/rbac/permission/permission-scopes.ts` (one scope row), `apps/web/src/test/purchase/payment/payment-access.test.ts`, `payment-search.test.ts` (new), `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `frontend-route`, `frontend-auth`, `frontend-testing` | BR17; FA01, FD04, FU04; DS-G04 | `bun run --cwd apps/web test:logic src/test/purchase/payment src/test/layout/sidebar.permissions.test.ts src/test/rbac/permission-scopes.test.ts` fails first: menu `Purchase Payment` after `PO Delivery` with `allOf: [PERMISSIONS.purchase.paymentRead]`; AC24 (UI part: menu hidden and the page guard throws `ApiClientError(403)` without the key); search params `tab`, `set`, filters, `month` parse and default as ui.md; the scope row puts `purchase:payment:read` in Purchase. `bun run --cwd apps/web typecheck` | T9 |
| T28 | fe-page | FE | api-client | `apps/web/src/features/purchase/payment/payment.service.ts`, `payment.queries.ts`, `use.payment.ts` (new), `apps/web/src/test/purchase/payment/payment.service.test.ts`, `use.payment.test.tsx` (new) | `frontend-api-client`, `frontend-testing` | BR22, BR23; FA02, FQ01, FT02 | `bun run --cwd apps/web test:logic src/test/purchase/payment` fails first: exact `apiFetch` call list per read; infinite queries with page size 50 and staleTime 30 s; the cards query does not refetch on next page; one `invalidatePurchasePayment` helper invalidates summary, terms, payments, and forecast | T27 |
| T29 | fe-page | FE | UI (cards, filters, tab Termin) | `apps/web/src/features/purchase/payment/payment.labels.ts`, `components/payment-page.tsx`, `payment-cards.tsx`, `payment-filters.tsx`, `payment-terms-tab.tsx` (new), `apps/web/src/test/purchase/payment/payment-terms-tab.test.tsx`, `payment-cards.test.tsx` (new) | `frontend-design`, `frontend-ui`, `frontend-testing` | BR5, BR6, BR18, BR19, BR22, BR23, BR24; FU04, DS-G02, DS-W01, DS-O04 | `bun run --cwd apps/web test:ui src/test/purchase/payment` fails first: AC35 (next page loads without a click; card values do not change; visible `Muat lagi` and the `LoadMoreStatus` states), AC36 (labels "Lewat Jatuh Tempo" and "Invoice Belum Ada", never "Terlambat"), AC25 (UI part: `Catat Pembayaran` hidden without `:pay`), cards render one line per currency plus `Ekuivalen IDR` (BR6); `Catat Pembayaran` loads the PO detail through the `use.po.ts` query hook and opens the existing `RecordPaymentDialog` (FA03, N7) and calls `invalidatePurchasePayment` on save. Each component at 400 lines or less | T28 |
| T30 | fe-page | FE | UI (tabs Riwayat Pembayaran, Monitoring Invoice, Forecast) | `apps/web/src/features/purchase/payment/components/payment-history-tab.tsx`, `payment-invoices-tab.tsx`, `payment-forecast-tab.tsx` (new), `apps/web/src/test/purchase/payment/payment-tabs.test.tsx` (new) | `frontend-ui`, `frontend-testing` | BR7, BR8, BR9, BR23, BR24; DS-G02 | `bun run --cwd apps/web test:ui src/test/purchase/payment/payment-tabs.test.tsx` fails first: forecast row `Lewat Jatuh Tempo` only for the current month, four period columns from the shared period helper, one line per currency; the invoice tab row button `Unggah Invoice` shows only with `:document` of the row category and calls the `onUploadInvoice(row)` prop (the panel mount is T43, N5); history column order of ui.md | T29 |
| T31 | fe-page | FE | UI (bell) | `apps/web/src/features/me/notification/components/notification-bell.tsx`, `notification-list.tsx`, `apps/web/src/test/me/notification/notification-bell.test.tsx` | `frontend-auth`, `frontend-ui`, `frontend-testing` | BR15, BR21; FD04 | `bun run --cwd apps/web test:ui src/test/me/notification` fails first: AC17 (bell shows for `purchase:payment:read` without `purchase:tracking:read`), AC29 (UI part: the row shows `Invoice Belum Ada`), the reminder row click goes to `/purchase/payment?tab=terms&set=open&search=<po_number>`; old types keep their targets | T30 |
| T32 | fe-page | FE | self-review | – | `frontend-security-review` | – | Affected tests and web type check green; security evidence file; ledger row `self-review FE (fe-page)` | T31 |
| T33 | fe-page | FE | hand-off | – | none (hand-off) | – | Codex CODE review of the track `APPROVED`; track branch ready; next ARC (T39). FE stops | T32 |
| T34 | fe-po-docs | FE | api-client, form schema | `apps/web/src/features/purchase/po/po.service.ts` (`uploadTermDocument` only), `apps/web/src/features/purchase/po/term-document-form.schema.ts` (new), `apps/web/src/features/purchase/po/term-document-files.ts` (gets `TERM_DOCUMENT_TYPE_OPTIONS`), `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/term-document-form.schema.test.ts` (new) | `frontend-api-client`, `frontend-forms`, `frontend-testing` | BR11; FF01, FS10 | `bun run --cwd apps/web test:logic src/test/purchase/po` fails first: the multipart body carries `idempotency_key`, and `invoice_number` and `invoice_date` only for `SUPPLIER_INVOICE`; the form schema `.extend()`s the shared request and converts the date before `apiFetch` | T9 |
| T35 | fe-po-docs | FE | UI (side panel) | `apps/web/src/features/purchase/po/components/term-documents/term-document-panel.tsx` (new), `term-document-upload-dialog.tsx` (deleted), `apps/web/src/features/purchase/po/components/po-detail.tsx` (the dialog import and mount only), `apps/web/src/features/purchase/po/components/payment/payment-document-fields.tsx` (import path of the options), `apps/web/src/test/purchase/po/components/term-document-panel.test.tsx` (new) | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | BR11; DS-F04, DS-M07, DS-O04, DS-O05, FS10 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/term-document-panel.test.tsx` fails first: AC27 and AC28 (UI part: 422 at `invoice_number`, `invoice_date`, `file`); invoice fields show only for `Invoice Supplier`; one key per panel open and `Kirim Ulang` keeps it; 409 `IDEMPOTENCY_CONFLICT` toast; "Buang perubahan?" guard through `hooks/use-panel-guard.ts`; props of N5 (`defaultType`, `onUploaded`) | T34 |
| T36 | fe-po-docs | FE | UI (Catat Pembayaran Dokumen step) | `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx` (Dokumen step only; props unchanged, N7), `payment-document-fields.tsx`, `apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx` | `frontend-forms`, `frontend-testing` | BR10, BR11; FS10 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/record-payment-dialog.test.tsx` fails first: invoice number and date fields for `Invoice Supplier`; a payment without a document still saves (BR10); the upload carries the T8 key. `bun run --cwd apps/web typecheck` | T35 |
| T37 | fe-po-docs | FE | self-review | – | `frontend-security-review` | – | Affected tests and web type check green; security evidence file (upload, idempotency key lifecycle); ledger row `self-review FE (fe-po-docs)` | T36 |
| T38 | fe-po-docs | FE | hand-off | – | none (hand-off) | – | Codex CODE review of the track `APPROVED`; track branch ready; next ARC (T39). FE stops | T37 |
| T39 | merge | ARC | merge | – | `feature-execute` | – | Merge each reviewed track SHA into `<branch>` with `git merge --no-ff` in the N10 order. After each merge: `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green and the merged track's affected suites green. A conflict outside N10 stops for the user | T13, T17, T23, T26, T33, T38 |
| T40 | rehearsal | ARC (orchestrator, read-only) | data | `/tmp/purchase-revision/PU5/rehearsal/` (scratch only) | `backend-database` | D10; production-db rule | On a disposable clone of a fresh production dump (never production): count roles and active accounts that hold any `purchase:po:<cat>:pay` (the T5 step 3 reach, L552), notifications per type, active `SUPPLIER_INVOICE` documents, and listed PO with terms; then `migrate deploy` the three T5 migrations on the clone; `migrate status` clean; the counts after match the counts before plus the grants. Record the numbers for the QA report. No write to production or staging | T5 |
| T41 | rehearsal | ARC (orchestrator, read-only) | data | `/tmp/purchase-revision/PU5/rehearsal/` | `backend-database` | D13 | On the T40 clone with the merged code: `EXPLAIN ANALYZE` of the `/summary` and `/terms` queries (default `Terbuka` set, no filter) and of the job candidate page. Record plan and time; a sequential scan on a large table or a time above 1 s becomes a finding for T42 | T39, T40 |
| T42 | integration | BE | integration test | `apps/api/src/test/purchase/payment/payment.integration.test.ts` (new) | `backend-testing` | BR9, BR11, BR15, BR21 | `bun run --cwd apps/api test src/test/purchase/payment/payment.integration.test.ts`: AC27 end to end (upload `SUPPLIER_INVOICE` through the route, then `/terms` shows no `Missing Invoice`); AC29 end to end (job run, then `/api/app/me/notifications` lists the reminder with `missing_invoice: true`); AC17 (API part) with a token without `purchase:tracking:read`. Fixes for T41 findings, if any, go here | T39, T41 |
| T43 | integration | FE | integration UI | `apps/web/src/features/purchase/payment/components/payment-page.tsx` (panel mount only), `apps/web/src/test/purchase/payment/payment-invoice-upload.test.tsx` (new) | `frontend-forms`, `frontend-testing` | BR11, BR22 | `bun run --cwd apps/web test:ui src/test/purchase/payment/payment-invoice-upload.test.tsx` fails first: `Unggah Invoice` opens `TermDocumentPanel` with `Invoice Supplier` preselected and its save calls `invalidatePurchasePayment`. `bun scripts/check-parity.ts --strict` (BE and FE module folders, N8); `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web build` (new route) | T42 |
| T44 | integration | ARC | hand-off | – | none (hand-off) | – | Ledger table `integration` complete; next ARC records (T45) | T43 |
| T45 | records | ARC | docs | `docs/modules/purchase/payment/`, the PU5 delta sections of `docs/modules/notification/` and `docs/modules/purchase/termin-tracking/`, `docs/prd/README.md` (row `qa`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (folder `Purchase / Payment`; the upload request gets `idempotency_key`, `invoice_number`, `invoice_date`) | `module-documentation` | – | Status `implemented` in every PU5 row; links resolve; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review (L655) | T44 |
| T46 | records | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, rehearsal numbers of T40 and T41, next QA (same holder). ARC stops | T45 |
| T47 | qa | QA | black box | `docs/qa/<QA date>-purchase-payment.md` → Black box | `frontend-testing`, `backend-testing` | AC1–AC36, AB1–AB6 | Full gate on the merged branch (`backend-verify`, `frontend-verify`). One BB case per AC and AB with negative, boundary, and permission cases; UI cases run as live browser QA in a visible split pane (claude:haiku subagent, screenshots checked by the main session). Every row PASS | T46 |
| T48 | qa | QA | white box | `docs/qa/<QA date>-purchase-payment.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | BR1–BR24 | One WB row per BR with `path:line` and its test (Notes → Coverage matrix); security evidence files PASS; T40 role and account counts recorded (L552); CODE branch review `APPROVED` | T46 |
| T49 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC and AB has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T47, T48 |
| T50 | qa | QA | hand-off | `docs/qa/<QA date>-purchase-payment.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push, draft PR to `staging`, CI check), end stop to the user. QA stops | T49 |

T5 is the contract lock: one task and one commit for the three migrations, the enum, the shared schemas, and the key (L111).

Notes (only decisions a skill template cannot show):

- N1 — Contract lock content (T5):
  - `schema.prisma`: `NotificationType` gets `PO_PAYMENT_TERM_REMINDER`. New model `PurchaseOrderPaymentReminder`
    (`purchase_order_payment_reminders`, columns and keys of data.md). `Notification` gets `reminder_id`, the composite
    relation `(reminder_id, po_id)` with `Restrict`, `@@unique([account_id, reminder_id])`, `@@index([reminder_id, po_id])`.
    `PurchaseOrder` gets the back relation. `PurchaseOrderPaymentTermDocument` gets `invoice_number`, `invoice_date`,
    `idempotency_key`, `request_hash` (all nullable) and `@@unique([po_id, uploaded_by, idempotency_key])`.
  - Migrations: `20261231050000_purchase_payment_reminder_type` (enum value alone);
    `20261231050100_purchase_payment_reminder` (table, notification column, `notifications_source_check` dropped and re-added
    with the same name and the widened branches of data.md, document columns and CHECKs);
    `20261231050200_purchase_payment_read_key` (data only, grant to roles with any `purchase:po:<cat>:pay`, safe twice).
  - `@erp/shared`: `purchase/payment/payment.schema.ts` (query and response schemas of the five reads, enum
    `PurchasePaymentTermStatus`); `purchase/payment/payment-term-status.ts` (`derivePaymentTermStatus`, `paymentTermFlags`,
    the 7-day window, the four forecast periods of a month); `term-document.schema.ts` (required `idempotency_key` uuid;
    `invoice_number` 1–100 and `invoice_date` required for `SUPPLIER_INVOICE` and refused for the other types; the response stays
    unchanged and strict); `me/notification/notification.schema.ts` (message "Pengingat jatuh tempo pembayaran", optional
    nullable `payment_term_reminder`, the type and source rule); `enums.ts` (`NotificationType`); `permissions.ts`
    (`PERMISSIONS.purchase.paymentRead` = `purchase:payment:read`, group "Purchase Order — Purchase Payment"),
    `permission-dependencies.ts` (`[]`), `permission-levels.ts` (`view`).
- N2 — Migration timestamps and the two phases (O4). The folders sort after the newest migration on `origin/staging` when T5
  runs; at plan time that is `20261230000100_recommendation_approval`. The parallel slices also take slots after it: PU1
  uses `20261230000200` and `20261230000300`, PU4 `20261231040000` (orchestrator, PLAN review r1). PU5 therefore uses
  `20261231050000`, `20261231050100`, and `20261231050200`, so the three branches do not interleave. If `origin/staging`
  has a newer migration than these when T5 starts, shift the three timestamps after it. Phase 1: the executor edits
  `schema.prisma` in two steps (enum value first, then the rest) and stops. The orchestrator runs
  `bunx prisma migrate dev --create-only` once per step against the track dev database, renames the folders, and checks the SQL
  for an unintended `DROP`. Phase 2: the executor writes the CHECKs, the composite FK, the source CHECK re-add, and the grant
  SQL by hand, then runs the T5 Verification. Data-preserving only: no `DROP` of data, no `migrate reset` (production DB is never
  reset). Widened CHECK: `notifications_source_check` (from `20261222090100_qc_receive_notification/migration.sql:22-27`).
  Deploy checks of data.md: every existing notification row has `reminder_id` NULL, so each old branch passes; every existing
  document row has the four new columns NULL, so every new document CHECK passes; T40 proves both on a production clone.
- N3 — Lock callers. The required `idempotency_key` breaks the callers listed in Change brief → Codebase findings. In team mode
  ARC cannot write `apps/api/src/` or `apps/web/src/` (`docs/team.md` → Path ownership). T6 lists each type error; T7 (BE) and
  T8 (FE) fix them on `<branch>` before the fork, so every track starts with green type checks. Any other error the lock shows
  goes into the T6 list and into T7 or T8 by path.
- N4 — No cross-track dependency after the fork. A proof that needs two tracks sits in T42 or T43.
- N5 — Panel interface (T35, used by T43): `TermDocumentPanel({ open, onOpenChange, poSlug, term, index, defaultType?, onUploaded? })`.
  T30 renders `Unggah Invoice` and calls `onUploadInvoice(row)`; T43 mounts the panel in `payment-page.tsx`.
- N6 — Test reset. Only T18 edits `apps/api/src/test/setup.ts`. The be-notify tests (T24) create reminder rows and delete them
  in `afterAll` (notifications first, then reminders), so the be-notify worktree does not need the T18 reset.
- N7 — `use.po.ts` gets no new export (27 test files mock it, L509). `RecordPaymentDialog` props stay
  `{ open, onOpenChange, po, onRefreshResult, onRecorded }`; T36 changes only the Dokumen step.
- N8 — Parity: the backend folder `purchase/payment` maps to the web folder `features/purchase/payment` (L135). The
  `reminder/` subfolder has no route file. T43 runs `check-parity --strict` on the merged branch, where both exist.
- N9 — Mutation check for tests written after the code (T18 migration test): break one CHECK in a scratch copy, see the test
  fail, restore.
- N10 — Merge order (T39): be-reminder (owns `setup.ts`, `worker.ts`, `queue.ts`, `lib/notification.ts`) → be-notify →
  be-upload → be-reads (`purchase.route.ts` line) → fe-po-docs (`po-detail.tsx`, payment dialog) → fe-page (sidebar, bell,
  payment page). The files are disjoint, so the order only keeps the global test reset in place before the suites that create
  reminders. Cross-slice: PU5 and PU1 or PU4 conflict only on the rows of `## Ownership` → Function-level ownership; the branch
  that merges second into `staging` rebases, renumbers its migrations, and re-adds `notifications_source_check` with both
  slices' branches.
- N11 — Coverage: the table in `### Coverage matrix` below lists every AC, AB, and BR with its tasks. QA: T47 runs one BB
  case per AC and AB; T48 writes one WB row per BR.
- N12 — Type checks on a large checkout run with `NODE_OPTIONS=--max-old-space-size=8192` (L067). The commands in the table
  keep the short form; the executor adds the variable when `tsc` runs out of memory.

### Coverage matrix

| Id | Tasks |
|---|---|
| AC1 | T10 |
| AC2, AC3, AC4, AC26 | T5 |
| AC5, AC6, AC7, AC8, AC9, AC10, AC20, AC30, AC31, AC32, AC33, AC34 | T10 |
| AC11, AC18, AC19 | T11 |
| AC12, AC13, AC14, AC15, AC16, AC21, AC22, AC23 | T20 |
| AC17 | T24 (API), T31 (UI), T42 (end to end) |
| AC24 | T11 (API), T27 (UI) |
| AC25 | T11 (API), T29 (UI) |
| AC27 | T15 (API), T35 (panel), T42 (end to end), T43 (invoice tab) |
| AC28 | T15 (API), T35 (panel) |
| AC29 | T20 (snapshot), T31 (UI), T42 (end to end) |
| AC35, AC36 | T29 |
| AB1, AB6 | T11 |
| AB2 | T24 |
| AB4 | T24 (list and count in `notification.reminder.test.ts`; mark read 404 in `notification.reminder-read.routes.test.ts`) |
| AB3 | T20 |
| AB5 | T15 |
| BR1, BR2, BR16 | T10 |
| BR3 | T5, T10 |
| BR4, BR20 | T5 |
| BR5, BR6, BR22 | T10, T29 |
| BR7, BR8 | T10, T30 |
| BR9 | T10, T30, T42 |
| BR10 | T11, T36 |
| BR11 | T5, T14, T15, T18, T35, T36 |
| BR12 | T20, T21 |
| BR13 | T5, T18, T20 |
| BR14 | T20 |
| BR15 | T19, T20, T24, T31 |
| BR17 | T11, T27 |
| BR18, BR19 | T11, T29 |
| BR21 | T20, T24, T31 |
| BR23 | T10, T28, T29 |
| BR24 | T29, T30 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (ARC holder) | `<branch>` | `apps/api/prisma/schema.prisma`, the three T5 migration folders, `packages/shared/src/purchase/payment/`, `packages/shared/src/purchase/po/term-document/term-document.schema.ts` and its test, `packages/shared/src/me/notification/notification.schema.ts` and its test, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permissions.test.ts`, `permission-dependencies.ts`, `permission-levels.ts` | `apps/api/src/`, `apps/web/` |
| basis | claude:sonnet (BE for T7, FE for T8) | `<branch>` | T7: `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts`. T8: the T8 Files cell | `packages/`, `apps/api/prisma/`, every other path |
| be-reads | claude:sonnet (BE) | `<branch>-be-reads` | `apps/api/src/modules/application/purchase/payment/payment.{schema,service,controller,route}.ts`, `apps/api/src/test/purchase/payment/payment.fixture.ts`, `payment.service.test.ts`, `payment.routes.test.ts`; function-level: `purchase.route.ts` (one import and one `.route` line) | `apps/api/src/modules/application/purchase/payment/reminder/`, `apps/api/src/test/purchase/payment/reminder/`, `apps/web/`, `packages/`, `apps/api/prisma/` |
| be-upload | claude:sonnet (BE) | `<branch>-be-upload` | `apps/api/src/modules/application/purchase/po/term-document/`, `apps/api/src/test/purchase/po/term-document/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| be-reminder | claude:sonnet (BE) | `<branch>-be-reminder` | `apps/api/src/modules/application/purchase/payment/reminder/`, `apps/api/src/test/purchase/payment/reminder/`, `apps/api/src/test/migration/purchase-payment.migration.test.ts`, `apps/api/src/test/lib/notification.batch.test.ts`; function-level: `apps/api/src/lib/notification.ts` (`notifyAccountsBatch`, the `NotificationSource` member), `apps/api/src/config/queue.ts` (one entry), `apps/api/src/worker.ts` (two lines), `apps/api/src/test/setup.ts` (one line), `setup.reset.test.ts` (one case) | `apps/api/src/modules/application/purchase/payment/payment.*.ts`, `apps/web/`, `packages/`, `apps/api/prisma/` |
| be-notify | claude:sonnet (BE) | `<branch>-be-notify` | `apps/api/src/modules/application/me/notification/notification.service.ts`, `apps/api/src/test/me/notification/notification.reminder.test.ts`, `notification.reminder-read.routes.test.ts` | `apps/api/src/lib/`, `apps/api/src/test/setup.ts`, `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe-page | claude:sonnet (FE) | `<branch>-fe-page` | `apps/web/src/features/purchase/payment/`, `apps/web/src/app/(application)/purchase/payment/`, `apps/web/src/test/purchase/payment/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/features/me/notification/components/notification-bell.tsx`, `notification-list.tsx`, `apps/web/src/test/me/notification/notification-bell.test.tsx`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts`; function-level: `sidebar.config.ts` (the `Purchase Payment` item), `permission-scopes.ts` (one scope row) | `apps/web/src/features/purchase/po/`, `apps/api/`, `packages/` |
| fe-po-docs | claude:sonnet (FE) | `<branch>-fe-po-docs` | `apps/web/src/features/purchase/po/components/term-documents/`, `apps/web/src/features/purchase/po/term-document-form.schema.ts`, `term-document-files.ts`, `apps/web/src/test/purchase/po/term-document-form.schema.test.ts`, `apps/web/src/test/purchase/po/components/term-document-panel.test.tsx`, `record-payment-dialog.test.tsx`, `apps/web/src/test/purchase/po/po.service.test.ts`; function-level: `po.service.ts` (`uploadTermDocument`), `po-detail.tsx` (dialog import and mount), `record-payment-dialog.tsx` (Dokumen step), `payment-document-fields.tsx` | `apps/web/src/features/purchase/payment/`, `use.po.ts` exports, `apps/api/`, `packages/` |
| merge, records | ARC holder (orchestrator session) | `<branch>` | merge commits; T45 Files cell; the plan ledger | `apps/*/src/`, `packages/` |
| rehearsal | orchestrator (read-only) | disposable production-dump clone | `/tmp/purchase-revision/PU5/rehearsal/` | production and staging databases, the repo |
| integration | claude:sonnet (BE T42, FE T43) | `<branch>` | T42 and T43 Files cells | every other path |
| qa | codex:gpt-6-luna high (QA final reviewer); claude:haiku (live browser QA) | `<branch>` | `docs/qa/<QA date>-purchase-payment.md`, its review records in `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

Function-level ownership of files that other slices also change (cross-slice): `sidebar.config.ts` (fe-page: one item; PU4
also edits the Purchasing group), `permissions.ts` (contract: one key and its group label), `schema.prisma` (contract: the
models of N1), `worker.ts` and `config/queue.ts` (be-reminder: one queue). A text conflict at the staging merge keeps both sides.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-28). Start bundle also accepted: H06 upload break (required `idempotency_key`, web in the same release) and the basis tasks T7, T8 before the fork
- Tier: `Full`
- Transport: `orca` (Orca 1.4.322, Orca chat session)
- Orchestrator: `claude:opus` (the user's session)
- Doc author: `claude:opus`
- Doc reviewer: `codex:gpt-6-luna effort high` (cli `codex exec -s read-only`, `CODEX_HOME=~/.codex`)
- Main executor (contract): `claude:sonnet` (ARC)
- Parallel executors: `be-reads = claude:sonnet; be-upload = claude:sonnet; be-reminder = claude:sonnet; be-notify = claude:sonnet; fe-page = claude:sonnet; fe-po-docs = claude:sonnet` (one per track; basis T7 and T8, integration T42 and T43 also `claude:sonnet`)
- Per-position fields: `SA executor = claude:opus; Contract executor = claude:sonnet; be run shape = four parallel tracks, one worker per track; fe run shape = two parallel tracks, one worker per track; Code reviewer (branch) = codex:gpt-6-luna effort high; QA final reviewer = codex:gpt-6-luna effort high`
- Code reviewer: `codex:gpt-6-luna effort high`
- QA final reviewer: `codex:gpt-6-luna effort high`
- Live browser QA: `claude:haiku` (subagent, visible split pane)
- Review cap: `5` (Full)
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael` (one holder, mikaeladityan.99@gmail.com)
- QA report: `docs/qa/2026-12-28-purchase-payment.md` (Result PASS; QA final review APPROVED r2)
- Contract SHA: `c087ecc6bd` (T5, 2026-12-28)
- Fork SHA (track worktrees start here): `4aedab842e` (T9, 2026-12-28: two-app typecheck green); the six track worktrees branch from the T9 records commit on top of it (docs only)
- Base commit: `6649d73614` (`origin/staging`, merge base of the branch; start bundle 2026-12-28)
- Environment per track (orchestrator O3, 2026-12-28; local Postgres on localhost:5432; one Redis server per slot,
  `--save '' --appendonly no`; dev `REDIS_DB` 15, test 14; the full parallel suite uses the shared test Redis 6380 with its lock):

| Track | Worktree | Development database | Test database | Redis port | API port | Vite port |
|---|---|---|---|---|---|---|
| contract, basis, then integration and QA | `<branch>` (`../ERP-FLAMBOYAN-pu5-payment`) | `flamboyan_pu5pay` | `flamboyan_pu5pay_test` | 6430 | 3150 | 3151 |
| be-reads | `<branch>-be-reads` | `flamboyan_pu5pay_reads` | `flamboyan_pu5pay_reads_test` | 6432 | – | – |
| be-upload | `<branch>-be-upload` | `flamboyan_pu5pay_upload` | `flamboyan_pu5pay_upload_test` | 6434 | – | – |
| be-reminder | `<branch>-be-reminder` | `flamboyan_pu5pay_remind` | `flamboyan_pu5pay_remind_test` | 6436 | – | – |
| be-notify | `<branch>-be-notify` | `flamboyan_pu5pay_notify` | `flamboyan_pu5pay_notify_test` | 6438 | – | – |
| fe-page, fe-po-docs | `<branch>-fe-page`, `<branch>-fe-po-docs` | – (web logic and UI suites only) | – | – | – | – |
- Roster source: user 2026-12-27 (wave 1 roster); user 2026-12-27 reviewer effort change medium → high

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #95
- Phase issues: SA #1125 (closed at the SA hand-off), ARC #1126, BE #1127, FE #1128, QA #1129
- Issues: contract #1130, basis #1131, be-reads #1132, be-upload #1133, be-reminder #1134, be-notify #1135, fe-page #1136,
  fe-po-docs #1137, docs #1138 (T1–T3, T39–T46), qa #1139 (T47–T50)
- Branch cleanup: ask after merge (`POLICY.md`, auto-delete off); the question lists the track branches
  (`<branch>-be-reads`, `-be-upload`, `-be-reminder`, `-be-notify`, `-fe-page`, `-fe-po-docs`) and, on its own line, `<branch>`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. When two track branches carry ledger rows, each track uses its own ledger
table under this heading (L479).

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus (SA holder Mikael) | `1c60ac8470` → `f03d9dd81d` | README → Self-review Part A | – | Every user answer appears in the docs (Q1–Q11 map to BR and AC rows; A1–A4 accepted at Ready; D1–D5 change no BR or AC). No business rule or term invented; design-level choices are D1–D5; new UI terms come from request §17, §20.1, and BR24. Each AC can be tested or checked as a QA black-box case. Every screen has its Screen flow entry and Elements table, and no Permission matrix cell is empty. ui.md has the Screen design decisions table before the first Elements table (L326). BR5 and BR6 reach the cards through AC5 and AC6, BR24 reaches tab `Termin` through AC36 |
| self-review ARC | – | claude:opus (ARC holder Mikael) | `153aefd7b9` → plan commit | `feature-plan` checklist; `references/plan-checks.md` greps | – | Contract lock first, no `apps/api/src/` path in it, Verification includes the app type checks. Every task has Owner, Layer, Files, REQUIRED SKILL, Rules, Verification, Depends. Ownership rows are disjoint; shared files have function-level rows and the N10 merge order. Greps: upload callers (L568, L121) → T7, T8; NotificationType narrowings (L115) → none break; constraint-name lists (L148) → unchanged name; `_count` on `PurchaseOrder` (L501) → none; mocks of `use.po` (L509) → no new export; exact menu list → T27. Every AC, AB, and BR maps to a task (N11). Every endpoint has a consumer: the five reads → T28; the upload → T34, T35, T36; the job → `notifyAccountsBatch` → T24 |
| review-DESIGN | – | codex:gpt-6-luna high | `57675223ed` → `f03d9dd81d` | `codex exec -s read-only` r1 (4 slices) + r2 delta | 0 | APPROVED r2; records `f57c020c82`, `153aefd7b9` |
| review-PLAN | – | codex:gpt-6-luna high | `36be24134a` → `17f30e541b` | `codex exec -s read-only` r1 (4 slices) + r2 delta | 0 | r1 REVISE (S1-F1 stale PU4 note, S2-F1 T15 401/403, S3-F1 T24 mark-read; migrations moved to 20261231050000+), fixed `17f30e541b`; APPROVED r2; records `9604c7690d`, `d45984e89b` |
| approval | – | claude:opus (orchestrator) | `575b732aee` → this commit | start bundle (user 2026-12-28); `bun scripts/base-branch.ts --fetch --require`; `bun run check:workflow` | 0 | Design and plan approved, mode 1, H06 accepted, basis before fork accepted; Base commit `6649d73614` |
| readiness | – | claude:sonnet (Orca probe, dispatch ctx_ff107b97238e) | `6649d73614` → `697e2c0e2a` (throwaway branch, removed) | file, `bun --version`, `git status`, `pg_isready`, `redis-cli ping`, two commits | 0 | O3 smoke pass 2026-12-28 (shared with PU4); slots created: 10 databases, Redis 6430–6438 |
| launch | T5 phase A | claude:sonnet (Orca dispatch ctx_d4f52a3a1efe) | `93e16b5721` → – | schema.prisma only | 0 | contract lock phase A (O4); checkpoint |
| migrate diff | T5 | claude:opus (orchestrator) | – | `prisma migrate diff --from-config-datasource --to-schema` on `flamboyan_pu5pay`; split: `ALTER TYPE ... ADD VALUE` → `20261231050000`, the rest → `20261231050100` | 0 | generated SQL held 5 drift `DROP INDEX`; phase B removed them |
| contract | T5 | claude:sonnet (Orca dispatch ctx_ebbd25fd45a3) | `981ba7399f` → `c087ecc6bd` | migrate deploy/status (dev, test), generate, `test:migration`, shared tests and gate, `check:parity`, two-app typecheck | 0 | test:migration 1536 pass; shared gate 3483 pass; type errors only in the N3 callers. No request_hash length CHECK (data.md:152 names only the pair CHECK; the column is VarChar(64)). Rule break: one heredoc append in `permissions.test.ts` (content checked by the orchestrator: one test of the key group, prerequisites, level). Orchestrator check: checksums of the three migrations = `shasum -a 256` on both DBs; only DROP is `notifications_source_check` drop-and-add |
| hand-off | T6 | claude:opus (orchestrator, ARC) | `c087ecc6bd` | contract SHA to BE (T7) then FE (T8); N3 callers | – | T40 (production dump rehearsal) runs later, before T45 |
| launch | T7, T8 | claude:sonnet (Orca dispatch ctx_f805882b0ec0) | `b5e1a8dcdc` → `2963c619a6` | basis checks (two-app typecheck, term-document scope, web gate, test:ui po, verify-greps) | 0 | T7 `f8d22799f2` (service tests send `idempotency_key`), T8 `2963c619a6` (one key per payment dialog open). Open: `term-document.routes.test.ts` 2 tests 422 → be-upload T15 owns the fix |
| deviation | basis | claude:sonnet (Orca dispatch ctx_f805882b0ec0) | `2963c619a6` → `4aedab842e` | `bun run --cwd apps/web gate`; `bunx turbo run typecheck` | 0 | The `purchase:payment:read` key made the web gate red (`permission-scopes.test.ts`). The one scope row of `permission-scopes.ts` moves from fe-page T27 to basis (orchestrator decision); 47/47 scope tests, web gate 7795 pass. Orchestrator rerun: `test:logic src/test/rbac` 242 pass |
| fork | T9 | claude:opus (orchestrator, ARC) | `4aedab842e` | `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | Fork SHA `4aedab842e`; hand-off to be-reads, be-upload, be-reminder, be-notify, fe-page, fe-po-docs |
| launch | T10, T14, T18, T24, T27, T34 | claude:sonnet (Orca dispatches be-reads ctx_755999557ddd, be-upload ctx_1c74d623bbc0, be-reminder ctx_a6e76dd1c477, be-notify ctx_042119fa20d2, fe-page ctx_5c06275cd81c, fe-po-docs ctx_e5fb40a3ca7e) | `207bbd2262` → – | six track worktrees from the T9 records commit; slots of Environment per track | – | be-upload owns the two 422 cases of `term-document.routes.test.ts` (T15); fe-page skips the scope row (basis) |
| task | T34 | claude:sonnet (Orca dispatch ctx_e5fb40a3ca7e) | `207bbd2262` → `ec63fa97e1` | web gate (631 files, 7810 tests), verify-greps, check:parity | 0 | `uploadTermDocument` sends `idempotency_key` and the invoice fields (SUPPLIER_INVOICE only); form schema; `TERM_DOCUMENT_TYPE_OPTIONS` moved to `term-document-files.ts`. No test removed. Orchestrator rerun: `po.service` + `term-document-form.schema` 52 pass |
| launch | T35 | claude:sonnet (Orca dispatch ctx_30c85fd5bb49, follow-up) | `ec63fa97e1` → – | fe-po-docs | – | – |
| task | T24, T25, T26 | claude:sonnet (Orca dispatch ctx_042119fa20d2) | `207bbd2262` → `3389e0a69d` | `test src/test/me/notification/`, API gate, check:parity | 0 | T24 `614ed5c32d` (reminder rows need `purchase:payment:read` in list, count, mark read; `payment_term_reminder` projection), T25 `3389e0a69d` security evidence PASS, no findings; T26 hand-off. No test removed. Orchestrator rerun: `src/test/me/notification/` 44 pass |
| review-CODE | r1 be-notify | codex:gpt-6-luna high | `3389e0a69d` | `codex exec -s read-only` (one slice, 4 files) | APPROVED, 0 high/medium | `docs/reviews/2026-12-28-purchase-payment-code-be-notify-r1.md` |
| task | T27 | claude:sonnet (Orca dispatch ctx_5c06275cd81c) | `207bbd2262` → `362bbf2b0b` | web gate (7820), typecheck, verify-greps, check:parity (0 error, 2 orphan warn) | 0 | Route with placeholder (T29 replaces), access guard, search parser, menu after PO Delivery, routeTree. Scope row from basis; one scope test added. Sidebar exact list extended, no test removed. Orchestrator rerun: 148 pass |
| task | T10 | claude:sonnet (Orca dispatch ctx_755999557ddd) | `207bbd2262` → `60568de76b` | API gate, parity, `payment.service.test.ts` 32 | 0 | Read service, re-export, fixture. A3 (cancelled PO not listed) holds by the status allowlist; the database refuses payments on a cancelled PO, so the with-payments variant cannot be seeded (accepted). Rule break: sed used three times (content covered by the tests). Orchestrator rerun: 32 pass |
| task | T35 | claude:sonnet (Orca dispatch ctx_30c85fd5bb49) | `ec63fa97e1` → `86c842708d` | web gate (7810), test:ui components (851), verify-greps, parity | 0 | `TermDocumentPanel` side panel replaces the upload dialog (deleted per the T35 Files cell; it had no test file). No test removed. Orchestrator rerun: panel test 8 pass. Visual evidence → live QA |
| task | T18 | claude:sonnet (Orca dispatch ctx_a6e76dd1c477) | `207bbd2262` → `b8f16a34f3` | own migration test 17, `setup.reset.test.ts` 17, parity | 0 | Migration test of the three T5 files (N9 mutation check 3/3), reminder reset. API gate and full `test:migration` not run under host memory pressure: gate moves to the T19 launch, full suites to O7 |
| task | T28 | claude:sonnet (Orca dispatch ctx_50c989bb977b) | `362bbf2b0b` → `b74d2971aa` | web gate (7833), typecheck, verify-greps, parity | 0 | Five reads, queries (page 50, 30 s), hooks with skipToken. Orchestrator rerun: `src/test/purchase/payment` 33 pass |
| task | T14 | claude:sonnet (Orca dispatch ctx_1c74d623bbc0) | `207bbd2262` → `94ae9b7963` | service test 24/24, parity | 0 | Idempotent upload (key per PO and uploader, SHA-256 request hash, 409 conflict, P2002 replay), BR11 and Jakarta today before S3, S3 cleanup on failure. API typecheck red only at `term-document.controller.ts:29` (T15). No test removed |
| task | T36 | claude:sonnet (Orca dispatch ctx_beceb17dea48) | `86c842708d` → T36 head | web gate (7810, FL1 timeout once under load), test:ui components 856, verify-greps, parity | 0 | Invoice number and date in the Dokumen step for Invoice Supplier (BR11), save without file (BR10), upload with the T8 key |
| launch | T15, T19, T29, T37–T38 | claude:sonnet (Orca dispatches be-upload ctx_43c68601694e, be-reminder ctx_996a3680ce5b, fe-page ctx_12a925cc13f1, fe-po-docs ctx_cbfa864d2d18) | – | continuations | – | be-reminder runs the API gate in T19 |
| task | T11 | claude:sonnet (Orca dispatch ctx_ae0b0172b4a8) | `60568de76b` → `e5a83e7e2e` | API gate, web typecheck, parity, route test 28 | 0 | Five reads with `requirePerm(paymentRead)` + `requireAnyPerm(category reads)` + `validate(query, 400)`, mount `/payment`. Orchestrator rerun: route test 28 pass (a first run under load had one hook error) |
| task | T19 | claude:sonnet (Orca dispatch ctx_996a3680ce5b) | `b8f16a34f3` → `288f8ac574` | batch + notification tests 8, API gate (arch 131), parity | 0 | `notifyAccountsBatch` and the reminder `NotificationSource` member. No test removed |
| task | T29 | claude:sonnet (Orca dispatch ctx_12a925cc13f1) | `b74d2971aa` → `dae1b1a8a1` | web gate (7833), test:ui payment 35, verify-greps, parity | 0 | Page, cards, filters, tab Termin, Catat Pembayaran; index.tsx placeholder swapped (T27 file, accepted) |
| task | T15 | claude:sonnet (Orca dispatch ctx_43c68601694e) | `94ae9b7963` → `b67a285335` | term-document dir 42, typecheck, parity; gate arch timeout under load, file rerun 2/2 | 0 | Controller reads the key and invoice fields, logs only when not replayed; the 2 old 422 route tests pass by sending the key (not weakened); 6 new route tests. Missing key = 422 at the field (api.md) |
| security | T37 | claude:sonnet (Orca dispatch ctx_cbfa864d2d18) | T36 head → `9a9692396c` | gate, test:ui 44, verify-greps, parity | 0 | Two should-fix FS10 findings (upload key kept after an edit in the payment dialog and the term document panel), one nit. Accepted; fix dispatch ctx_a3c35893690e |
| launch | T12–T13, T16–T17, T20, T30 | claude:sonnet (Orca dispatches be-reads ctx_01a71907f991, be-upload ctx_3a77284dde2a, be-reminder ctx_8fdcb7847fd4, fe-page ctx_8b0fbcfd856f) | – | continuations with security rows | – | – |
| fix | T37 | claude:sonnet (Orca dispatch ctx_a3c35893690e) | `9a9692396c` → `b4935b925d` | web gate (7810), test:ui components 858, verify-greps, check:security PASS (53 files) | 0 | `usePayloadIdempotencyKey`: a new key when the payload changes, the same key on resend (F1, F2); F3 nit accepted. Evidence Status PASS |
| review-CODE | r1 fe-po-docs | codex:gpt-6-luna high | `b4935b925d` | two slices, diff `207bbd2262..b4935b925d` (13 files) | REVISE, 1 medium open (key ignores file contents) | `docs/reviews/2026-12-28-purchase-payment-code-fe-po-docs-r1.md`; fix ctx_6f7b23d023c1 |
| task | T30 | claude:sonnet (Orca dispatch ctx_8b0fbcfd856f) | `dae1b1a8a1` → `9b74d99b36` | web gate (7833), typecheck, test:ui payment 61, verify-greps, parity | 0 | Tabs Riwayat Pembayaran, Monitoring Invoice, Forecast; small edits inside the fe-page folder (page mount, exports, labels); Forecast month picker = Select of 12 months (MonthPicker has no lower bound). Orchestrator rerun: 61 pass. T31 launched (ctx_fb33abaa75b4) |
| security | T12 | claude:sonnet (Orca dispatch ctx_01a71907f991) | `e5a83e7e2e` → `abf997de4d` | API typecheck, service 32, routes 28, parity | 0 | Evidence PASS with 3 lows (no row cap in loadListedPo, one bind per PO in IN lists, no out-of-scope supplier_slug test); all three to be fixed with the CODE r1 batch. CODE r1 launched (one slice, 9 files) |
| review-CODE | r1 be-reads | codex:gpt-6-luna high | `abf997de4d` | one slice, diff `207bbd2262..abf997de4d` (9 files) | APPROVED (low only: 3 lows) | `docs/reviews/2026-12-28-purchase-payment-code-be-reads-r1.md`; low fix dispatched, no new round |
| fix | CODE r1 | claude:sonnet (Orca dispatch ctx_6f7b23d023c1) | `b4935b925d` → `dd120221e9` | web gate (7813), test:ui components 858, verify-greps, check:security PASS (54 files) | 0 | Upload payload id by File object identity (WeakMap), new test; evidence Re-review updated, Status PASS. CODE r2 delta launched |
| task | T31 | claude:sonnet (Orca dispatch ctx_fb33abaa75b4) | `9b74d99b36` → `a28d609bc7` | test:ui notification+topbar 44, web gate 7833, typecheck, verify-greps, parity | 0 | Bell for payment read, reminder row (stage, PO, term, date, remaining, Invoice Belum Ada) linking to the Termin tab. Orchestrator rerun: bell test 39 pass. T32+T33 launched |
| review-CODE | r2 fe-po-docs (delta) | codex:gpt-6-luna high | `dd120221e9` | delta `b4935b925d..dd120221e9` | APPROVED, 0 findings | `docs/reviews/2026-12-28-purchase-payment-code-fe-po-docs-r2.md`. T38: track fe-po-docs settled, next ARC (T39) |
| task | T20 | claude:sonnet (Orca dispatch ctx_8fdcb7847fd4) | `288f8ac574` → `a7bb4e90c3` | service test 16, conventions, arch 131, tsc, parity (gate in three parts: host memory) | 0 | Daily reminder job service, keyset pages of 500, INSERT ON CONFLICT DO NOTHING per page, notifyAccountsBatch. Orchestrator rerun 16 pass; no test removed. T21+T22 dispatched |
| task | T16 | claude:sonnet (Orca dispatch ctx_3a77284dde2a) | `b67a285335` → `6a6bd9ebd7` | term-document tests 42, typecheck, parity, arch 131 | 2 low (F1 invoice date not checked in service; F2 replay after delete) | Evidence Status OPEN. Both accepted: F1 fix; F2 documented rule (api.md, `29c303ae59` on the feature branch) plus a test |
| fix | be-upload F1/F2 | claude:sonnet (Orca dispatch ctx_3626c5df59ed) | `6a6bd9ebd7` → `6b4a699052` | service 26, routes 11, check:security PASS with base 207bbd2262 | 0 | `190fce4aa0` calendar-day check + F2 test (first row with deleted_at, one S3 put). Orchestrator rerun 26 pass. Default-base check:security wants FE evidence for the basis apps/web files: covered by the basis evidence at O7. CODE r1 launched (2 slices) |
| task | T32+T33 | claude:sonnet (Orca dispatch ctx_e88e215ebdd3) | `a28d609bc7` → `0865912d04` | check:security PASS (72 files), gate, test:ui, verify-greps, parity at T31 | 1 low open (payment cache keys without identity scope, L186) | Evidence `docs/reviews/2026-12-28-purchase-payment-fe-page-security.md`. CODE r1 launched (3 slices) with the low named |
| fix | be-reads CODE r1 lows + T13 | claude:sonnet (Orca dispatch ctx_18ce3c7f78e7) | `abf997de4d` → `3d9aac2216` | payment tests 64, gate, parity, check:security PASS (base 207bbd2262) | 0 | `578696e00e`: relation filter instead of per-PO bind list, page-only invoice documents, constant query count, supplier scope route test. Orchestrator rerun 64 pass; no test removed. Lows only, no new round. Track be-reads settled (T13), next ARC (T39) |
| review-CODE | r1 be-upload | codex:gpt-6-luna high | `6b4a699052` | two slices, diff `207bbd2262..6b4a699052` (6 files) | APPROVED, 0 high/medium (1 low: plan T15 said 400, code and api.md 422) | `docs/reviews/2026-12-28-purchase-payment-code-be-upload-r1.md`; plan text corrected, no code change. T17: track be-upload settled, next ARC (T39) |
| review-CODE | r1 fe-page | codex:gpt-6-luna high | `0865912d04` | three slices, diff `207bbd2262..0865912d04` (29 files) | APPROVED, 0 high/medium (1 low in all slices: payment cache not removed on identity change) | `docs/reviews/2026-12-28-purchase-payment-code-fe-page-r1.md`; low fix dispatched to ctx_e88e215ebdd3, no new round |
| fix | fe-page CODE r1 low | claude:sonnet (Orca dispatch ctx_423235e60eca) | `0865912d04` → `ddcffb7324` | remove-personal-caches + auth.cross-tab 11, typecheck, arch 5, check:security PASS (31 files) | 0 | `55bfb20b38`: purchasePaymentKeys.all removed with the personal caches (RED then GREEN). Orchestrator rerun 2 pass; no test removed. T33: track fe-page settled, next ARC (T39) |
| task | T21+T22 | claude:sonnet (Orca dispatch ctx_607959c56c77) | `a7bb4e90c3` → `1ae233a8ab` | job test 10, conventions, arch 131, tsc, parity, check:security PASS (base 207bbd2262) | 1 low (candidate window read repeats per page) | `142669e228` queue + worker + QUEUES + worker.ts. Orchestrator rerun job test 10 pass; no test removed. Low accepted: fix dispatched (keyset + candidate-PO filter in the CTE), then CODE review |
| fix | be-reminder low | claude:sonnet (Orca dispatch ctx_0fc10485a01d) | `1ae233a8ab` → `1dd74b60b8` | service 17, job 10, conventions, typecheck, check:security PASS | 0 | `94a4a00843`: CTE pruned by keyset and candidate PO; new paid-first-term case. Orchestrator rerun 17 pass; no test removed. CODE r1 launched (2 slices) |
| review-CODE | r1 be-reminder | codex:gpt-6-luna high | `1dd74b60b8` | two slices, diff `207bbd2262..1dd74b60b8` (13 files) | APPROVED, 0 findings | `docs/reviews/2026-12-28-purchase-payment-code-be-reminder-r1.md`. T23: track be-reminder settled, next ARC (T39). All PU5 tracks settled |
| merge | T39 | orchestrator (ARC) | `c9815862af` → `78e105c1b8` | `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green once after the six merges (host memory; files disjoint) | 0 conflicts | N10 order: be-reminder 1dd74b60b8, be-notify 3389e0a69d, be-upload 6b4a699052, be-reads 3d9aac2216, fe-po-docs dd120221e9, fe-page ddcffb7324. The affected suites wait for the shared-Postgres pause (HRIS); they run in the O7 baseline |
| task | T42 | claude:sonnet (Orca dispatch ctx_1c8123e5b6d1) | `0c8ffa101e` → `15c522f96c` | integration test 7 pass on a separate slot (flamboyan_pu5pay_reads_test, REDIS_DB 12) while the O7 suite holds the feature slot | 0 | AC27, AC29, AC17 end to end; no cross-track finding. Orchestrator rerun 7 pass (same slot). Worker ended without worker_done; stopped by the orchestrator after the check. T43 runs in the fe-page worktree, fast-forwarded to 15c522f96c (ctx_845f815693e7) |
| task | T43 | claude:sonnet (Orca dispatch ctx_845f815693e7) | `15c522f96c` → `66513884f2` (fe-page worktree) | payment-invoice-upload RED 2 → GREEN 3, web gate (7851 logic tests), parity strict 0 | 0 | Unggah Invoice opens TermDocumentPanel with Invoice Supplier preselected; save calls invalidatePurchasePayment. Orchestrator rerun 3 pass. Merged into the feature branch with --no-ff. T44: integration table complete; next T45 records |
| docs | T45 records | claude:sonnet (Orca dispatch ctx_f7749ec96151) + orchestrator (PRD row) | `d854dfe081` → PRD commit | postman:validate exit 0; diff only T45 paths | 0 | `e7dbb84642`: PU5 docs implemented (payment, notification and termin-tracking deltas), Postman folder Purchase / Payment (5 reads + upload with idempotency_key, invoice_number, invoice_date). PRD PU5 row qa, Next QA (orchestrator). T46 waits for the T40/T41 rehearsal numbers (fresh production dump, user SSH) |
| review-CODE | r1 whole branch | codex:gpt-6-luna high | `594a474dc2` | diff `dd81b1b4e2..594a474dc2`, 55 production files in 4 narrow cross-track slices | APPROVED (1 low, FD01) | `docs/reviews/2026-12-28-purchase-payment-code-branch-r1.md` |
| fix | branch review low FD01 | claude:sonnet (Orca dispatch ctx_6e5ec97b412f) | `594a474dc2` → `f006c9f720` | shared gate 3483, web gate 7851, test:ui 1264, parity 0 | 0 | Base schema exported from @erp/shared; web form extends it. Orchestrator rerun shared purchase 591, web purchase/po 1057 pass. One piped gate run (L166) rerun unpiped |
| verify | O7 fix test | claude:opus-5-5 (orchestrator) | `5913f2f0d6` | `transfer.item-invariants.test.ts` | 0 | 4 pass: `bootstrapPurchasePaymentReminder` is an unrelated repeatable job of the transfer invariant |
| rehearsal | T40 | claude:opus-5-5 (orchestrator, ARC) | `5913f2f0d6` code | fresh read-only `pg_dump -Fc` of production (2026-12-28 05:20, server `268bfcd03`) → clones restored as the Prisma user; 17 renamed QC folders reconciled by checksum on the clone only (L657); `migrate deploy` twice; `migrate status` | 0 | all three: deploy exit 0, second deploy adds nothing, status up to date. Roles with a category `pay` key 5/1/2 (mandalika/flamboyan/performance); `purchase:payment:read` 0 → 5/1/2 (the grant); active accounts in those roles 9/1/4 (L552); notifications 0/0/0; active term documents mandalika `PAYMENT_PROOF` 3; POs with terms 124/0/0; terms UNPAID 142, PAID 104 on mandalika. Every other count unchanged |
| rehearsal | T41 | claude:opus-5-5 (orchestrator, ARC) | `5913f2f0d6` code | mandalika clone, `auto_explain` with `log_analyze`, default filters, day 2026-12-28 | 0 | `getSummary` 111 ms, `listTerms` 10 ms, `runPaymentReminders` 138 ms; slowest statement 23.3 ms; seq scans only on small tables (POs 162, terms 246, payments 104); no finding for T42. Release-day fact for the QA report: the first job run writes 115 reminder events and 791 bell rows on mandalika (one account up to 115, BR12 weekly overdue stage + BR14). Numbers: `/tmp/purchase-revision/PU5/rehearsal/rehearsal.md` |
| hand-off | T46 | claude:opus-5-5 (orchestrator, ARC) | `009317d59e` | records `e7dbb84642`, rehearsal T40/T41 `7e04cb3414`, staging merged `009317d59e` | 0 | ARC stops. Rehearsal: deploy clean on all three production clones; `purchase:payment:read` granted to 5/1/2 roles (9/1/4 active accounts); summary 111 ms, terms 10 ms, job 138 ms; first job run 115 events, 791 bell rows on mandalika. Next: QA (Mikael, same holder): T47–T50. Open items: none |
| fix | QA Q1 (low, test gap AC26) | claude:sonnet (Orca dispatch ctx_4f2014620880) | `0a83ade9fb` → `4f53cbcf3e`, merged `7b29cabf62` | payment.service.test.ts 35 pass (orchestrator rerun 35 pass), RED by a changed expected number, API typecheck | 0 | One AC26 test asserts term 3 remaining 20.000.000. The worker piped its first passing run (L110), then reran unpiped |
| verify | O7 baseline | claude:opus-5-5 (orchestrator, QA) | `009317d59e` (Q1 test-only merge `7b29cabf62` landed during the run; its file rerun 35 pass) | check:bun, api gate, shared gate, api test:serial, test:migration, parity --strict, web gate, web test:ui, web build, check:security | 0 | all exit 0: test:serial 14772 pass 0 fail (2321 s); test:migration 1553 pass; web gate 7851 logic + 13 arch; test:ui 7416; check:security PASS (128 files, 2 scopes). Matches every evidence file Re-review line (no change after the reviews) |
| qa | live browser run (T47 part) | claude:haiku (subagent, Orca split pane `e9daeffb`) | `90f71e6cf5` code | web :3151, API :3150 on a local clone of the mandalika production dump (QA passwords and 105 QA item mappings on the clone only) | 1 (Q2) | Steps 1–10 PASS after a setup fix (VITE_API_URL="" for the proxy; own refresh cookie name). Two Haiku FAILs were brief errors (Import read key on the second role; currencies in one cell per ui.md). Step 5 first failed on an old-line PO → finding Q2. Orchestrator checked screenshots 03 and 11 |
| fix | QA Q2 (medium) | claude:sonnet (Orca dispatch ctx_872f299f7607) | `90f71e6cf5` → `618c30eb39`, `06c27f3e18`, merged `fb44c8d54c` | payment folder 105 pass (orchestrator rerun 105), RED first for 6 new tests, API typecheck, check:conventions, check:security PASS; live API: old-line PO 0 rows, total 198 = item-PO terms | 0 | `ITEM_PO_ONLY_WHERE` (po-qc-items BR3) in listedPoWhere, listSuppliers, and the job CTE; payment BR1 names the rule (SA delta). Rule breaks: test block appended with a heredoc, two piped runs (L110); content checked |
| review-CODE | r2 whole branch (delta) | codex:gpt-6-luna high | `769de64a1d` | diff `594a474dc2..769de64a1d -- apps packages`, 8 files (FD01, Q1, Q2) | APPROVED (0) | `docs/reviews/2026-12-28-purchase-payment-code-branch-r2.md` |
| self-review BE | T12, T16, T22, T25 | claude:opus-5-5 (BE holder Mikael, orchestrator) | be-reads `06c27f3e18`, be-upload `6b4a699052`, be-reminder `06c27f3e18`, be-notify `3389e0a69d` | per track: affected tests and API type check green (track `task` and `security` rows above); evidence files `docs/reviews/2026-12-28-purchase-payment-be-{reads,upload,reminder,notify}-security.md`, each `Status: PASS`, 0 high or medium open; lows fixed or closed with a test | 0 | BE self-review done; CODE review r1 + r2 APPROVED |
| self-review FE | T32, T37 | claude:opus-5-5 (FE holder Mikael, orchestrator) | fe-page `ddcffb7324`, fe-po-docs `dd120221e9` | per track: affected tests and web type check green (track rows above); evidence files `docs/reviews/2026-12-28-purchase-payment-fe-{page,po-docs}-security.md`, each `Status: PASS`, 0 high or medium open; fe-po-docs F3 accepted (wording only) | 0 | FE self-review done; CODE review r1 + r2 APPROVED |
| self-review QA | T49 | claude:opus-5-5 (QA holder Mikael, orchestrator) | `3fb814bca9` | QA report `docs/qa/2026-12-28-purchase-payment.md`: 66 README ids (36 AC, 6 AB, 24 BR) checked by script, each named in the report; 63 BB rows, 30 WB rows, all PASS; Q1 (low) and Q2 (medium) fixed with a status; no secret in the evidence | 0 | next: QA final review round |
| review-QA | r1 QA final | codex:gpt-6-luna high | `606ab87e0c` | QA report + records; 3 narrow slices | REVISE (2 medium, 3 low) | `docs/reviews/2026-12-28-purchase-payment-qa-final-r1.md` |
| fix | QA final r1 s1-F1, s1-F2 | claude:sonnet (Orca dispatch ctx_65917856046f) | `606ab87e0c` → `fe23f745fc`, merged `556a4ec351` | AC2 and AC3 tests added; mutation 15→16 and 7→6 fails both, restored; orchestrator rerun `payment.service.test.ts` 42 pass; no test removed | 0 | test only |
| qa | QA final r1 report fixes | claude:opus-5-5 (QA holder, orchestrator; citation refresh by a subagent) | `4ae7ec8bf4` | BB2, BB3, BB20, BB63 and every WB and BB citation refreshed to `556a4ec351`; script check: every `file:line` exists, every cited test title on its line | 0 | next: QA final r2 |
| review-QA | r2 QA final (delta) | codex:gpt-6-luna high | `03bb5548f0` | delta `606ab87e0c..03bb5548f0` | APPROVED (0) | `docs/reviews/2026-12-28-purchase-payment-qa-final-r2.md` |
| self-review QA | T49 (update) | claude:opus-5-5 (QA holder Mikael, orchestrator) | `03bb5548f0` | QA final review APPROVED in round 2; every finding has a status | 0 | T49 done |
| verify | final (branch-finish §2) | claude:opus-5-5 (orchestrator, QA) | `c5f5d1166c` | after the O7 baseline only API files changed (Q2 filter, payment tests): check:bun 0, api gate 0, payment folder + transfer invariants tests 0, parity --strict 0, check:security PASS | 0 | web and shared scope keep the O7 baseline (no change since `009317d59e`) |
| merge | base `origin/staging` (#1168) | claude:opus-5-5 (orchestrator, ARC) | `c5f5d1166c` → `bc54ac9e19` | `git merge --no-ff origin/staging`; overlap only the Postman collection and `docs/prd/README.md` (auto-merged); no new migration; postman:validate ok, API typecheck 0, web `typecheck:heap` 0, parity 0 error, check:security PASS (133 files), lessons check ok, check:workflow 0 error | 0 | final head for the PR |
| lessons | close-out | claude:opus-5-5 (orchestrator) | `bc54ac9e19` | L669 (restore clones as the Prisma user: T40/T41 rehearsal retry), L670 (narrow Codex slices), L671 (new PO reads skip old `rm_id` lines: QA Q2); QA web env covered by L053/L453 (no new lesson); worker heredoc and sed breaks: no lesson (content checked) | 0 | `lessons.ts check` ok |
