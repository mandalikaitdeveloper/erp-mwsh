# QA: termin-tracking S4 — minimal notification bell

Date: 2026-12-12 · Branch: `feature/purchase-termin-tracking-s4` · Plan: [2026-12-11-termin-tracking-s4](../plans/2026-12-11-termin-tracking-s4.md)
Modules: [notification](../modules/notification/README.md), [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md)
Head commit: `7dc4d79e5` (final code; later commits add records only) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA), 2026-12-12

## Environment

- Automated black box: API route and service tests through `app.request` on real PostgreSQL and Redis
  (`flamboyan_ptt2_s4*_test`, Redis 6384 and the parallel test Redis 6380), `@erp/shared` contract tests, and jsdom UI tests (Vitest).
  `T/` = `apps/api/src/test/`, `S/` = `packages/shared/src/`, `W/` = `apps/web/src/test/`.
- Live browser QA: web `http://localhost:3133` and API `:3123` from the slice worktree; database `flamboyan_ptt2_s4_qa` (a clone of
  the development database plus the S4 migration). In that clone only, the role "Staff Purchase EXIM" got `purchase:tracking:write`
  and `purchase:tracking:read` (no development account holds them, see Findings Q1), and three accounts got a QA-only password that
  lives outside the repo. Accounts: payer P1 = a Staff Purchase EXIM account; recipient P2 = a second Staff Purchase EXIM account;
  a Staff DA account without tracking keys. Redis 6384 index 10. Orca embedded browser. Runner: Haiku subagent; the orchestrator
  checked the screenshots. No credential is in this report.
- Never the production database.

## Black box

One case per AC clause (L268). Every automated case below ran green on the final verify of the branch.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC37 | main | P1 (tracking write, import read) pays an import PO | P2 (tracking write and read, import read) gets one unread row | As expected | PASS | `T/purchase/po/payment/payment.notification.test.ts` → "AC37: P1 pays an import PO; P2 gets one unread row, P1 and P3 get none"; live L2, L4 |
| BB2 | AC37 | negative | Same payment | P1 (the actor) gets none | As expected | PASS | same test; live L3 |
| BB3 | AC37 | negative | Same payment | P3 (tracking write, local read only) gets none | As expected | PASS | same test |
| BB4 | AC37, A15 | negative | Accounts without tracking read, suspended, pending, soft-deleted, a system position without the keys | None of them gets a row | As expected | PASS | `T/.../payment.notification.test.ts` → "recipients are the accounts with every key: …", "a system-position account without the keys gets none" |
| BB5 | AC38 | main (screen) | P2 clicks the row | Mark read, navigation to `/purchase/tracking/$poSlug`, popover closes | As expected | PASS | `W/me/notification/notification-bell.test.tsx` → "AC38: a click marks read, navigates to the tracking detail, and closes the popover"; live L5 |
| BB6 | AC38 | main (screen) | After the click | Unread count becomes 0 (badge hidden) | As expected | PASS | `W/me/notification/notification-bell.badge.test.tsx` → "AC38: the count refetches after the mark read and the badge disappears"; live L5, L6 |
| BB7 | AC39 | negative | P2 lost the import read after the notification | The row is not listed and not counted | As expected | PASS | `T/me/notification/notification.routes.test.ts` → "AC39, AB4: a token that lost the import read does not list the import rows", "AC39, AB4: a lost category read lowers the count" |
| BB8 | AC40 | negative | Payment replayed with the same key | No new notification | As expected | PASS | `T/.../payment.notification.test.ts` → "AC40: a replay with the same key writes no new notification" |
| BB9 | AC41 | negative | P1 acts as P2 and pays | Neither P1 nor P2 gets a row | As expected | PASS | `T/.../payment.notification.test.ts` → "AC41: P1 acts as P2 and pays; neither P1 nor P2 gets a notification" |
| BB10 | AC45 | main | P1 acts as P2; GET list and count | 200 with the target's rows | As expected | PASS | `T/me/notification/notification.routes.test.ts` → "GET / and GET /unread-count answer 200 with the target's rows" |
| BB11 | AC45 | negative | P1 acts as P2; POST mark read | 403 `ACT_AS_BLOCKED`; the row stays unread | As expected | PASS | same file → "POST /:slug/read answers 403 ACT_AS_BLOCKED and the target's row stays unread" |
| BB12 | AC45 | screen | Act-as session clicks a row | Navigates, no mark read request, badge keeps 1 | As expected | PASS | `W/.../notification-bell.test.tsx` → "AC45: in act-as a click navigates and sends no mark read request"; `W/.../notification-bell.badge.test.tsx` → "AC45: in act-as the click sends no mark read and the badge keeps 1" |
| BB13 | AB4 | abuse | Token without the import read lists, counts, marks read an import row | Not listed, not counted; mark read 404, row stays unread | As expected | PASS | `T/.../notification.routes.test.ts` → AC39/AB4 cases and "AB4: a row of a category the token cannot read is 404 and stays unread" |
| BB14 | AB6 | abuse | P2 marks P3's row read by its slug | 404; P3's `read_at` unchanged | As expected | PASS | `T/.../notification.routes.test.ts` → "AB6: another account's slug is 404 and its read_at does not change" |
| BB15 | BR32 | permission | No token; a token with no permission | 401 per route; 200 and an empty list or 0 (S01 exception, no 403); own row 404 | As expected | PASS | `T/.../notification.routes.test.ts` → "401: every route needs a token", "S01 exception: …" (three cases) |
| BB16 | BR31 | main | A second payment | A second row per recipient | As expected | PASS | `T/.../payment.notification.test.ts` → "a second payment writes a second row per recipient" |
| BB17 | A14 | main | Cancel a payment | Its notifications stay | As expected | PASS | `T/.../payment.notification.test.ts` → "A14: cancelling a payment leaves its notifications" |
| BB18 | BR31 | negative | A payment that fails | No notification (same transaction) | As expected | PASS | `T/.../payment.notification.test.ts` → "a payment that fails writes no notification (same transaction)" |
| BB19 | ui.md | state | Bell without `purchase:tracking:write`; badge 0, 1–99, above 99; loading | No bell; no badge at 0; count; "99+"; no badge while loading | As expected | PASS | `W/.../notification-bell.test.tsx` → "renders nothing without purchase:tracking:write", "has an aria-label and hides the badge at 0", "shows the count, and 99+ above 99", "keeps the badge hidden while the count has not loaded"; `W/layout/topbar.test.tsx` → "renders the bell for a holder of purchase:tracking:write only"; live L1, L7 |
| BB20 | ui.md | state | Popover empty, loading, error | "Belum ada notifikasi."; skeleton; error with `Coba lagi` that retries | As expected | PASS | `W/.../notification-bell.test.tsx` → "shows the empty state", "shows a skeleton while loading", "shows the load error and retries with Coba lagi" |
| BB21 | ui.md | main | Popover rows | Unread marker (accessible text "Belum dibaca"), PO number, amount, message | As expected | PASS | `W/.../notification-bell.test.tsx` → "marks unread rows and shows po number, amount and message"; live L4 |
| BB22 | A6 | main | More than 50 rows | Page 2 loads on scroll (sentinel) or `Muat lagi` | As expected | PASS | `W/.../notification-bell.test.tsx` → "loads page 2 when the sentinel intersects", "offers Muat lagi …"; `W/me/notification/use.notification.test.tsx` → "loads page 1 with take 50 and page 2 on fetchNextPage" |
| BB23 | ui.md | main | Count refresh | Polls every 60 s and on window focus | As expected | PASS | `W/.../use.notification.test.tsx` → "polls the count every 60 s and refetches on window focus" |
| BB24 | BR32, FS02 | abuse | Logout, then another account logs in on the same tab | The previous account's bell caches are removed | As expected | PASS | `W/auth/remove-personal-caches.test.ts` → "removes the account caches and …" (notification keys added, fe-s4 F1) |

## Live browser QA (2026-12-12)

Runner: Haiku subagent in the Orca embedded browser (split pane of the orchestrator worktree). The orchestrator checked the
screenshots of L4 and L7 and the API request log. Screenshots stay outside the repo (`/var/folders/.../orca-browser-screenshots/`).

| ID | Steps | Expected | Actual | Result |
|---|---|---|---|---|
| L1 | Recipient P2 logs in | Bell visible, no badge | Bell visible, no badge (N0 = 0) | PASS |
| L2 | Payer P1 opens PO-202611-0014 (import) and records 1.000 with `Catat Pembayaran` | Toast "Pembayaran dicatat", history row | As expected; term 1 `Lunas` | PASS |
| L3 | P1 looks at the bell | No notification for its own payment (A5, AC37) | No badge; "Belum ada notifikasi." | PASS |
| L4 | P2 logs in and opens the bell | Badge 1; row "Pembayaran tercatat, cek PO Tracking produksi", PO-202611-0014, ¥1.000,00, unread dot | As expected | PASS |
| L5 | P2 clicks the row | Opens `/purchase/tracking/po-bea8ae09-6a1`; badge gone (AC38) | As expected | PASS |
| L6 | P2 opens the bell again | Row shown as read | No unread dot, no "Belum dibaca" | PASS |
| L7 | An account without tracking keys logs in | No bell | No bell | PASS |
| L8 | Logout | Back to `/login` | As expected | PASS |

Runner note checked: in L4 the runner saw the badge after it waited about 60 s. The API log shows no stale cache: the
notification was created at 17:58:23Z, P2 logged in at 17:58:50Z, and `GET /api/app/me/notifications/unread-count` ran at
17:58:50.499Z while the row was still unread (it was read at 18:00:07Z). The badge had the count from the first request after login.

## White box

| ID | BR / AB | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR31 | `apps/api/src/lib/notification.ts:25` (`notifyAccounts`) | role holds every key; ACTIVE; user not deleted; excluded ids; no `is_system` branch | BB1–BB4, BB9 | PASS | one recipient query; `createMany` in chunks of 500 with `skipDuplicates` (BE-SEC-02) |
| WB2 | BR31 | `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:168` (fan-out call) | only on a new payment, inside `PAYMENT_TX`, after the change row; replay returns before | BB8, BB16, BB18 | PASS | `D09: the helper runs one recipient query and one createMany, and a repeat writes nothing` |
| WB3 | BR32 | `apps/api/src/modules/application/me/notification/notification.service.ts:26-31` (`readableCategories`, `scopeWhere`) | own `account_id`; category in the token's readable categories; system position reads all | BB7, BB13, BB15 | PASS | token-based (BE-SEC-01, accepted) |
| WB4 | BR32, AB6 | `notification.service.ts:75` (`markNotificationRead`) | `updateMany` where unread; count decides the activity log; out of scope → 404 | BB11, BB13, BB14; "two parallel mark reads both answer 200 with one read_at and write one activity row" | PASS | |
| WB5 | AC45 | `apps/api/src/modules/application/me/notification/notification.route.ts` (`forbidActAs` on POST only) | GET allowed in act-as; POST 403 | BB10, BB11 | PASS | `forbid-act-as.routes.test.ts` BR8 list holds the new POST |
| WB6 | BR31, D13 | `apps/api/prisma/migrations/20261211190100_notifications/migration.sql` | unique `(account_id, payment_id, type)`; CHECK category; Cascade account; Restrict PO and payment; list and partial unread indexes | `T/migration/notifications.migration.test.ts` (10 cases); `T/migration/notifications-index-plans.test.ts` (3 cases) | PASS | index plans added in CODE branch r1 (c1 F2) |
| WB7 | BR31 (UI gate) | `apps/web/src/features/me/notification/components/notification-bell.tsx:20-21` | bell only with `purchase:tracking:write` (UX only) | BB19 | PASS | |
| WB8 | AB4, AB6 | `apps/web/src/features/me/notification/use.notification.ts` (`invalidateQueries` with `type: "all"`) | count and list refresh after mark read | BB6 | PASS | fe CODE r1 w1 F1 |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-11-termin-tracking-s4-be-security.md` | 0 (BE-SEC-02 fixed; 01, 03 low, risk accepted with reasons) | PASS |
| fe | `docs/reviews/2026-12-11-termin-tracking-s4-fe-security.md` | 0 (F1 medium, F2 low fixed) | PASS |

`bun run check:security -- --base <merge-base> --head HEAD`: `security-quality: PASS (72 changed files, 2 security scope(s))` on the O7 baseline.

CODE review (another model family): `codex:gpt-6-luna` medium. Track fe: round 2 APPROVED
(`docs/reviews/2026-12-12-termin-tracking-s4-code-fe-r2.md`). Track be: round 2 APPROVED
(`docs/reviews/2026-12-12-termin-tracking-s4-code-be-r2.md`). Whole branch: round 2 APPROVED at `7dc4d79e5`
(`docs/reviews/2026-12-12-termin-tracking-s4-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | info (rollout prerequisite) | live QA setup | No ACTIVE account of the development data holds both `purchase:tracking:write` and `purchase:tracking:read`, so after the release nobody receives the notification (and the S2 banner shows to nobody) until an RBAC administrator grants both keys to the Purchasing roles. Not a code defect: BR31 and A15 name these keys. | user (RBAC administrator) | rollout note in the PR; no code change |
| Q2 | low | O7 baseline | `W/layout/topbar.test.tsx` mocked `usePermissions` without `has`; the bell broke 2 tests. The fe track had run only its own folder | FE | fixed in `e7f4c18a9` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open (Q1 is a rollout prerequisite, not a defect).
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA), 2026-12-12.
