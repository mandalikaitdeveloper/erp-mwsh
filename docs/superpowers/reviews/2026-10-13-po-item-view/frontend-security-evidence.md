# Frontend Review Evidence — PO Lifecycle Item View

Plan: `docs/superpowers/plans/2026-10-13-po-lifecycle-item-view.md` (Task 12)
Reviewed range: `f9848a4f..HEAD` (`apps/web/src/features/purchase/po`): `po-view-mode.ts`, `po-line-groups.ts`, `po.service.ts` (`listLines`), `po.queries.ts` (`lines`), `use.po.ts` (`toPurchaseOrderLineQuery`, `usePurchaseOrderLinesQuery`, `usePurchaseOrderViewMode`), `components/po-view-mode-toggle.tsx`, `components/po-line-table.tsx`, `components/index.tsx`.
Reviewer: Claude Code (inline executor), skills `frontend-security-review` + `frontend-code-review`.

Scope: apps/web — per-item view of the Purchase Order lifecycle list plus a per-user view-mode preference.

## frontend-security-review

| Check | Result | Evidence |
|---|---|---|
| Authorization (delegated to rbac-permissions) | PASS | No new route. The existing lifecycle routes keep their `requirePurchaseOrderCapability(..., "read")` guard. PO links and Detail actions are gated by `hasAll(purchaseCapabilityPermissions(category, "read"))`, and the BE `GET /purchase/po/lines` enforces `requireAnyPerm` plus category scoping. |
| Token / credential storage | PASS | `localStorage` holds only `"po"` or `"item"` under `purchase.po.view-mode.v1:<userId>` (opaque user id). Reads are narrowed with Zod `safeParse`; blocked storage falls back to `"po"`. No auth data is touched. |
| Redirect safety | PASS | Navigation only via typed `<Link to="/purchase/po/$slug" params>`; no query-string-driven redirect. |
| Untrusted content | PASS | No `dangerouslySetInnerHTML`. Line `notes`, RM names and supplier names render as React text (and in the `title` attribute). |
| Client-trust boundary | PASS | The UI hides links as UX only; the backend remains the boundary. |
| Auth error contract | N/A | `apiFetch` / refresh flow unchanged. |
| `VITE_*` secrets | N/A | No new env vars. |

Findings: none.

## frontend-code-review

SOP gate: F005 (no local wire schema; the only local schema is the UI enum `"po" | "item"`), F007 (no coerce), F001/F006 (no `any`, no casts; storage narrowed with `safeParse`), F002/F004 N/A (no mutations), FS1 and FL1–FL3 (no cross-feature service import; layer direction kept), FN1 (leaf-prefix names), F003 advisory (`index.tsx` 288 lines, `po-line-table.tsx` 179, `po-view-mode-toggle.tsx` 40). Explicit service return types are in place. The lines query key sits under `purchasePoKeys.all`, so existing PO mutations invalidate it.

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Suggestion (accepted by user) | Browser verification was skipped at the user's choice, so nothing yet proved the line table renders correctly. Unproven: PO info on group starts only, the "Lanjutan" badge, the continuation note, and permission-gated links. | Added `apps/web/src/test/purchase/po/components/po-line-table.test.tsx` (3 tests). Written after the code, so validated by mutation: forcing `isStart` to always return `true` failed the grouping test, and restoring the code (`git diff` empty) made it pass again. |
| 2 | Nit (no change) | `usePurchaseOrderViewMode()` also runs on the Draft page, since hooks run before the mode branch; this costs one unused `localStorage` read on mount. | Kept: it preserves mode-independent hook order; cost is negligible. |
| 3 | Nit (no change, pre-existing) | Stray comment `// Wait, let's look at how usePurchaseOrderTableState is implemented.` in `use.po.ts` now sits just after the new hooks. | Not introduced by this change; left untouched (surgical-change rule). |

Remediation: finding 1 was fixed with the component test above; findings 2–3 need no change.

Re-review: `bunx vitest run --config vitest.ui.config.ts src/test/purchase/po/components/po-line-table.test.tsx` → 3 pass. `bun run gate` (apps/web) → exit 0 (conventions 0 error; arch 4 files / 9 tests; typecheck clean; logic 169 files / 1176 tests).

Browser verification: skipped — not requested (user answered "no" at the Task 10 gate).

## Post-review update (Task 13 whole-branch review fixes)

The changes below were approved by the user and re-reviewed against this checklist:

- `po-line-table.tsx` / `PurchaseOrderLineTable` renamed to `po-item-view-table.tsx` / `PurchaseOrderItemViewTable`, along with the test file. The table rows above refer to the old names.
- `purchase/po/{local,import,fragrance}/index.tsx` loaders now prefetch the per-PO list only when `readPurchaseOrderViewMode(user.id) === "po"`. Security re-check: the value read from `localStorage` only chooses whether to prefetch; it is Zod-validated and is never sent to the API or used in a redirect. Route guards (`beforeLoad`) are unchanged.
- The ETA column shows only `estimated_arrival_date`, matching PO detail.
- `usePurchaseOrderViewMode` returns `state.mode` directly; the redundant read is removed.

Re-review: `bunx vitest run src/test/purchase/po/routes.test.ts` → 17 pass (3 new loader tests, RED first). `bunx vitest run --config vitest.ui.config.ts src/test/purchase/po/components/po-item-view-table.test.tsx` → 4 pass (ETA test RED first). `use.po-view.test.tsx` → 4 pass. `bun run typecheck` exit 0. The final gate results are recorded in `verification.md`.

Status: PASS
