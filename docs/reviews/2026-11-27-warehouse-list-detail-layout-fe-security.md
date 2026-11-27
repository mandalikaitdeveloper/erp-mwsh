# Frontend security evidence — warehouse-list-detail-layout

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse, apps/web/src/app/(application)/warehouse
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 93903b7bbef237fadd170377a8c28f41cf6ca4a7 --head HEAD` (HEAD `b56c7ab2c`) → `security-quality: PASS (23 changed files, 1 security scope(s))`. QA round 2 changed only layout classes and dialog wording; no new request, permission, or URL value
Status: PASS

## Review basis

- Diff reviewed: `git diff 93903b7bb..HEAD -- apps/web` (plan `docs/plans/2026-11-27-warehouse-list-detail-layout.md`, Fast refactor).
- Changed production code: the Gudang list (card grid → `DataTable`, view tabs, filter row, toolbar,
  row action menu), the Gudang detail (object page header, key facts, four tabs), and the page-only
  search param `tab` on `/warehouse/$slug`.
- Entry points: `/warehouse` → `useWarehouseQuery` → `GET /api/app/warehouse` (`warehouse:read` or a
  scoped read key); `/warehouse/$slug` → `useWarehouse` → `GET /api/app/warehouse/:slug`. Routes, guards,
  services, and query factories are unchanged.
- Authorization (FS01): the route guards are unchanged. Every write control keeps its `<Can>` or its
  `hasAll([warehouse:read, <key>])` gate: Tambah Gudang, Ubah, Hapus, Pulihkan, Kosongkan Sampah, the row
  menu items, Ubah Toleransi, and the supply "Ubah" buttons. The Stok tab shows only with
  `warehouse:stock:read`, and the Transfer Stok tab only with `warehouse:transfer:read`, as before.
  The backend `requirePerm` stays the authority; no backend file is in this diff.
- Tokens (FS02): no new Web Storage. `DataTable` keeps column visibility in `localStorage` (UI state only).
- Transport (FA02): no new `apiFetch`, `fetch`, or service function.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder, no external link.
- Redirects (FS04): navigation goes only to fixed routes (`/warehouse`, `/warehouse/$slug`) with a slug param.
- URL data (FS11): `tab` is an enum (`stock`, `transfer`, `network`, `info`); an unknown value falls back.
  No name, phone, email, or address enters a URL.
- Integrity (FF08, FS10): delete still goes through `ConfirmDialog` and the action hook; the dialog
  stays open on failure (`mutateAsync`). Restore no longer asks for confirmation because it loses no
  data (DS-M02); the backend `warehouse:restore` check is unchanged. No request body changed, and the
  warehouse schemas have no `idempotency_key`.

## Coverage

- Idempotency and race conditions: no new mutation; the delete dialog keeps one request per confirm.
- N+1: no API call per row or in a loop; the list makes one list request, the detail one detail request
  plus the existing stock and transfer requests of the active tab only.
