# L060 — Sidebar redirects need activeOn

Date: 2026-10-28 · Area: frontend · Source: user · Status: active
Keywords: sidebar, active, aria-current, redirect, activeOn, menu, route, purchase

## Symptom

The user reported that no Purchasing link in the sidebar shows the active state. In the browser,
no Purchasing link had `aria-current="page"` on `/purchase/po?category=IMPORT`. "Purchase Order ▸
Import" also opened the Draf tab, the same tab as "Purchase Draft ▸ Import".

## Cause

Commit `ec6f05af` turned the six category routes into redirect stubs to `/purchase/po?category=…`.
The sidebar compares only the pathname with each item `url`. After the redirect, the pathname is
`/purchase/po`, so no item matches. The plan and `ui.md` listed the redirects, but no active rule.
The route test passed `status: "ORDERED"` itself, so it missed that a sidebar link sends no search.

## Rule

Give every sidebar item whose url redirects to another path an activeOn rule for the target path.

## Guard

- `apps/web/src/test/layout/sidebar.redirect-active.test.ts`. Every sidebar link has a route file.
  A link whose route redirects to another path declares `activeOn` for it. After the redirect
  with an empty search, that link is the only active item.
- `.agents/skills/frontend-ui/SKILL.md` → App shell, navigation bullet.
- `.agents/skills/frontend-route/SKILL.md` → Checklist.

## Evidence

- `sidebar-nav.test.tsx`, purchase navigation cases. Before the fix: `expected [] to deeply equal
  [ '/purchase/draft/import' ]`.
- `routes.test.ts`, "opens the Dipesan tab when the link has no status". Before the fix, the
  redirect search had no `status`.
- Mutation: removing `activeOn` from "Purchase Order ▸ Import", or giving it the draft stage, fails
  the guard test.
