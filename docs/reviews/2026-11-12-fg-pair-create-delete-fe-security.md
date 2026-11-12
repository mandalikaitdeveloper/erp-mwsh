# Frontend security evidence — FG pair at create and delete option (fe track)

Plan: `docs/plans/2026-11-12-fg-pair-create-delete-option.md`, tasks T6–T8.
Diff: `git diff 5bf23e33..69462d31 -- apps/web/src` (commits `f82148b3`, `b87f7063`, `69462d31`).
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The CODE review by another model family follows.

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg (Tambah Produk RM Pasangan block, delete dialog, service, hooks), apps/web/src/components/ui/dialog/dialog.confirm.tsx (optional children slot)
Findings: none.
Remediation: not needed.
Re-review: `bun run check:security` after the commit of this file (see the plan ledger row `security | fe`).
Status: PASS

## Entry points reviewed: 2

1. **Tambah Produk** → `CreatePairedRmFields` → `useFormInventoryFG().create` → `fgService.create` → `POST /api/app/inventory/fg` (`requirePerm(inventory:fg:write)`; with `paired_rm` the controller checks `inventory:rm:write`, `forecast:recipe:write`, and `inventory:rm:read` in mode `EXISTING`). The block shows only with the same keys (`usePermissions().hasAll`, keys from `PERMISSIONS`); **Hubungkan RM yang ada** only with `inventory:rm:read`; the proposal query uses `skipToken` otherwise.
2. FG row action **Hapus Produk** → `FGRowActions` (checkbox **Hapus RM pasangan juga**) → `useActionInventoryFG().remove` → `fgService.softDelete(slug, { trashPairedRm })` → `DELETE /api/app/inventory/fg/:slug?trash_paired_rm=` (`requirePerm(inventory:fg:delete)`, `validate("query", QueryFGDeleteSchema)`). Route side verified against the real route on this branch.

## ✅ Checked, no issue

- Authorization (FS01): no new route or sidebar entry; the delete action keeps its `inventory:fg:delete` gate; the create block mirrors the backend keys.
- Tokens and session (FS02, FA07): no Web Storage, no token in a URL or query key.
- Transport (FA02, FS07, FS08): every call goes through `apiFetch` in `fg.service.ts`; the delete sends `trash_paired_rm` as a search param only when the dialog has a live pair.
- Env and bundle (FS05): no new `VITE_*` value.
- Rendering (FS03): RM and FG names render as React text; no `dangerouslySetInnerHTML`; the `ConfirmDialog` `children` slot renders React nodes only.
- Redirects (FS04): none.
- Errors (FS06): a pair refusal shows `ApiClientError.message` at the block; other errors keep the existing toast path.
- Integrity (FF05, FS09, FS10, FS11): the create body carries only `paired_rm` = `{ mode, rm_slug }`; the server derives the RM. The delete option is a user choice that the server validates; the default stays the old behavior. No `idempotency_key` in the contract (master data; a repeat create answers 400 for the taken code).
- Uploads, downloads, dependencies: none changed (`verify-greps` no hit, 438 added lines).

## Coverage (owasp.md)

- Idempotency: not found — master data; the create button disables while pending; the server refuses a second FG with the same code.
- Race conditions: not found — two creates that link one RM: the backend leaves one FG (T3 test); the client shows the refusal at the block.
- N+1 (HTTP): not found — one proposal request per typed code (debounced, `take: 1`); exact call assertions in `fg.service.test.ts` and `use.fg-trash.test.tsx` (FQ07).
- A01 Access control: not found — UI gates mirror the backend keys; the backend is the boundary.
- A02 Misconfiguration: n/a — no config change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret handling change.
- A05 Injection: not found — React text rendering only.
- A06 Insecure design: not found — the release needs an explicit unchecked box; the checkbox resets to on at each open.
- A07 Authentication: n/a — no session change.
- A08 Data integrity: not found — the response is the saved value; FG and RM caches refresh after a delete.
- A09 Logging: n/a — no client logging.
- A10 Exceptional conditions: not found — every error path shows a message.
- API1–API10: covered by the backend evidence `docs/reviews/2026-11-12-fg-pair-create-delete-be-security.md`.
