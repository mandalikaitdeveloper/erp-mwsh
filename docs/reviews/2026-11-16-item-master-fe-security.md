# Frontend security evidence — item-master

Branch: `feature/item-master-fe` · Plan: `docs/plans/2026-11-15-item-master.md` · Module docs: `docs/modules/inventory/item-master/`
Reviewed range: `3adda49a2..f5e961160` (merge-base with `main`; 271 files under `apps/web/src`, 7719 insertions) · Reviewer: Claude Code (`claude-sonnet-5-5`), building session
Launch type: orchestrator security launch. No finding needed a fix, so no source file changed.

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/general-item, apps/web/src/app/(application)/purchase/general-item, apps/web/src/features/purchase/po, apps/web/src/features/inventory/fg, apps/web/src/features/inventory/rm, apps/web/src/features/inventory/issuance, apps/web/src/lib/utils/error.ts, apps/web/src/lib/rm-cache.ts, apps/web/src/components/layout/sidebar.config.ts
Findings: none. No high, medium, or low finding.
Remediation: not needed
Re-review: on commit `f5e961160`, no pipes. `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` exit 0 ("no hit (6a-6i, 6154 added line(s))"). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error 2 warn, arch 4 files 10 tests, tsc, logic 352 files 2807 tests). `bun run check:parity` exit 0 (0 error, 0 warn). `bun run --cwd apps/web test:ui src/test/purchase src/test/inventory` exit 1 first (91 files passed, 2 timeouts under load from the parallel worker: `candidates-list.prodev.test.tsx`, `create-forecast-group.test.tsx`); the same two files rerun alone exit 0 (2 files, 34 tests). Neither file is in this change's security surface. `bun run check:security` is the orchestrator gate and was not run here. No dependency changed, so `bun audit` is not needed.
Status: PASS

## Entry points reviewed: 9

1. `/purchase/general-item` route (`beforeLoad` `requirePermission(inventory:item:read)`) → `GeneralItemList` → `useGeneralItemQuery` / `useActionGeneralItem` → `general-item.service.ts` → `GET|POST|PATCH|DELETE /api/app/purchase/general-items…`. Backend keys: read `inventory:item:read`, write `inventory:item:write`, delete/restore/clean `inventory:item:delete` (checked in `general-item.route.ts`). Sidebar entry has `perm: inventory:item:read`. Create, edit, status, suppliers are gated by `inventory:item:write`; trash by `inventory:item:delete`.
2. General item suppliers dialog → `PUT /purchase/general-items/:slug/suppliers` (`inventory:item:write`).
3. PO detail → `GeneralReceiveDialog` → `useActionPurchaseGeneralReceive` → `receiptService.receiveGeneral` → `POST /api/app/purchase/po/:slug/general-receipts` (backend `requireAnyPerm` of the three `*:receive` keys). Control gated by `poPermission(category, "receive")` plus PO status.
4. PO receipt history → `GeneralReversalDialog` → `useActionPurchaseGeneralReverse` → `POST …/general-receipts/:receipt_slug/reverse` (backend `requireAnyPerm` of the three `*:reverse` keys). Control gated by `poPermission(category, "reverse")`.
5. PO line picker → `poQueries.itemOptions` → `GET /api/app/purchase/items/options` (backend `requireAnyPerm` of the three PO `*:write` keys). The picker sits inside the PO editors, which are already gated.
6. FG list → `AddRmRoleDialog`, role remove, trash → `POST|DELETE /inventory/fg/:slug/rm-role`, `DELETE /inventory/fg/:slug`. RM list mirrors this with `AddFgRoleDialog`. Role controls need the key of the other menu (`rm:write`, `rm:delete`, `fg:write`, `fg:delete`); the backend rechecks both (`ITEM_ROLE_FORBIDDEN`).
7. FG Supplier & Harga dialog (`fg-suppliers-dialog.tsx`, `item-suppliers-dialog.tsx`) → `GET|PUT /inventory/fg/:slug/suppliers` (read `inventory:fg:read`, write `inventory:fg:write`, per the service comment). The RM form keeps its own supplier picker.
8. FG and RM import preview and the bulk print builders (`fg-print.ts`, `rm-print.ts`, issuance prints) → `@/lib/utils/print-report`, which escapes every cell through `escapeHtml`.
9. `itemErrorMessage` (`apps/web/src/lib/utils/error.ts`) and the item cache helpers (`rm-cache.ts`): fixed Indonesian text per error code, no request.

The `me/sso` and `integration-client` SSO files in the range came from the `main` merge. A separate evidence file covers them (`docs/reviews/2026-11-16-erp-sso-provider-fe-security.md`).

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Coverage (owasp.md)

- Idempotency: found, correct. `RequestPurchaseOrderGeneralReceiptSchema` and the reverse schema carry `idempotency_key`. `useOpenCycleKey` (`apps/web/src/features/purchase/po/receipt/use.general-receipt.ts`) keeps one key per dialog open, keeps it for a retry of the same payload, creates a new key when the payload changes, and renews it on success and on each reopen (FS10). The key is built in the mutation function, not per render or per click. No other new request schema in the range has `idempotency_key`.
- Race conditions: not found in the browser. The two dialogs stay open while the request runs and show the error below the form; a 409 refreshes the PO detail. The server holds the PO lock and the open-quantity check (IM25, N3). A disabled button is UX only.
- N+1: not found. The picker is one `GET /purchase/items/options` per supplier and search. The suppliers dialogs fetch one item with `skipToken` while closed (FD10). No API call per row or in a loop (FD06).
- A01 Access control / API1 / API5: not found. Route guard, `<Can>` or `has()`, and the `perm:` on the sidebar entry match the backend key for every new screen and control (entry points 1–7). Keys come from `PERMISSIONS`. No inline super-admin logic. The backend is the authority; "verify after merge" is closed because the `be` routes are present in this branch.
- A02 Misconfiguration / API8: n/a — no env, proxy, or header change; no `VITE_*` value added.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — `crypto.randomUUID()` creates idempotency keys only; no secret in the browser.
- A05 Injection: not found. No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or `document.write` in the added lines (grep 6a–6i, 6154 lines). Print builders pass cells through `escapeHtml`. The only added external link is the SSO launch link (`http:`/`https:` check, `rel="noopener noreferrer"`, reviewed in the SSO evidence file).
- A06 Insecure design / API6: not found. No owner, role, status, or total goes to the API as an authority. Quantities are text in the form and rechecked by the server (IM25). The open quantity shown comes from the response. FG and RM role actions send no role list; the server derives roles.
- A07 Authentication / API2: not found. No token in a URL, storage, log, or query key. No change to `api.ts`, `auth.guard.ts`, or the refresh flow.
- A08 Data integrity: not found. Services call `apiFetch` with shared DTOs (`@erp/shared`); no local wire mirror was added. Parity gate: 0 error, 0 warn.
- A09 Logging and alerting: n/a — no `console.*` added.
- A10 Exceptional conditions: not found. `itemErrorMessage` maps known item codes to fixed texts and leaves other server messages unchanged. No `error.stack`, no object dump. A 409 shows a fixed message.
- API3 Object properties: not found. The new DTOs carry no secret field. Delete and restore bodies are empty.
- API4 Resource consumption: not found. List page size choices stay at 100 or below (L129). No polling, loop, or upload added.
- API7 Function-level authorization: not found. Trash, restore, and clean sit behind `inventory:item:delete` in the UI and the backend.
- API9 Inventory: closed — every new service path has a route in `apps/api` (entry points 1–7).
- API10 Third-party APIs: n/a — the browser calls only the ERP API.

## ✅ Checked, no issue

- Authorization: guard + `<Can>`/`has()` + sidebar `perm` for the Barang Umum screen; PO general receipt and reverse controls follow `poPermission`; keys match the backend `requirePerm` / `requireAnyPerm`.
- Tokens: no Web Storage, no server-side store write, no URL token (grep clean).
- Integrity: no authority fields; idempotency key lifecycle correct; URLs hold slugs, search text, filters, sort, and paging only (SKU and name search is not personal data, FS11).
- Rendering: no `dangerouslySetInnerHTML`; print builders escape values.
- Destructive actions (trash, empty trash, role remove) use `ConfirmDialog` (FF08); the Trash view hides create.
- Uploads and downloads: the import previews and CSV exports go through existing services; no `exportToCSV` use, no client file name used as a path.
- Dependencies: none added, so `bun audit` is not needed.
