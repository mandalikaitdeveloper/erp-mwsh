# Frontend security evidence — item FG Builder (plan 1a, T6)

Skill: frontend-security-review
Scope: apps/web
Plan: docs/plans/2026-11-27-item-fg-builder.md, task T6 (security checkpoint, track fe)
Diff reviewed: ce60f033f..HEAD (apps/web only; tasks T3 7be372a1b, T4 03c343a3e, T5 db907c4ec)
Backend routes checked by hand: apps/api/src/modules/application/item/fg/fg.route.ts (POST :73, PUT /:id :74-80, GET /:id :72)
Checkpoint launch: db2196e70 (Status: FAIL, F-1 open). Continuation launch: fix e907f3839, then this evidence commit.

Findings:
1. F-1 (Medium, FS09 / D12 lost update) — fixed in e907f3839. Was: apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:83 sent `item.version` from the latest prop, while the field values came from the mount-time snapshot (:41). A refetch with a newer version let a save overwrite another user's change without STALE_VERSION. Same pattern in apps/web/src/features/item/rm/components/rm-item-form-dialog.tsx:83. Confidence was [Kemungkinan Besar] from code reading; the fix commit adds RED tests that failed with version 4 before the fix. Evidence for the refetch trigger: `staleTime` 15 min and `refetchOnWindowFocus: false` (apps/web/src/lib/query.ts:7, :15); the detail key is invalidated after a write (apps/web/src/features/item/fg/use.fg.ts:41).
2. F-2 (Low, FS12 lost answer, create path) — accepted as is, with the reason under Remediation. Evidence: `RequestCreateFgItemSchema` has no `idempotency_key` (packages/shared/src/item/item.schema.ts:59). If the create commits but the response is lost, a retry answers SKU_TAKEN and the form shows "SKU sudah dipakai item lain" for a saved item (apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:61-62, :85).

Remediation:
- F-1: fixed in commit e907f3839 "fix(item): plan 1a T6 F-1 edit sends the loaded version".
  - FG Builder (fg-builder-form.tsx): `const [loadedItem] = useState(item)` takes the item and its version once at mount. `save` sends `loadedItem.version` and never reads the prop at submit.
  - RM dialog (rm-item-form-dialog.tsx): same pattern with `loadedItem`. The RM list stores the row at click (rm-item-list.tsx:48), so the live exposure there is lower. The fix applies anyway, as the brief asks.
  - Shared message: `STALE_VERSION_MESSAGE` moved to apps/web/src/features/item/item-messages.ts. Both forms import it. The duplicate constant is removed.
  - Tests (RED first, then GREEN):
    - apps/web/src/test/item/ui/fg-builder.test.tsx, "edit version (D12, F-1)": renders version 3, rerenders with version 4, submits. Expects the update body version 3 and the STALE_VERSION message on a 409. RED: `expected 4 to be 3`.
    - apps/web/src/test/item/rm/rm-item-form-dialog.test.tsx, "sends the version the dialog opened with...": rerenders with version 4, submits. Expects version 3. RED: `expected 4 to be 3`.
    - GREEN: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web test:ui src/test/item`: 7 files, 84 tests passed.
- F-2: accepted as is, Low. Reason: the item create contract has no `idempotency_key` by design (docs/modules/item/api.md). The double click is blocked by `useSingleFlight`. The unique SKU key prevents a duplicate row. No integrity or authorization impact. A real fix needs a shared contract change, which is outside this fe track.
- Checked, no issue:
  - Route guard (apps/web/src/app/(application)/item/fg/builder/index.tsx:9-13): create needs `item:fg:write` (POST /api/app/item/fg, fg.route.ts:73). Edit with `id` needs `item:fg:read` (GET /:id, fg.route.ts:72) and `item:fg:write` (PUT /:id, fg.route.ts:74-80). The keys come from `PERMISSIONS`.
  - UI gates: the Tambah link (fg-item-list.tsx:36-41) uses `<Can perm={fgWrite}>`. The Ubah row action is passed only when `canWrite` is true (item-list-screen.tsx:171, keyed on `fg.write`).
  - Client trust: the create body is built field by field (builder.utils.ts:21-31), so `type` is never sent. The edit body drops `sku` (builder.utils.ts:34-36). The version comes from the server detail response, not from user input. SKU read-only on edit is UX only; the backend enforces BR20.
  - Search param `id`: validated by `ParamItemSchema.shape.id` (z.guid) in builder-search.ts:7-9. An invalid value opens create mode. No redirect uses a user value; the save navigates to the fixed route `/item/fg`.
  - XSS in the Review step: values render as React text (fg-builder-step-review.tsx:19-30). No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `window.location` in the diff. `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: no hit (6a-6i, 6621 added lines).
  - Double submit: `useSingleFlight` wraps `save` (fg-builder-form.tsx), and the Simpan button is disabled while pending. The guard is a ref, so a second click before the next render sends nothing.
  - Error leakage: messages come from `ApiClientError.message` (backend text) or fixed Indonesian strings. No stack, no raw object dump.
  - Storage and env: no `localStorage`, `sessionStorage`, cookies, or `VITE_*` in the diff.
  - Dependencies: none added.

Re-review:
- Web gate on e907f3839: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error, 2 warn in forecast and integration-client files that this change does not touch; arch 4 files, 10 tests passed; tsc; logic 468 files, 4167 tests passed).
- `bun run check:parity`: exit 0, 0 error, 0 warn.
- Scan on the fix commit e907f3839, before this evidence commit: `bun run check:security -- --base ce60f033f --head HEAD` exit 1, output `EVIDENCE Evidence must contain exact Status: PASS` and `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The committed evidence file still said `Status: FAIL` at that point, so this is expected.
- Scan after the evidence commit: recorded in the worker_done report. The file cannot hold it without a third commit, as in docs/reviews/2026-11-27-item-foundation-fe-security.md.
- `bun run check:audit`: not run; no dependency changed.

Status: PASS
