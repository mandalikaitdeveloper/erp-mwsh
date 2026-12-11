# Frontend Security Review — termin-tracking S4 (fe track, notification bell)

Scope: apps/web/src/features/me/notification, apps/web/src/components/layout/topbar.tsx, apps/web/src/test/me/notification (no route file added; the bell has no page)
Skill: frontend-security-review
Findings: 2 found, 0 high, 1 medium, 1 low. F1 (medium) `auth.cross-tab.ts:27` — the personal cache cleanup at logout does not remove the notification queries (FS02, BR32). F2 (low) `notification-bell.tsx:20` — raw permission key string (FS01). Both accepted and fixed in the continuation launch: F1 in bf396cb61, F2 in 78607fab0. 0 open.
Remediation: F1 `qc.removeQueries({ queryKey: [NOTIFICATION_KEY] })` in `removePersonalCaches` (`auth.cross-tab.ts`), covered by two new keys in `remove-personal-caches.test.ts`; logout, login, and the cross-tab handler all call this function. F2 `has(PERMISSIONS.purchase.trackingWrite)` in the bell.
Re-review: after bf396cb61 and 78607fab0: `test:logic src/test/me/notification src/test/auth` exit 0 (23 files, 172 tests). `test:ui src/test/me/notification` exit 0 (13 tests). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error, arch 4 files 11 tests, tsc, test:logic 494 files 4793 tests). `bun run check:parity` exit 0 (1 warn: `features/me/notification` orphan until the BE module merges). `bun run check:security -- --base 550d67f09 --head HEAD` exit 0, prints `security-quality: PASS (45 changed files, 1 security scope(s))`.
Status: PASS
Date: 2026-12-11
Diff: `git diff b3404062c..HEAD -- apps/web/` (contract SHA b3404062c; T10 941d51da2, T11 0efd273c5, F1 bf396cb61, F2 78607fab0)
Outcome: succeeded (dispositions applied).

## Entry points reviewed: 3

1. Bell badge: `topbar.tsx` → `notification-bell.tsx` → `useNotificationCount` → `notificationService.unreadCount` → `GET /api/app/me/notifications/unread-count`. Self-service, no `requirePerm` (S01, S05); the account is the token account. Backend: verify after merge (BE T8, T9).
2. Popover list: `notification-list.tsx` → `useNotificationList` (infinite, `take` 50) → `notificationService.list` → `GET /api/app/me/notifications?page&take`. Same scope filter on the server (BR32, AB4). Backend: verify after merge.
3. Row click: `notification-bell.tsx` → `useActionNotificationRead` → `notificationService.markRead` → `POST /api/app/me/notifications/:slug/read`. `forbidActAs` on the server (AC45), own rows only (AB6). Backend: verify after merge.

## Findings

1. **apps/web/src/features/auth/auth.cross-tab.ts:27 — `removePersonalCaches` does not remove `[NOTIFICATION_KEY]` (FS02, BR32)** · 🟡 medium
   Evidence: the logout flow (`use.auth.ts:144-146`), the login flow, and the cross-tab handler call `removePersonalCaches`. It lists `me`, `me.address`, act-as, and warehouse keys only. The new keys are `["me.notification", "count"]` and `["me.notification", "list"]` (`notification.queries.ts`). The global `gcTime` is 5 minutes and the list `staleTime` is 30 s.
   Risk: on a shared computer, account A logs out and account B logs in within 5 minutes in the same tab. The bell can show A's unread count and A's list rows (PO number, amount) until the next refetch (the list for up to 30 s after mount, the count until the first poll). This is a display leak between two authenticated accounts; the server never returns A's rows to B. Act-as start and end already call `resetQueries`, so they are not affected.
   Disposition: accepted, fixed in bf396cb61. RED: the new key assertions failed before the change; GREEN after.
   Proposed fix: in `removePersonalCaches` add `qc.removeQueries({ queryKey: [NOTIFICATION_KEY] })` (import from `@/features/me/notification/notification.queries`). Add one assertion to the existing cross-tab or logout test. Needs a plan ownership change: the plan lists `apps/web/src/features/me/notification/`, `topbar.tsx`, and the notification tests only.
2. **apps/web/src/features/me/notification/components/notification-bell.tsx:20 — raw string `"purchase:tracking:write"` (FS01)** · 🟢 low
   Evidence: `has("purchase:tracking:write")`. The rule says every permission key comes from `PERMISSIONS` (`@/shared/permissions`). `tracking-access.ts:16` already names the same key through `PERMISSIONS.purchase.trackingWrite`.
   Risk: no authorization impact (UX only; the API is the authority). A key rename in the registry would not be caught by a search for the constant.
   Disposition: accepted, fixed in 78607fab0. The bell UI test still passes (13 tests).
   Proposed fix: `has(PERMISSIONS.purchase.trackingWrite)` with `import { PERMISSIONS } from "@/shared/permissions"`. The UI test mock of `usePermissions` stays valid.

## Coverage (owasp.md)

- Idempotency: n/a. Mark read sends no body and no key; the server repeat returns the first `read_at` (api.md). No stock, money, or document write.
- Race conditions: not found. Two clicks on one row send two idempotent mark read calls; the server answers the same row. Navigation does not wait for the call.
- N+1 (HTTP): not found. The list asks one page per request (`take` 50); the service test asserts the exact calls (`notification.service.test.ts`, `use.notification.test.tsx`). No call per row.
- A01 / API1 / API5 (access control): not found in the new code. The bell gate is UX only. All three calls are self-service; the scope filter is on the server (BR32, AB4, AB6). See F2 for the raw key.
- A02 / A08: not found. No `VITE_*` added, no CSP change.
- A03 (supply chain): not found. No package added.
- A04 / A07 / API2 (tokens): not found. No token, user, or Web Storage use. F1 concerns cache scope, not token storage.
- A05 (injection) / FS03: not found. `message`, `po_number`, and amounts render as React text. No `dangerouslySetInnerHTML`, no print builder, no `href` from data.
- A06 / API3: not found. The client sends no owner, status, or total; the only write sends the slug in the path (`encodeURIComponent`).
- A09 (logging): not found. No `console.*`.
- A10 (errors) / FS06: not found. A failed list shows a fixed Indonesian message; a failed mark read shows nothing (ui.md); no stack or backend text is rendered.
- API4 (resource consumption): not found. `take` 50, window bounded by `nextListPage` and `MAX_LIST_WINDOW`; the count polls every 60 s only while the bell is mounted and the tab is visible (TanStack default, `refetchIntervalInBackground` is off).
- API6 / API7 / API9 / API10: n/a. No outbound URL, no new public route, no third-party response.

## Checked, no issue

- Authorization (FS01): no route and no sidebar entry added (the bell is a shell control). The bell renders only with the tracking write key; the three calls are self-service on the server (`api.md`). The 403 `ACT_AS_BLOCKED` of mark read is not relied on by the UI alone: the client also skips the call in act-as (AC45 test), and the server stays the authority. Backend `forbidActAs` and the scope filter: verify after merge.
- Act-as identity (AC45): `isActAsAtom` is read at click time. A click in act-as navigates only. Act-as start and end call `resetQueries`, so the target's rows never stay in the cache of the own session.
- Tokens and session (FS02, FA07): no token, no Web Storage, no server-side store write.
- Transport (FS07, FS08, FD03, FA02): all three calls live in `notification.service.ts` through `apiFetch`. No new `fetch`. No retry rule added (L165).
- Rendering (FS03): all values are React text; no HTML builder.
- Redirects (FS04): the navigation target is a fixed route pattern with `poSlug` from the response; no `next`, no user-typed URL.
- URL data (FS11): the path holds the PO slug only; the search holds the validated `tab`.
- Errors (FS06): see coverage. Env (FS05): none. Uploads: none. Dependencies: none.
