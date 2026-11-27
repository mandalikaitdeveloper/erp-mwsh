# Frontend security evidence — item FG Builder (plan 1a, T6)

Skill: frontend-security-review
Scope: apps/web
Plan: docs/plans/2026-11-27-item-fg-builder.md, task T6 (security checkpoint, track fe)
Diff reviewed: ce60f033f..HEAD (apps/web only; tasks T3 7be372a1b, T4 03c343a3e, T5 db907c4ec)
Backend routes checked by hand: apps/api/src/modules/application/item/fg/fg.route.ts (POST :73, PUT /:id :74-80, GET /:id :72)
Launch outcome: checkpoint. This launch fixes nothing (orchestrator O6).

Findings:
1. F-1 (Medium, FS09 / D12 lost update) — apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:83 (save sends `item.version` from the latest prop) and :41 (field values come from the snapshot taken at mount). Evidence: the form keeps the mount-time values, but the version comes from the latest `item` prop. If the detail query refetches while the edit form stays mounted, the save sends the new server version with the old field values. The server version check then passes and the editor overwrites another user's change without a STALE_VERSION error. The comment in apps/web/src/features/item/fg/builder/builder.utils.ts:33 says the version is "the one the editor loaded (D12)"; the code does not match that comment. Refetch triggers: `staleTime` 15 min and `refetchOnWindowFocus: false` (apps/web/src/lib/query.ts:7, :15); `refetchOnReconnect` is the default, so a network reconnect after 15 min refetches the open detail query. Any FG write in the same tab also invalidates the detail key (apps/web/src/features/item/fg/use.fg.ts:41). Confidence: [Kemungkinan Besar], from code reading; not reproduced in a test or browser run. Proposed fix: capture the loaded item once at mount (for example `const [loaded] = useState(item)` in FgBuilderForm) and send `loaded.version` in `save`. Add a logic or UI test: refetch with a higher version, then save, expects the old version in the body and the STALE_VERSION message on a 409.
2. F-2 (Low, FS12 lost answer, create path) — apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:85 (create) and :61-62 (SKU_TAKEN). Evidence: `RequestCreateFgItemSchema` has no `idempotency_key` (packages/shared/src/item/item.schema.ts:59). If the create commits but the response is lost, a retry answers SKU_TAKEN and the form shows "SKU sudah dipakai item lain" for a saved item. No duplicate row results, because SKU is unique. Confidence: [Kemungkinan Besar]. Proposed fix: after a SKU_TAKEN answer on a create that this form sent, show a message that the item may already be saved and point to the list. A real key needs a shared contract change (out of scope for this fe track).

Remediation:
- F-1: open. Fix in the continuation launch (apply the proposed fix, add the test, rerun the scan, update this file).
- F-2: open, Low. Not a blocker. Fix or accept in the continuation launch.
- Checked, no issue:
  - Route guard (apps/web/src/app/(application)/item/fg/builder/index.tsx:9-13): create needs `item:fg:write` (POST /api/app/item/fg, fg.route.ts:73). Edit with `id` needs `item:fg:read` (GET /:id, fg.route.ts:72) and `item:fg:write` (PUT /:id, fg.route.ts:74-80). The keys come from `PERMISSIONS`.
  - UI gates: the Tambah link (fg-item-list.tsx:36-41) uses `<Can perm={fgWrite}>`. The Ubah row action is passed only when `canWrite` is true (item-list-screen.tsx:171, keyed on `fg.write`).
  - Client trust: the create body is built field by field (builder.utils.ts:21-31), so `type` is never sent. The edit body drops `sku` (builder.utils.ts:34-36). The version is read from the server detail response (not typed by the user). SKU read-only on edit is UX only; the backend enforces BR20.
  - Search param `id`: validated by `ParamItemSchema.shape.id` (z.guid) in builder-search.ts:7-9. An invalid value opens create mode. The `id` is not a URL to follow. No redirect uses a user value; the save navigates to a fixed route (`/item/fg`) with `validateItemListSearch({})`.
  - XSS in the Review step: values render as React text (fg-builder-step-review.tsx:19-30). No `dangerouslySetInnerHTML`, `innerHTML`, `href` from user data, `eval`, or `window.location` in the diff (added-line grep over ce60f033f..HEAD).
  - Double submit: `useSingleFlight` wraps `save` (fg-builder-form.tsx:78-90), and the Simpan button is disabled while pending. The guard is a ref, so a second click before the next render sends nothing.
  - Error leakage: messages come from `ApiClientError.message` (backend text) or fixed Indonesian strings. No stack, no raw object dump.
  - Storage and env: no `localStorage`, `sessionStorage`, cookies, or `VITE_*` in the diff.
  - Dependencies: none added.

Re-review:
- Scan before this evidence commit: `bun run check:security -- --base ce60f033f --head HEAD` exit 1, output `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The error was `Evidence is missing frontend-security-review`, because this file was not in the committed range yet.
- Scan after the evidence commit: recorded in the worker_done report (the same pattern as docs/reviews/2026-11-27-item-foundation-fe-security.md). The scan is expected to FAIL with `Evidence must contain exact Status: PASS` while F-1 is open.
- `bun run check:audit`: not run; no dependency changed.

Status: FAIL
