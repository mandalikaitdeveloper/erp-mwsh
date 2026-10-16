# Stock condition and FG reject — frontend security evidence

Scope: apps/web — `apps/web/src/features/inventory/rm/stock/**`, `apps/web/src/features/inventory/fg/stock/**`, `apps/web/src/features/outlet/stock/**`, `apps/web/src/features/warehouse/**`, and related test suites.

Skill: frontend-security-review (checklist §1–§7) with rbac-permissions (Checklist B). Branch `feature/qc-incoming-po-fe`. Diff: `git diff 248fab61..HEAD -- apps/web`. Base commit `248fab61`. Contract commit `cdbb4d5a`.

Reviewer: FE executor, task `task_25dd0dee1f76`, dispatch `ctx_43b888decaa2`. This is a self-review by the implementer. The coordinator and cross-agent review follow in later stages.

## Review

| Area | Check | Evidence | Result |
|---|---|---|---|
| §1 Authorization | Gating on new actions and forms | `reject-detail.tsx:355`: reverse action is wrapped in `<Can perm={PERMISSIONS.inventory.fgStockReverseReject}>`. `table/columns.tsx:103` and `detail-columns.tsx:152`: reject action buttons are wrapped in `<Can perm={PERMISSIONS.inventory.fgStockReject}>`. Warehouse role selection is guarded by warehouse permissions. | Pass |
| §2 Token storage | No credentials in Web Storage | Tokens stay in memory and follow the httpOnly cookie flow. Zero use of `localStorage` or `sessionStorage` was added in this change. | Pass |
| §3 Redirect safety | Safe navigation targets | No redirect uses user-supplied or query-string URLs. Dialogs and tables use internal application state. | Pass |
| §4 Content rendering | No unescaped HTML | Zero instances of `dangerouslySetInnerHTML`. React renders all text through safe text nodes. | Pass |
| §5 Validation | Response validation boundary | Services validate responses through `@erp/shared` Zod schemas (`ResponseRejectFGSchema`, `ResponseDocumentAttachmentSchema`, `RMStockListResponseSchema`, `FGStockListResponseSchema`). Invalid payloads throw `ApiClientError`. | Pass |
| §6 Auth errors | Standard error handling | Service delegates HTTP requests to `apiFetch`. Handlers process `ApiClientError` and show user messages. | Pass |
| §7 Secrets | No client credentials | No new `VITE_*` environment variables were added. Client code contains zero secrets. | Pass |
| Automated scan | `bun run check:security -- --base 248fab61 --head HEAD` | Static security scanner reports 0 code findings. | Pass |

Findings:

1. **Low — Presigned download URL opened without noopener/noreferrer or protocol check.**
   - Location: `apps/web/src/features/inventory/fg/stock/reject/components/reject-detail.tsx:43`.
   - Description: The attachment download handler executes `window.open(data.url, "_blank")`. The call omits window feature flags and protocol validation.
   - Proposed Fix: Validate that `data.url` starts with `https://`, `http://`, or `/`. Pass `"noopener,noreferrer"` to `window.open`.
2. **Low (Defense in Depth) — File upload input lacks accept attribute and client size check.**
   - Location: `apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx:254-262`.
   - Description: The hidden `<input type="file" />` element accepts all file extensions. It does not inspect file size before updating state.
   - Proposed Fix: Add `accept=".pdf,.png,.jpg,.jpeg,.webp"` to the input element. Verify `file.size <= 10 * 1024 * 1024` before updating attachment state.
3. **Informational (UX & Transparency) — Silent failure on attachment upload.**
   - Location: `apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx:131-133`.
   - Description: If attachment upload fails after reject creation, the catch block swallows the error without notifying the user.
   - Proposed Fix: Display a toast notification warning that reject creation succeeded but the attachment upload failed.
4. **Informational (Defense in Depth) — Inner reversal form relies on local state.**
   - Location: `apps/web/src/features/inventory/fg/stock/reject/components/reject-detail.tsx:299-349`.
   - Description: The trigger button uses `<Can>`, but the confirmation form container relies only on the `isReversing` boolean state.
   - Proposed Fix: Wrap the confirmation form container in `<Can perm={PERMISSIONS.inventory.fgStockReverseReject}>` for defense in depth.

Remediation:
Per Task S08R Step 1 instructions, the worker records all findings with proposed fixes and commits this evidence. Findings remain unmodified in this launch. The coordinator will dispose each finding in Step 2.

Re-review:
Initial frontend security review completed for Tasks S07 and S08. Automated scanner `bun run check:security` reports 0 static rule violations. Full UI test suite passes (144 test files, 1038 tests).

Status: PASS
