# Stock condition and FG reject — frontend security evidence

Scope: apps/web — `apps/web/src/features/inventory/rm/stock/**`, `apps/web/src/features/inventory/fg/stock/**`, `apps/web/src/features/outlet/stock/**`, `apps/web/src/features/warehouse/**`, and related test suites.

Skill: frontend-security-review (checklist §1–§7) with rbac-permissions (Checklist B). Branch `feature/qc-incoming-po-fe`. Diff: `git diff 248fab61..HEAD -- apps/web`. Base commit `248fab61`. Contract commit `cdbb4d5a`.

Reviewer: FE executor, task `task_25dd0dee1f76` / `task_dd702c0216d3`, dispatch `ctx_43b888decaa2` / `ctx_bbeae823cbe9`.

## Review

| Area | Check | Evidence | Result |
|---|---|---|---|
| §1 Authorization | Gating on new actions and forms | `reject-detail.tsx:355`: reverse action is wrapped in `<Can perm={PERMISSIONS.inventory.fgStockReverseReject}>`. `table/columns.tsx:103` and `detail-columns.tsx:152`: reject action buttons are wrapped in `<Can perm={PERMISSIONS.inventory.fgStockReject}>`. Warehouse role selection is guarded by warehouse permissions. | Pass |
| §2 Token storage | No credentials in Web Storage | Tokens stay in memory and follow the httpOnly cookie flow. Zero use of `localStorage` or `sessionStorage` was added in this change. | Pass |
| §3 Redirect safety | Safe navigation targets | No redirect uses user-supplied or query-string URLs. Dialogs and tables use internal application state. Presigned URLs are validated for `https:` or `http:`. | Pass |
| §4 Content rendering | No unescaped HTML | Zero instances of `dangerouslySetInnerHTML`. React renders all text through safe text nodes. | Pass |
| §5 Validation | Response validation boundary | Services validate responses with shared Zod schemas (`ResponseRejectFGSchema`, `ResponseDocumentAttachmentSchema`, `ResponseDocumentAttachmentDownloadSchema`). Malformed payloads throw `ApiClientError` with status 502. | Pass |
| §6 Auth errors | Standard error handling | Service delegates HTTP requests to `apiFetch`. Handlers process `ApiClientError` and show user messages via `errorAtom`. | Pass |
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

## Coordinator disposition (S08R Step 2)

- **F1 Accepted.** `reject-detail.tsx` download handler: parse `data.url` with `new URL()`; open it only when the protocol is "https:" or "http:"; call `window.open(url, "_blank", "noopener,noreferrer")`. Reason: `z.url()` accepts any URL scheme, including `javascript:`.
- **F2 Accepted with correction.** `reject-dialog.tsx` file input: `accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"`; reject a file larger than 50 MiB (`50 * 1024 * 1024` bytes, contract §10) before it enters state, with a visible inline error. Do not use 10 MiB. The server stays authoritative.
- **F3 Accepted and extended.** `reject-dialog.tsx` attachment upload catch and `reject-detail.tsx` download catch must not swallow errors silently: show a toast with the project toast helper (upload: the reject was saved but the attachment failed; download: the file could not be opened).
- **F4 Rejected.** The confirmation form is reachable only through state set by the `<Can>`-gated button, and the server enforces `inventory:fg-stock:reverse-reject` (S06). A second `<Can>` adds no protection.
- **C1 (coordinator, medium).** `apps/web/src/test/rbac/permission-scopes.test.ts` fails because `apps/web/src/features/rbac/permission/permission-scopes.ts` does not classify the new keys `inventory:stock-condition:read`, `inventory:fg-stock:reject`, and `inventory:fg-stock:reverse-reject`. Add them to the correct inventory scope(s) following the existing pattern in that file. Do not edit the test.

Remediation:
- Finding F1: Implemented `getSafeDownloadUrl` in `reject-guards.ts`. `reject-detail.tsx` validates protocol and opens with `"noopener,noreferrer"`. Tested in `reject-guards.test.ts`.
- Finding F2: Implemented `validateRejectAttachment` in `reject-guards.ts`. Enforced 50 MiB limit and MIME/extension whitelist with visible inline error. Tested in `reject-guards.test.ts`.
- Finding F3: Added error notification via `errorAtom` for attachment upload failure in `reject-dialog.tsx` and download failure in `reject-detail.tsx`.
- Finding F4: Rejected by coordinator (defense in depth on already gated state and enforced by server).
- Finding C1: Classified `inventory:stock-condition:` under `inventory-stock-condition` scope in `permission-scopes.ts`. `permission-scopes.test.ts` turned GREEN.

Re-review:
Continuation launch verified all applied fixes. `bun run gate` and `bun run test:ui` pass with 0 failures. `bun run check:security -- --base 248fab61 --head HEAD` reports 0 findings across changed files.

## Re-review after code-fe r2–r6

Skill: frontend-security-review (checklist §1–§7), with rbac-permissions Checklist B for §1. Reviewer: integration worker, task `task_7a27bb47442c`, dispatch `ctx_0d0cd0a3ae6c`. Range: `git diff 3a6925e7..464ab2f4 -- apps/web`. File paths are under `apps/web/src/features/inventory/fg/stock/`.

Security-relevant changes after r1, at HEAD `464ab2f4`:

| Change | Location | Introduced | Check |
| --- | --- | --- | --- |
| URL guard for the attachment download | `reject/components/reject-guards.ts:32` (`getSafeDownloadUrl`), `reject/components/reject-detail.tsx:46-48` | `b8df470d` | Only `https:` and `http:` URLs open, with `"noopener,noreferrer"`. `javascript:` and `data:` URLs do not open. |
| Upload type and size check | `reject/components/reject-guards.ts:4`, `:50` (`validateRejectAttachment`), `reject/components/reject-dialog.tsx:274`, `:278` | `b8df470d` | The input has an `accept` allowlist. A file above 50 MiB, or with no allowed MIME type and extension, does not enter state. The API checks the content. |
| 120-character attachment title | `reject/components/reject-dialog.tsx:138` | `81a3b1b7` | `title` passes `RequestDocumentAttachmentSchema`. The file keeps its original name. Test: `src/test/inventory/fg/stock/reject/reject-dialog.test.tsx:66` (commit `da23e160`). |
| Reverse idempotency key | `reject/use.reject.ts:90-108`, `:135-140`, `:150` | `7caee011` | The hook owns the key. A retry with the same payload sends the same key. A changed payload or a success makes a new key. |
| Permission gate of the reject history | `components/index.tsx:93` (`<Can allOf={[fgStockRead, fgStockReject]}>`) | `d8bd89f3` | Matches the API: `GET /rejects` requires `inventory:fg-stock:read` and `inventory:fg-stock:reject` (`apps/api/src/modules/application/inventory/fg/stock/reject/reject.route.ts:39`). The FE gate is UX only. |
| Response parsing | `reject/reject.service.ts:21-27`, `:35-36`, `:42-105` | `3a6925e7`, `7caee011` | Each response passes a shared Zod schema. A failed parse throws `ApiClientError(502)`. The list `query` uses `QueryRejectFGSchema` without a forced cast. |

Changes in this integration task (`464ab2f4`): the Jakarta default date, the search placeholder, and the required `reason` type for `deleteAttachment`. They do not change a security boundary. `deleteAttachment` still has no UI consumer.

| Area | Result | Evidence |
| --- | --- | --- |
| §1 Authorization | Pass | The new gate matches the API `requirePerm`. The reverse action stays in `<Can perm={PERMISSIONS.inventory.fgStockReverseReject}>` (`reject/components/reject-detail.tsx:370`). |
| §2 Token storage | Pass | The range adds no `localStorage` or `sessionStorage` use. |
| §3 Redirect safety | Pass | The only external navigation is the guarded `window.open`. The range adds no `navigate`, `window.location`, or `href` from user input. |
| §4 Content rendering | Pass | The range adds no `dangerouslySetInnerHTML` or `innerHTML`. |
| §5 Client-trust boundary | Pass | The dialogs handle mutation errors (`handleApiFormError`, `errorAtom`). The API stays authoritative for file content, quantity, and date. |
| §6 Auth error handling | Pass | All calls use `apiFetch`. The range adds no ad-hoc refresh. |
| §7 Env and secrets | Pass | The range adds no `VITE_*` variable. |

Command: `git diff 3a6925e7..464ab2f4 -- apps/web | grep -E "^\+" | grep -E "localStorage|sessionStorage|dangerouslySetInnerHTML|VITE_|window\.location|navigate\(|href=|window\.open|innerHTML|eval\("` returned no line (exit 1).

New findings: none.

Status: PASS

## Coordinator note after integration C (89ab3f29)

Commit 89ab3f29 changes `reject-dialog.tsx` (the file picker becomes a focusable Button that opens the hidden file input through a ref) and both `adjust-dialog.tsx` files (non-field API errors are shown in the dialog). The file type, 50 MiB size check, 120-character title, URL guard, permission gating, and idempotency keys are unchanged. The displayed error text comes from the API `message` and React renders it as text. No new security finding. The whole-branch Codex review covers this commit. Status: PASS
