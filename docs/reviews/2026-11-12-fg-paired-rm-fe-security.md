# Frontend security evidence — FG paired RM link (fe track)

Plan: `docs/plans/2026-11-11-fg-paired-rm-link.md`, tasks T8–T10.
Diff: `git diff bb9d2fd6..5f9e4d0e -- apps/web/src` (commits `a8cc1d00`, `86bc6fe3`, `5f9e4d0e`).
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The CODE review by another model family follows.

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg (Edit FG dialog, RM Pasangan section, service, hooks), apps/web/src/features/inventory/rm (RM edit form, RmPicker, service, queries), apps/web/src/lib/utils/error.ts
Findings: none. One info note for the CODE review (not a security finding): after a pick in the RmPicker, the confirm title names the RM slug, not its name (`paired-rm-section.tsx`, the picker **Hubungkan** button).
Remediation: not needed.
Re-review: `bun run check:security` after the commit of this file: `security-quality: PASS (87 changed files, 2 security scope(s))`.
Status: PASS

## Entry points reviewed: 3

1. Edit FG dialog → `PairedRmSection` → `useActionFGPairRm` → `fgService.pairRm` → `POST /api/app/inventory/fg/:slug/paired-rm` (`requirePerm(inventory:fg:write)`; the controller checks `inventory:rm:write`, `forecast:recipe:write`, and `inventory:rm:read` in mode `EXISTING`). The UI shows the actions only with the same keys (`usePermissions().hasAll`, keys from `PERMISSIONS`).
2. `PairedRmSection` → `useFGPairedRmProposal` and `RmPicker` → `inventoryRmQueries` → `rmService.list` → `GET /api/app/inventory/rm` (`requirePerm(inventory:rm:read)`). No request without `inventory:rm:read` (`skipToken`).
3. Edit FG and Edit RM forms → existing update hooks → `PATCH /inventory/fg/:slug` (`inventory:fg:write`), `PUT /inventory/rm/:slug` (`inventory:rm:write`). The forms only map the 422 `PAIR_UNIT_LOCKED` message to a field.

## ✅ Checked, no issue

- Authorization (FS01): no new route or sidebar entry; the section lives in the Edit FG dialog, which the FG list already gates with `inventory:fg:write`. The action keys match the backend route and controller. Route side verified against the real route (the `be` track is on this branch).
- Tokens and session (FS02, FA07): no Web Storage, no token in a URL or query key, no server-side store write.
- Transport (FA02, FS07, FS08): every call goes through `apiFetch` in a service; no new `fetch`.
- Env and bundle (FS05): no new `VITE_*` value.
- Rendering (FS03): RM and FG names render as React text; no `dangerouslySetInnerHTML`, no print builder change, no `href` from user data.
- Redirects (FS04): none.
- Errors (FS06): the section shows `ApiClientError.message` or a fixed Indonesian message in an `Alert`; no stack, no `console.*`.
- Integrity (FF05, FS09, FS10, FS11): the body carries only `mode` and `rm_slug`; the server derives the new RM from the locked FG. The shared request schema has no `idempotency_key`: a repeat answers 409 `FG_ALREADY_PAIRED` (backend AB13). The proposal query key holds the FG code (a business code, no personal data).
- Uploads, downloads, dependencies: none changed.

## Coverage (owasp.md)

- Idempotency: not found — no `idempotency_key` in the contract by design (master data); `ConfirmDialog` disables its button while pending, and the backend refuses a repeat with 409.
- Race conditions: not found — two tabs that pair at once: the backend locks and answers 409 to the second (AB12, AB13); the client shows the message.
- N+1 (HTTP): not found — one proposal request per open dialog (`take: 1`), the picker pages with `take: 50`; exact call assertions in `use.fg-paired-rm.test.tsx` and `fg.service.test.ts` (FQ07).
- A01 Access control: not found — UI gates mirror the backend keys; the backend is the boundary.
- A02 Misconfiguration: n/a — no config change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret handling change.
- A05 Injection: not found — React text rendering only.
- A06 Insecure design: not found — the client sends no authority field.
- A07 Authentication: n/a — no session change.
- A08 Data integrity: not found — the response FG is the saved value; caches are invalidated after success.
- A09 Logging: n/a — no client logging.
- A10 Exceptional conditions: not found — every error path shows a message; the dialog closes and the section keeps its state.
- API1–API10: covered by the backend security evidence `docs/reviews/2026-11-12-fg-paired-rm-be-security.md`.
