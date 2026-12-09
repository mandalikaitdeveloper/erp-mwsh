# Frontend security evidence — item S3b-1 RM recommendation, track fe

Skill: frontend-security-review (Standard gate, track `fe`, checkpoint T21)
Scope: apps/web/src/features/forecast/rm, apps/web/src/features/forecast/settings, apps/web/src/features/forecast/discontinue, apps/web/src/features/forecast/components (print), apps/web/src/test/forecast (diff `179dacf52..HEAD -- apps/web`, 113 files)
Findings: none open. Two non-security notes (N1, N2) are listed below with a proposed fix and a disposition.
Remediation: N1 is fixed (raw `<button>` replaced by shadcn `Button`, `title` replaced by `Tooltip`). N2 goes to QA as a doc follow-up.
Re-review (after N1 fix): `verify-greps` exit 0 (no hit, 1011 added lines); `gate`, `test:ui src/test/forecast` (730 tests), and `check:parity` exit 0. No finding is open.
Re-review (earlier): no finding is open. Scan: `security-quality: PASS (123 changed files, 1 security scope(s))`. typecheck, build, gate, and `check:parity` exit 0; `verify-greps` exit 1 with 3 pre-existing hits (N1).
Status: PASS

## Frontend security review

Entry points reviewed: 7. Routes are unchanged (`rm.tsx`, `rm-tmp.tsx`, `settings.tsx` keep `requirePermission`).

| Component | Hook → service | Backend route and permission key |
|---|---|---|
| Recommendation list (`index.tsx`, `columns.tsx`, `recommendation-columns.tsx`) | `use.rm`, `rm.queries` → `rm.service` | `GET /api/app/forecast/rm`: `forecast:rm:read` (verify after merge) |
| Work Order dialog and history | `useFormRmWorkOrder` → `rm.service` | `PUT /workorder`, `DELETE /workorder/:item_id`: `forecast:rm:workorder-write` (verify after merge) |
| Need override, visibility, total need, safety ratio, bulk dialogs | `use.planning`, `use.rm`, `use.recommendation-bulk` → `planning.service`, `rm.service` | `forecast:rm:adjust` (verify after merge) |
| Note cell, note dialog, note history | `useFormRmNote`, `useRmNoteHistory` → `rm-note.service` | `PUT /notes/:item_id`, `GET /notes/:item_id/history`: `forecast:rm:adjust` / `read` (verify after merge) |
| Run dialog | `useActionRunForecastRm` → `rm.service` | `POST /run`: `forecast:rm:run` (verify after merge) |
| Planning report, CSV, print | `use.planning-report` → `planning.service`, `rm.service.exportCsv` | `forecast:rm:read` (verify after merge) |
| Settings page (anchor section removed) | `use.settings` → `settings.service` | `forecast:read`, `rm:buffer`, `rm:horizon-settings` |

## Checklist

1. Authorization (FS01): pass. Every write control keeps its `<Can>`; keys come from `PERMISSIONS`. The change renames `rm_slug` to `item_id`; it adds no screen and no key. The sidebar `perm:` entries are unchanged. No new super-admin logic.
2. Tokens and session (FS02, FA07): pass. The diff touches no token, cookie, `localStorage`, or `sessionStorage` code.
3. Transport (FS07, FS08): pass. Every call stays in `rm.service`, `planning.service`, `rm-note.service` through `apiFetch`. `encodeURIComponent` wraps every path `item_id`.
4. Env and bundle (FS05): pass. No `import.meta.env` use added.
5. Rendering (FS03): pass. No `dangerouslySetInnerHTML`, `eval`, or `new Function`. `forecast-print.ts` changes two interpolated values (`item.sku`, `item.name`) inside the existing escaped `parts` builder. `MaterialNoteText` renders `note.text` as a React text node.
6. Redirects (FS04): pass. No `next`, `navigate`, or `window.location` added.
7. Errors (FS06): pass. No `error.stack` and no `console.*` added.
8. Client trust and integrity (FF05, FS09–FS12): pass. The bodies send `item_id`, `item_ids`, month, year, quantity, and `expected_version`. No owner, status, or total goes as an authority. The shared request schemas for these routes have no `idempotency_key`; none is needed. URL parts hold ids only (no names). `MaterialNoteText` removes the edit and history control of the Discontinue note (BR21), so no call goes out (read-only).
9. Uploads and downloads: pass. No upload. CSV export stays on the backend endpoint (`exportCsv`).
10. Dependencies: pass. `package.json` is unchanged; `check:audit` is not required.

### Findings and notes

- **N1 (nit, DS-N01/N04, `verify-greps` [6c])** — 3 hits. `columns.tsx:199` and `total-need-dialog.tsx:52` hold a raw `<button>`. `recommendation-columns.tsx:48` holds a `<span title=...>`. The base commit has all three constructs; this change only renames `rm_name` to `name`. Proposed fix: replace them with shadcn `Button` and a `Tooltip` in a separate cleanup. Disposition: rejected for this gate with evidence (not introduced by this change; `git show 179dacf52:` has the same constructs). Not a security risk.
- **N2 (doc gap, no security impact)** — `ui.md` → Screens says `/forecast/rm-tmp` has "read, CSV, print". `forecast-rm-tmp-list.tsx` also gates Run (`:220`), override, and note edit with `<Can>` (the base commit has the same code). Proposed fix: update `ui.md` or remove the controls. The backend `requirePerm` is the authority, so a user without the key gets 403. Disposition: to QA.

## Coverage (owasp.md)

- Access control: `<Can>` and route guards unchanged; the backend owns the check (verify after merge).
- Injection and XSS: no HTML sink added; print values pass the existing escaping.
- Idempotency and race conditions: version checks (`expected_version`, note 409) unchanged; no new mutation without a key where the schema asks for one.
- HTTP N+1: no API call per row or in a loop; history and open-PO queries load only while their dialog is open.
- Sensitive data and logs: none added.

## Entry-point match: `ui.md` Elements and permission matrix against components

| `ui.md` row | Component | Result |
|---|---|---|
| Column "SKU" first, sort `sortBy=sku` | `columns.tsx:105`, `recommendation-columns.tsx:125`; `rm.queries` default `sku` | match |
| Column "Nama" with chip `item_type` | `column-cells.tsx:84` `ItemNameCell` | match |
| Search, filter "Kategori" | `rm-filter-row.tsx`, `rm.queries` (`category_slugs`) | match |
| Month columns, Safety, Stok (one `current_stock`), Open PO, Rekomendasi | `columns.tsx`, `planning-columns.tsx`, `recommendation-columns.tsx`, `open-po-dialog.tsx`; old Di QC and paired FG stock files deleted | match |
| Work Order, `workorder-write` | `work-order-dialog.tsx` and `recommendation-columns.tsx` `<Can workOrderWrite>`; path `item_id` | match |
| Need override and visibility, `adjust` | `need-override-dialog.tsx`, `forecast-month-cell.tsx`, `planning-columns.tsx`, `bulk-horizon-dialog.tsx` `<Can adjust>` | match |
| Column "Catatan", `adjust` / `read` | `rm-note-cell.tsx:92` `<Can adjust>`; history by `itemId` | match |
| Run, `forecast:rm:run`, `item_id?` | `index.tsx`, `column-cells.tsx` `<Can run>`; `run-dialog.tsx` sends `item_id` | match |
| Finalize, Unfinalize, not on `rm-tmp` | `index.tsx` has both keys; `forecast-rm-tmp-list.tsx` has no finalize | match |
| CSV and print, `read` | `use.planning-report`, `planning-report.ts`, `forecast-print.ts` (`sku`, `name`) | match |
| Kertas Tester rows, no pack, yield, anchor | anchor and pack code removed (`anchor-role.labels.ts` deleted) | match |
| Sign-off block, unchanged keys | `rm-sign-off.tsx` unchanged | match |
| Settings: section "Grup Anchor" removed | `anchor-group-*` files and tests deleted; `settings-page.tsx`, `settings-sidebar.tsx` updated | match |
| RM_ENGINE Alert "Mode RM Issuance untuk item belum tersedia." | `index.tsx:249`, `forecast-rm-tmp-list.tsx:231` | match |
| Discontinue material note read-only (BR21, AC26b) | `material-note-text.tsx`, `material-columns.tsx` | match |
| Permission matrix: Open `/forecast/rm`, `/forecast/rm-tmp` | routes `requirePermission(forecastRm.read)` | match |
| Matrix: Save or reset WO; Override, visibility, note; Run | `<Can>` keys as above | match |
| Matrix: Maker and Approver sign | `rm-sign-off.tsx` (unchanged) | match |
| Matrix: buffer and horizon settings | `buffer-section.tsx` (`rm:buffer`), `recommendation-horizon-filters.tsx` (`horizonSettings`) | match |
| `/forecast/rm-tmp` actions "read, CSV, print" | `forecast-rm-tmp-list.tsx` also gates Run and override | mismatch (N2) |

## Commands

| Command | Exit | Result |
|---|---|---|
| `bun run --cwd apps/web typecheck` | 0 | no error |
| `bun run --cwd apps/web build` | 0 | nitro build done |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 | conventions, arch, tsc, logic: 599 files, 6148 tests passed |
| `bun run check:parity` | 0 | 0 error, 0 warn |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 | 3 hits (N1); 0 after the N1 fix |

Re-review: fix dispatch fe-r1. The Recommendation Work Order dialog now calls the item endpoints (`POST /forecast/rm/workorder/:item_id/approve`, `PUT` and `DELETE` `.../correction`) through `rm.service.ts`. Buttons stay gated by the Purchase bucket keys (`<Can>`, UX only); the backend `requirePerm` decides. No token, storage, redirect, or HTML change. Gate 0, `test:ui src/test/forecast` 0, `verify-greps --include-ui` 0 hits, `check:parity` 0.
