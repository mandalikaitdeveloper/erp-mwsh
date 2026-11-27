# Frontend security evidence — item issuance (plan item-issuance, fe track)

Skill: frontend-security-review
Scope: apps/web
Plan: docs/plans/2026-11-27-item-issuance.md, tasks T12–T18 (security row, track fe)
Diff reviewed: df20e5df4..HEAD (bcefc01d3), `git diff df20e5df4..HEAD -- apps/web`: 68 files, 5059 insertions.
Backend routes: not merged in this worktree. Route-side items are marked "verify after merge".

Findings:
1. F-1 (Low, FS12, lost answer on lock) — apps/web/src/features/item/issuance/issuance.service.ts:74 sends `POST …/lock` without `throwOnUnknownOutcome`. A lost answer shows the generic error, not the uncertain state. Lock and unlock set an absolute state, so a repeat gives the same result. No integrity impact.
2. F-2 (Low, FS01 / coupling) — four components import hooks from another feature: apps/web/src/features/item/issuance/components/issuance-filter-row.tsx:9, issuance-lock-panel.tsx:9, issuance-rekap-page.tsx:3, import/components/issuance-import-page.tsx:8 (`useActiveChannels`, `useAllChannels` from `features/inventory/issuance/fg/use.issuance`). The hooks call `GET /api/app/inventory/issuance/channels` (features/inventory/issuance/channel/channel.service.ts:9). A user with only the new `item:*-issuance:*` keys gets 403 there until plan N3 is merged. This is an availability issue, not a leak: the lookup stays read-only and the backend decides. The import is a hook import, not a service import, so `check:conventions` reports no error.
3. F-3 (Info, FS08) — apps/web/src/features/item/issuance/components/issuance-report.ts:35 and :46 cast the body `as RequestItemIssuanceReportFgDTO` (also for RM). No effect: `issuance.service.ts:82-99` parses the body again with the schema of the type before the request leaves the browser.

Remediation:
- F-1: accepted as is. Reason: the lock request is an absolute set and the backend answer for a repeat is the same count. A lost answer needs only a second click. No fix in this launch.
- F-2: accepted as is for the fe track. Reason: the plan N3 adds the new read keys to `channel.route.ts` (`requireAnyPerm`). The lock panel, filters, and import page need that change. A shared channel hook would move to `apps/web/src/lib` or the item module in a follow-up if the user asks; the plan does not require it. The orchestrator decides.
- F-3: not needed. The runtime parse closes the gap.
- Verify after merge (route side, not findings):
  - `GET …/channels` accepts `item:fg-issuance:read` and `item:rm-issuance:read` (N3).
  - `GET /api/app/item/issuance/{fg,rm}` and `/rekap` need `:read`. `/entry`, `/items`, and `PUT /{fg,rm}` need `:write`. `POST …/lock` needs `:lock`. `POST …/report/csv` and `…/rekap/report/csv` need `:export`. The print endpoints need `:read`. The import `preview`, `execute`, and `status` need `:import`. The keys come from `api.md`.
  - The 409 `ITEM_HAS_ISSUANCE` and `skipped` fields of T18 match T10.

Checked, no issue:
- Authorization (FS01): the eight routes under `apps/web/src/app/(application)/item/issuance/{fg,rm}/` call `requirePermission(context.store, PERMISSIONS.item.*)`. Index and rekap use `:read`, catat uses `:write`, import uses `:import` (BR14). No raw key string.
- UI gates: Catat link in the header uses `<Can perm={perms.write}>` (issuance-list-screen.tsx:164). CSV buttons use `<Can perm={perms.export}>` (:111, :119). The Import link shows only with `has(perms.import)` (:136-138). The lock action in the table row shows only with `canLock` (:95). The toolbar lock entry needs `canLock && canWrite`, because the item lookup needs `:write` (N8). The import execute button uses `<Can perm={…import}>` (import-execute-section.tsx:17). The sidebar entries carry `perm:` for the new read keys (sidebar.config.ts).
- Tokens and session (FS02): no `localStorage`, `sessionStorage`, cookie, or token use in the diff. No change to auth files.
- Transport (FS07, FS08): every call goes through a `*.service.ts` and `apiFetch` / `apiFetchBlob`. No raw `fetch`.
- Env (FS05): no `import.meta.env` use in the diff.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `document.write` in `features/item`. The print path uses `printTableReportInHost` with `renderTableReport`; `escapeHtml` in `lib/utils/print-report.ts` escapes every cell and title. The item module builds no print HTML of its own. CSV comes from the backend as a `Blob` (`apiFetchBlob`); the browser builds no CSV and does not use `exportToCSV`, so formula escaping stays with the backend.
- Redirects (FS04): no `next` value and no `window.location`. Navigation targets are fixed routes (catat-page.tsx:95, issuance-navigation.ts).
- Errors (FS06): no `error.stack`, no `console.*` in the diff.
- Client trust and integrity (FS09–FS12): the save and lock contracts have no `idempotency_key` (packages/shared/src/item/issuance, grep empty). Save sends absolute values (BR1) with `throwOnUnknownOutcome: true`, and the Catat page keeps the uncertain state (catat-page.tsx:74, :114, :160, :175). Totals and the locked flag are display only. Search params hold ids, period, channel code, search text, sort, and paging. The only free text is the `search` filter, as in the other lists. The item name appears in the lock panel as React text (issuance-lock-panel.tsx:78).
- Uploads (section 9): the import page sends the file through `import.service.ts` as `FormData`; the file name is never used as a path. The backend owns size and type limits (verify after merge).
- T18 (item screens): the 409 message uses the SKU of the row the user chose, shown as React text in a toast. The confirm text of Kosongkan Sampah holds a count only. `skipped ?? 0` handles the optional wire field.
- Dependencies: no `package.json` change in the diff, so `check:audit` is not needed.

Re-review: `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` printed `verify-greps: no hit (6a-6i, 4883 added line(s))` (exit 0). `bun run --cwd apps/web check:conventions` printed `0 error, 2 warn` (exit 0). The `check:security` scan runs in the orchestrator, after this commit.

Status: PASS
