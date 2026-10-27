# Frontend security evidence — sidebar regroup by workflow

Skill: frontend-security-review (Standard gate, `docs/plans/2026-10-26-sidebar-regroup.md`, diff `a5f3cd07..62a1acf0`)
Scope: apps/web/src/components/layout/sidebar.config.ts, apps/web/src/test/layout/sidebar.permissions.test.ts, apps/web/src/test/layout/sidebar-nav.test.tsx; N7 (2026-10-27): apps/web/src/components/layout/account-menu-items.tsx, apps/web/src/components/layout/sidebar.tsx, apps/web/src/components/layout/topbar.tsx, apps/web/src/test/layout/account-menu-items.test.tsx; N8 (2026-10-27): apps/web/src/components/layout/sidebar.config.ts, apps/web/src/test/layout/sidebar.permissions.test.ts
Findings:
1. low — `apps/web/src/components/layout/sidebar.config.ts` (Data master → Satuan UOM), FS01.
   The removed "Inventory" wrapper branch gated on inventory keys only, not on
   `master:unit:read`. Before the regroup, a user with `master:unit:read` and no inventory key did
   not see Satuan UOM. After the regroup, that user sees it. Every other moved leaf keeps the same
   effective gate: each removed wrapper (Toko / Outlet, Inventory, Purchase, QC) listed every key
   its children need, so wrapper AND child equals the child alone.
Remediation: accepted by the user (2026-10-26) as intended. The new visibility matches the route
   guard (`apps/web/src/app/(application)/master/unit/index.tsx:9`,
   `requirePermission(..., PERMISSIONS.master.unitRead)`) and the backend
   (`apps/api/src/modules/application/master/unit/unit.route.ts:25`, `requirePerm(PERMISSIONS.master.unitRead)`).
   No data or action becomes reachable that the backend did not already allow. Commit `dbe11c9d`
   adds the test "shows Satuan UOM in Data master for a holder of master:unit:read alone"
   (`apps/web/src/test/layout/sidebar.permissions.test.ts`).
Re-review: two mechanical comparisons of the old (`a5f3cd07`) and new tree, with stubbed imports:
   (a) every one of the 52 leaves keeps an identical `perm`, `allOf`, and `match`; branch changes are
   exactly the removed wrappers, "Forecast" → "Forecast FG" with the same `perm`, and Issuance
   without `inventory:issuance-channel:manage` (plan N1); (b) effective gates (ancestor any-of AND
   leaf) are equal for 51 of 52 leaves once the wrapper key lists are expanded; the one difference is
   finding 1. `bun run check:security` at `d29120fd` → `security-quality: PASS (10 changed files, 1 security scope(s))`.
   After the F1 test (`dbe11c9d`): with a temporary `allOf: [inventory:fg:read]` on Satuan UOM the
   test failed (`expected [ 'Kurs Valuta' ] to deeply equal [ 'Satuan UOM', 'Kurs Valuta' ]`); after
   the revert, `bun run --cwd apps/web test:logic src/test/layout src/test/master-unit/rbac.test.ts`
   → 4 files, 61 tests passed.
   N7 re-review (2026-10-27, `frontend-security-review` checklist on the N7 diff): the profile menu links go to `/me`,
   `/me/address` (self-service screens under `(application)/me/`, shell guard only, backend scopes them to the token's
   account, S01) and `/settings` (gated by `<Can anyOf={SYSTEM_ADMIN_PERMS}>`, the same keys as the route guard
   `apps/web/src/app/(application)/settings/index.tsx:7`, unchanged). The grep of added lines for `apiFetch`, Web
   Storage, `navigate(`, `window.location`, `dangerouslySetInnerHTML`, `import.meta.env`, and `isSuperAdmin` hits only a
   test mock. No finding.
   N8 re-review (2026-10-27, `frontend-security-review` checklist on `86f4e460..2a9500dd`): Channel goes back to
   Inventory › Issuance. Leaf gate `inventory:issuance-channel:manage` is unchanged. It equals the route guard
   (`apps/web/src/app/(application)/inventory/issuance/channels/index.tsx:18`) and the backend
   (`apps/api/src/modules/application/inventory/issuance/channel/channel.route.ts:23`, `requirePerm`). The Issuance
   branch gets its `main` perm list again (`/tmp/sidebar-regroup/n8-compare/issuance-check.ts`: N8 equals `main`
   without icons). The menu comparison against `main` shows 0 title changes; the only effective-gate difference is
   still finding 1. The grep of added lines for `apiFetch`, Web Storage, `navigate(`, `window.location`,
   `dangerouslySetInnerHTML`, `import.meta.env`, and `isSuperAdmin` has no hit. `bun run check:security` at
   `2a9500dd` → `security-quality: PASS (25 changed files, 1 security scope(s))`. No finding.
Status: PASS

## Report

Entry points reviewed: 52 sidebar leaves (no route, hook, or service changed). Changed production
file: `sidebar.config.ts` (static navigation data). Consumers read it unchanged: `sidebar-nav.tsx`
(`filterSidebarGroups` with `usePermissions().hasAny`, which keeps the `isSuperAdminAtom` bypass),
`settings/index.tsx` (`SYSTEM_ADMIN_PERMS`, unchanged).

### ✅ Checked, no issue
- Authorization (FS01): every leaf keeps its `perm` from `PERMISSIONS` (no raw string, no new key).
  Hiding stays UX only; route guards and backend `requirePerm` did not change. No inline bypass.
- Tokens and session (FS02, FA07): no change; no Web Storage, no store write.
- Transport (FA02, FS07, FS08): no API call added.
- Env (FS05): no `import.meta.env` use added.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no `href` from user data; titles are static strings.
- Redirects (FS04): no `navigate` or `window.location` added. Link targets are the same static URLs.
- Errors (FS06): no change.
- Integrity (FF05, FS09–FS11): no request body, no idempotency key, no personal data in URLs.
- Uploads and downloads: no change.
- Dependencies: none added (`package.json` and `bun.lock` unchanged).

### Coverage (owasp.md)
- Idempotency: n/a — no mutation; double submit not applicable.
- Race conditions: n/a — static navigation data.
- N+1: n/a — no API call; HTTP N+1 not applicable.
- A01 Access control / API1 / API5 / API7: found: finding 1 (low, UX visibility only); checked every leaf gate and the effective gates; backend boundary unchanged.
- A02 Misconfiguration / API8: n/a — no config, header, or CORS change.
- A03 Supply chain: not found — no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found — titles and URLs are constant strings.
- A06 Insecure design / API6: not found — navigation only; no flow or limit changed.
- A07 Authentication / API2: n/a — no auth code changed.
- A08 Data integrity: n/a — no data written.
- A09 Logging and alerting: n/a.
- A10 Exceptional conditions: n/a — no error path changed.
- API3 Object properties: n/a — no request or response shape.
- API4 Resource consumption: n/a.
- API9 Inventory: not found — no route added or removed; every URL in the sidebar existed before.
- API10 Third-party APIs: n/a.
