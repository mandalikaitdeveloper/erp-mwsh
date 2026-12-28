# Frontend security review: purchase draft flexibility, track fe-supplier (T42)

Self-review of the author (Sonnet 5.5). It does not close the CODE review gate.

Scope: apps/web/src/features/purchase/po/supplier-change (form schema, `components/`), apps/web/src/features/purchase/po/draft-action (reused), apps/web/src/app/(application)/purchase/po/$slug/supplier.tsx; range d98af10130..HEAD
Skill: frontend-security-review

Entry points reviewed: 1 (Ganti Supplier page → `useActionSupplierChange` → `supplier-change.service.ts` → `POST /api/app/purchase/po/:slug/supplier-change`; reads: `supplier-options`, `supplier-change/preview`). The API routes are not in this worktree yet (be-supplier track): the route-side items are "verify after merge".

Findings:
1. apps/web/src/features/purchase/po/supplier-change/components/supplier-change-form-body.tsx:146 (FS12, FF08): "Batal" left the page with the lost-answer state open. With an input made, the dialog said only "Buang perubahan?". The key and body of the first attempt live in this page only, so a leave dropped them without a warning. A new visit then sent a new key for a command that may have committed. Severity: low. The `expected_version` check of the backend still stops a double change, and a changed state answers `STALE_PURCHASE_ORDER_VERSION`.

Remediation:
1. Accepted and fixed. While the outcome is uncertain, "Batal" always opens the dialog "Tutup tanpa memastikan status?" with the hint to check the PO detail first (same wording model as the tracking shipment form). "Tutup" calls `change.discard()`; a send that still runs refuses the discard and the page stays. New test "Batal while the answer is lost asks before it drops the key (FS12)" failed first (dialog title was "Buang perubahan?"), then passed.

Checked, no issue:
- Authorization (FS01): the route has `beforeLoad` `requireAnyPurchaseOrderCapability(..., "read")`. `DraftActionFrame` checks `poPermission(category, "write")` and status `DRAFT` before it renders the body. A category without write on the new supplier answers 403, shown as the category text by `draftActionAlertOf` (ui.md → Messages). The page is a sub-page: no sidebar entry and no `<Can>` needed (the frame gates the whole body). Keys come from `poPermission`, no raw string. Verify after merge: the backend `requirePerm` keys on the three routes (`:write` of the old and the new category).
- Tokens and session (FS02): no Web Storage, no token, no `import.meta.env`, no `window.location`, no `console.*`.
- Transport (FS07): all calls go through `apiFetch` in `supplier-change.service.ts`; the path slug uses `encodeURIComponent`.
- Redirects (FS04): the only navigation is to `/purchase/po/$slug` with a slug from the loaded PO or the response; no user value.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or built `href`. Supplier names, item names, notes, and labels render as React text.
- Errors (FS06): a refusal shows fixed Indonesian texts, blocker causes, or the backend message. No stack, no object dump.
- Integrity (FS09, FS10, FS12): the write goes through `useCommandOutcome`. One `idempotency_key` per attempt; "Kirim Ulang" sends the first body and key; only the post-replay codes unlock the form; the fieldset is disabled while saving or uncertain. The body holds `expected_version`, supplier slug, line slugs, target (slug and version of a draft the preview returned), and note. No total, status, or owner is sent. The totals and the price in "Dampak" and "Ringkasan" are the preview response (display only).
- Client trust: the form-only fields (`line_slugs`, `target_choice`) become the wire body in `toSupplierChangeRequest`; the note is trimmed and the backend validates it again.
- Personal data in URLs (FS11): the search param holds line slugs only; the path holds the PO slug.
- HTTP N+1 (FD06): the preview is one POST for the whole input (300 ms settle); supplier options are one GET. No call per row.
- Dependencies: no package added.

Coverage:
- Idempotency and race: double submit blocked by the outcome layer (the key per attempt, `locked` guard in `submit`); the lost answer keeps key and payload, and a leave now asks first.
- Stale data: `expected_version` of the loaded PO in every write and preview; a stale answer shows "Muat Ulang".
- Injection and output: React text only.

Re-review: after the fix, `bun run --cwd apps/web test:ui src/test/purchase/po` passed (105 files, 1366 tests). `bun run --cwd apps/web test:logic src/test/purchase/po` passed (106 files, 1315 tests). `bun run --cwd apps/web typecheck:heap` passed. `bun run --cwd apps/web check:conventions` passed (0 error, 7 warn, none in this track). Scan with base a26f39deb5 (merge base of origin/staging, after `git fetch origin main staging`): `security-quality: PASS (126 changed files, 2 security scope(s))`.

Status: PASS
