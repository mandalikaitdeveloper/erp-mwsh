# Frontend security review: purchase draft flexibility, track fe-basis (T15–T18)

Self-review of the author (Sonnet 5.5). It does not close the CODE review gate.

Scope: apps/web/src/features/purchase/po (draft-action, merge, split, supplier-change, components, po-blocker-text), apps/web/src/features/forecast/recommendation/components, apps/web/src/app/(application)/purchase/po (`$slug/split`, `$slug/supplier`, `merge/`); range 1a4119ea32..HEAD
Skill: frontend-security-review

Findings:
1. apps/web/src/features/purchase/po/split/split.service.ts:15 and :20, supplier-change/supplier-change.service.ts:16, :21, :26 (FS, path segment): the five calls put `slug` into the path without `encodeURIComponent`. The older `po.service.ts` encodes it. A slug with `/`, `..`, `?`, or `#` would change the request path. Severity: low. The backend still checks every route.

Remediation:
1. Accepted and fixed. All five calls use `encodeURIComponent(slug)`. Two new tests (split and supplier-change service) send the slug `a/../b?c` and expect the encoded path. Both failed first, then passed.

Checked, no issue:
- Authorization (FS01): the three routes have a `beforeLoad` with `requireAnyPurchaseOrderCapability(..., "read")`. `DraftActionFrame` checks `poPermission(category, "write")` and the `DRAFT` status. The list action "Gabungkan" needs the write key of every selected row. The detail menu needs the `draft` bundle of the PO category, which is stricter than the backend `:write` key. All layers are UX only. The backend `requireAnyPerm(write keys)` and the service check of each category are the authority (api.md → Endpoints). Super admin comes from `usePermissions().has`.
- Supplier change has two categories (BR6): the page track must disable a supplier whose category the user cannot write. The basis has no picker yet. Verify after merge in the page track. The server answers 403 for it, and `draftActionAlertOf` shows the category text.
- Tokens and session (FS02): no Web Storage, no token, no `import.meta.env`, no `window.location`, no `console.*` in the reviewed files.
- Transport (FS07): every call goes through `apiFetch` in a `*.service.ts`.
- Integrity (FS09, FS10, FS12): the three writes use `useCommandOutcome` with an attempt slot. One `idempotency_key` per attempt; a resend sends the first body with the first key; only the post-replay codes unlock the page; the identity is read at each send. The previews are read-only and carry no key. Tests of the three hooks cover this. No total, status, or owner goes to the API as an authority.
- Personal data in URLs (FS11): search params hold line, draft, and PO slugs, the main slug, and the split kind. Each list has a cap and a length limit in its zod schema. The path holds the PO slug only.
- XSS (FS03): no `dangerouslySetInnerHTML`. The new history sentences and notes render as React text. The merge target parsed from the note is shown as text only.
- Errors (FS06): `draftActionAlertOf` shows fixed Indonesian texts, the backend message of a 409, or blocker causes from a schema-parsed body. No stack and no object dump.
- Preview (FS12 race): the three previews pass through `useDraftActionPreview` (300 ms settle, answer stored under its own input key). An older answer never shows.
- Dependencies: no package added.

Re-review: after the fix, `bun run --cwd apps/web test:logic src/test/purchase/po src/test/forecast/recommendation` passed (112 files, 1538 tests). `bun run --cwd apps/web test:ui` for the same paths passed (115 files, 1808 tests). `bun run --cwd apps/web typecheck:heap` passed. Scan with base a26f39deb5 (merge base of origin/staging): `security-quality: PASS (86 changed files, 1 security scope(s))`.

Status: PASS
