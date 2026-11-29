# Frontend security evidence — item purchase data (S2)

Skill: frontend-security-review (checkpoint after T12–T15, `docs/plans/2026-11-29-item-purchase-data.md`, diff `658f2c572..HEAD -- apps/web`)
Scope: apps/web/src/features/item, apps/web/src/features/suppliers, apps/web/src/features/inventory/rm, apps/web/src/test/item, apps/web/src/test/inventory/rm
Findings:
1. low — `apps/web/src/features/item/item-search.ts:20` (`supplier_slug` in the URL), FS11. The supplier slug comes from the supplier name (`apps/api/src/lib/get-or-create.ts:14`, `normalizeSlug(name)`). A supplier that is a person would show that name in the URL.
   Disposition: rejected (orchestrator, 2026-11-29). `supplier_slug` is the business code of a supplier company, not personal data. The old RM list uses the same query param (`apps/api/src/modules/application/inventory/rm/rm.service.ts:91`).
2. low — `apps/web/src/features/item/components/item-filter-row.tsx:51` (search text in the URL), FS11. The search placeholder now names supplier. A typed supplier name goes into the `search` URL parameter, as SKU and item name already do (FU06).
   Disposition: accepted risk (orchestrator, 2026-11-29). Search text in the URL is the existing list pattern (SKU and name search, slice 1).
Remediation: No code change. Finding 1: rejected, see its disposition. Finding 2: accepted risk, see its disposition. No open High or Medium finding.
Re-review: Head 5cf8a55c0 (live QA: the Rencanakan Pembelian filter label, `item-filter-row.tsx`; the bug fix a37b2fdf2 keeps the row update without validation). Checks (a)–(f), (h), (i), (j), (k), (l), and (m) run at this head; (g) is history at 863a66f75. Earlier checks, on the unchanged tree (no fix applied):
   (a) `git diff --name-only 658f2c572..HEAD -- apps/web/package.json bun.lock apps/web/.env.example` → empty. `bun audit` not run: no dependency changed.
   (b) `git diff 658f2c572..HEAD -- apps/web | grep '^+' | grep -E` for `console.`, `as any`, `: any`, `Record<string, any>`, `eval(`, `new Function`, `innerHTML`, `dangerously`, `localStorage`, `sessionStorage`, `import.meta`, `window.location`, `fetch(`, `Authorization`, `token`, `password` → no hit in production code. Test mocks only (`vi.mock("@tanstack/react-router")`).
   (c) `git grep` for `supplier:write`-style keys in the item module → none. Inline supplier create follows the documented RM rule (`docs/modules/item/purchase/README.md:32`).
   (d) Route guards, sidebar entries, and `app/` route files: unchanged in this diff. No new route.
   (e) Backend routes are not on this branch yet. Verify after merge: `PATCH /api/app/item/fg/plan-purchase` uses `requirePerm(PERMISSIONS.item.fgWrite)` on `feature/item-fg-purchase-be` (`apps/api/src/modules/application/item/fg/fg.route.ts`, planned). The list `supplier_slug` filter and search use the readable supplier kinds only (`feature/item-fg-purchase-be`, `item.shared.ts:149,161`). The list response drops unreadable rows (`item-supplier.shared.ts:60`).
   (f) `bun run check:security` runs after this commit. Its output is in the closing report.
   (g) Continuation at head 863a66f75 (before the dispositions commit), exit codes:
       `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → 0 (conventions 0 error, 2 warn; arch 10 passed; tsc clean; logic 493 files, 4469 tests passed).
       `bun run --cwd apps/web test:ui src/test/item` → 0 (18 files, 291 tests passed).
       `bun run --cwd apps/web test:ui src/test/inventory/rm` → 0 (5 files, 42 tests passed).
       `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → 0 (no hit, 2395 added lines).
   (h) CODE r1 diff `863a66f75..08d49100e -- apps/web`: the risky-pattern grep of (b) has no hit. The r1 change adds no fetch, no Web Storage, no env value, no redirect, and no authority field. The "≈ Rp" hint is removed (FA10). The review key uses the supplier slug or name. The editors lock while a save is pending (F2-2).
   (i) Whole-branch fix `23e2fa11f..9c33f62ed` (W-F4-1, query type only; one file): no fetch, Web Storage, env value, redirect, or authority field is added. The request now uses the shared FG query type, and no local wire shape remains in `item-query-params.ts`.
   (j) Whole-branch fix `e837361ec..e52a6e417` (W-F1a-1, two files): the form runs the shared field schemas `RequestSupplierLinkSchema.shape.min_buy` and `.shape.lead_time`. No bound is copied. The check only refuses more input, and it adds no fetch, Web Storage, env value, redirect, or authority field.
   (k) Fix R2-1 `8655242f4..933626f25` (three files): the Tinjau list keys its rows by the `useFieldArray` field id, read only in the builder form. The fix adds no fetch, Web Storage, env value, redirect, or authority field. The field ids are client keys and never enter a request body.
   (l) Bug fix `03d9eedc3..a37b2fdf2` (`item-supplier-card.tsx`, one line changed, plus tests): the row update no longer runs validation. It adds no fetch, Web Storage, env value, redirect, or authority field. Form errors now come only from the submit, as before.
   (m) Live QA fix `fb6d4458c..5cf8a55c0` (`item-filter-row.tsx`, one label; plus one test): only the text of the empty option and the placeholder changes. It adds no fetch, Web Storage, env value, redirect, or authority field. The filter value and the URL state are unchanged.
Status: PASS

Section result: 1 Authorization — PASS. The bulk action "Rencanakan Pembelian" sits inside `selectedActions={canWrite && !isTrash && …}` (`item-list-screen.tsx:221,225`). The backend route check is verify after merge (Re-review e).
Section result: 2 Tokens and session — PASS. No Web Storage, no store write, no token in the diff.
Section result: 3 Transport and auth errors — PASS. The new `bulkPlanPurchase` uses `apiFetch` in `fg.service.ts`. No new `fetch`. The 401, 403, and 429 paths are unchanged.
Section result: 4 Env and bundle — PASS. No `VITE_*` value added. `apps/web/.env.example` unchanged.
Section result: 5 Rendering — PASS. Supplier names render as React text in `item-supplier-cell.tsx`, `item-supplier-card.tsx`, and `supplier-picker.tsx`. The refused SKU list renders as text in `item-mass-edit-sheet.tsx`. The print path uses the existing `renderCanonicalPrintHtml`, which escapes each cell.
Section result: 6 Redirects — PASS. No new `navigate` or `window.location` with a user value.
Section result: 7 Errors — PASS. The refusal reads `details.skus` through `itemHasSuppliersSkus`. Other errors show a generic message (`use.fg.ts`, `onError`). No `error.stack` in the UI.
Section result: 8 Client trust and integrity — PASS. `can_edit_suppliers` is UX only: the section is read-only and the body omits `suppliers` (`item-supplier-form.ts`, `toItemSupplierFields`). The item contract has no `idempotency_key` (`packages/shared/src/item`), so FS10 and FS12 do not apply. The bulk PATCH sets a value and uses `useSingleFlight`. Finding 1 and finding 2 cover the URL part of FS11.
Section result: 9 Uploads and downloads — PASS. No upload added. Report query adds `supplier_slug` and `plan_purchase` through the existing blob path.
Section result: 10 Dependencies — PASS. `package.json` and `bun.lock` unchanged.

## Report

Entry points reviewed: 6 (FG list bulk action → `useActionFgPlanPurchase` → `fgService.bulkPlanPurchase`; FG builder save → `useFormFgItem`; RM form save → `useFormRmItem`; supplier picker → `useReadableSupplierOptions`; list filters → `toItemQuery`; list print and CSV → `toItemReportQuery`).

### 🔴 Must fix
None.

### 🟡 Should fix
None open at High or Medium. Finding 1 is rejected and finding 2 is an accepted risk (see Findings).

### Coverage (owasp.md)
- Idempotency: n/a. The item contract has no `idempotency_key` (`packages/shared/src/item`), so FS10 and FS12 have no key to send. Checked: each save and the bulk panel use `useSingleFlight`; an uncertain save keeps the form read-only. Server-side key and replay tests: verify after merge (backend track).
- Race conditions: n/a for the web diff. The bulk change and the save are server-side (D12–D14); verify after merge on `feature/item-fg-purchase-be`.
- N+1: not found. Checked: the list cell and the supplier cards make no API call per row. Each card reads the shared exchange-rate query key (`apps/web/src/features/master/exchange-rate/use.exchange-rate.ts:10-11`). The supplier lists are read once per filter or form (`use-item-supplier-options.ts`). The logic suite passes (493 files, 4469 tests).
- A01 Access control / API1 / API5 / API7: not found. Checked: the bulk action sits inside `canWrite`; route guards and sidebar are unchanged; no user-supplied URL is fetched. Backend `requirePerm` on `PATCH …/fg/plan-purchase`: verify after merge (`feature/item-fg-purchase-be`).
- A02 Misconfiguration / API8: not found. No `secureHeaders`, CORS, or CSP change in the diff. The existing gap (no CSP in `apps/web`, FS08) is unchanged.
- A03 Supply chain: n/a. `package.json` and `bun.lock` are unchanged, so `bun run check:audit` was not run.
- A04 Cryptography: n/a. The web diff adds no secret, key, or crypto. Token handling was checked under FS02: not found.
- A05 Injection: not found. Checked: no `dangerouslySetInnerHTML`; supplier text renders as React text; the print builder escapes every cell (`renderCanonicalPrintHtml`). The report keys (`packages/shared/src/item/item.schema.ts:13-18`) have no supplier column, so supplier names do not reach the CSV.
- A06 Insecure design / API6: not found in the web diff. The row limits (one preferred row, five rows, no duplicate supplier) are UX checks; the backend is the authority (BR4, verify after merge). The bulk change has the same client cap as bulk status (`item-mass-edit-sheet.tsx:120`).
- A07 Authentication / API2: n/a. No login, refresh, or session code changed.
- A08 Data integrity: not found in the web diff. The activity log and history tables are backend; verify after merge.
- A09 Logging and alerting: not found. No `console.` call in the production diff.
- A10 Exceptional conditions: not found. Errors show server text only through the shared mapper, or a generic message. No stack is rendered. The refused SKU list is read through `itemHasSuppliersSkus` (`item-messages.ts`).
- API3 Object properties: not found. Request bodies carry user input and fixed values. A read-only section omits `suppliers` (`item-supplier-form.ts`, `toItemSupplierFields`). No owner, total, or status is sent as authority.
- API4 Resource consumption: not found in the web diff. The bulk change is capped client-side (`item-mass-edit-sheet.tsx:120`); the body limit (512 KiB) is on the backend route, verify after merge. The supplier filter reads the readable supplier lists with the existing `take` default.
- API9 Inventory: n/a. No route, public path, or integration endpoint changed.
- API10 Third-party APIs: n/a. The exchange-rate hint reads the existing query; no new third-party response is consumed.

### ✅ Checked, no issue
- Authorization: bulk action inside `canWrite` (`item:fg:write`); edit controls only when `onEdit` is passed; the backend route check is verify after merge.
- Tokens: no Web Storage, no server-side store write.
- Integrity: no authority field in a request body; no idempotency key in the contract; no personal data in a route path.
- Rendering: no `dangerouslySetInnerHTML`; print cells escaped; supplier text rendered as React text.
- Dependencies: no change.
