# CODE review fe r2, slice 1 — po-number-format

- Reviewed commit: `8847c3f03` (delta `b517039c6..8847c3f03` of the slice files)
- Stage: CODE, track `fe`, round 2 of cap 5, slice 1 of 2; round 1: `2026-12-02-po-number-format-code-fe-r1-{a,b,c,d}.md`
- Reviewer: Claude Code 2.1.333 through Orca 1.4.286 (`worker-start --agent claude --model opus`, new session, detached review worktree `po-number-format-review-fe`), model `claude-opus-5-5`. Fallback code reviewer chosen by the user on 2026-12-02 after the agy quota stop; the fe builder is Codex (`gpt-6.1-terra`), another family
- Orchestrator: Claude Code `claude-opus-5-5` (another session)
- Orca: run `run_58e7ed838c7f`, task `task_da2353f5b81c`, dispatch `ctx_e5d914580232`, message `msg_cc71fe5e7590`
- Delta files:
  - `apps/web/src/features/purchase/po/use.po-command.ts`
  - `apps/web/src/features/purchase/po/po-amend-payload.ts`
  - `apps/web/src/features/purchase/po/components/po-detail-page.tsx`
  - `apps/web/src/features/purchase/po/components/po-detail.tsx`
  - `apps/web/src/features/auth/auth-scope.ts`
  - `apps/web/src/features/purchase/tracking/tracking-scope.ts`
  - `apps/web/src/test/purchase/po/use.po-command.test.tsx`
  - `apps/web/src/test/purchase/po/po-amend-payload.test.ts`
  - `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-detail.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-list.test.tsx`
  - `docs/reviews/2026-12-02-po-number-format-fe-security.md`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: The delta fixes FA-1, FA-3 to FA-9, FD-1 to FD-6, FC-1 and FC-7, and it adds tests that render the real page. The amend builder no longer depends on an optional key. One medium finding is open: the new FA-2 test names `po_number` from the shared schema shape, so T16 breaks its own web typecheck gate. Four low findings follow.

Findings:
- id: R21-1
  severity: medium
  rule: FA-2 disposition, plan T16 and Ownership, FQ02
  path: apps/web/src/test/purchase/po/po-amend-payload.test.ts:24
  evidence: `const { po_number: _oldNumber, ...shape } = RequestPurchaseOrderAmendSchema.shape;` names a field that T16 removes (amend.schema.ts:52-53, plan T16 row). apps/web/tsconfig.json includes **/*.ts, so tsc checks test files. Scenario: T16 deletes `po_number` from RequestPurchaseOrderAmendSchema -> TS2339 "Property 'po_number' does not exist" at line 24 -> the T16 Verification `bunx turbo run typecheck --filter=@erp/web` fails. The T16 ownership row (plan:175) does not include apps/web/src/test/, so T16 cannot fix the file. FA-2 was accepted to prevent exactly this failure. Also, line 18 passes `idempotencyKey: key`, which the builder no longer accepts. It compiles only because `input` is a variable (no excess-property check), so the test suggests a key input that does not exist.
  fix: Build the T16 shape without naming the field, for example `const shape: Record<string, z.ZodType> = { ...RequestPurchaseOrderAmendSchema.shape }; delete shape.po_number;` (or filter Object.entries). Then use `z.strictObject({ ...shape, idempotency_key: z.string().uuid() })`. Remove `idempotencyKey` from `input` at line 18.

- id: R21-2
  severity: low
  rule: FT05, D12
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:46-50
  evidence: The editor reset on a slug change runs in a passive effect, after React commits the render with the new slug. Scenario: the amend sheet is open on PO A with no attempt -> browser Back to PO B, whose detail is cached -> the first render has slug B, data B, and `editor === "amend"` -> `<AmendDrawer open po={B}>` mounts and can paint for one frame. A "submit" editor mounts SubmitDialog and sends its policy GET. The effect then sets the editor to null. Before the delta no reset existed, so the delta improves this but leaves a one-render window.
  fix: Keep the editor as `{ identity, kind }` in state and derive `editor = state?.identity === identity ? state.kind : null` during render. The slug effect and the `previousSlug` ref are then not needed.

- id: R21-3
  severity: low
  rule: T07, FS12 (FC-1 residual)
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:100-101
  evidence: The close guard keys on identity and kind, not on the editor instance. Scenario: an amend on PO A is in flight -> Back to PO B (the attempt is released and the editor is null) -> Forward to PO A -> the user opens "Ubah PO" again and types -> the old request returns 200 -> the unmounted drawer calls `onOpenChange(false)` (amend-drawer.tsx:181). Its closure identity A equals `currentIdentity.current` and `previous === "amend"`, so the new sheet closes and the typed edits are lost. The old save committed, so server data is not at risk.
  fix: Give each open a token (for example a counter in the editor state) and pass it with the close. Clear the editor only when the token matches. Optional: the round 1 disposition accepted the `{ slug, kind }` guard.

- id: R21-4
  severity: low
  rule: FQ07 (FA-4 residual)
  path: apps/web/src/test/purchase/po/use.po-command.test.tsx:59-65
  evidence: The onCommit test checks only the active invalidation of `[...purchasePoKeys.all, "approvals"]`. It does not check the three `refetchType: "none"` invalidations of `purchasePoKeys.all`, `candidatesKeys.all`, and `forecastRmKeys.all` (use.po-command.ts:46-48). Scenario: someone changes one of them to `refetchType: "active"` (the detail refresh race that FA-7 avoids) -> the suite still passes.
  fix: After a confirmed command, check the exact list of invalidation calls: four calls, each with its `refetchType`.

- id: R21-5
  severity: low
  rule: discovery.md §4 (DRY)
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:5-6,61-62
  evidence: checkAccess builds `{ permissions: user.permissions ?? [], isSuperAdmin: store.get(isSuperAdminAtom) }` again. po-capability-guard.tsx already builds this snapshot four times (:68-71, :84-87, :113, :121-122). The page also imports `../po-capability-guard` in two statements (lines 5 and 6).
  fix: Export one `purchaseOrderCapabilityAuth(store)` helper from po-capability-guard.tsx and use it in checkAccess. Merge the two imports.

Round 1 check:
- FA-1: fixed. `isFetching` is removed from the editor-close effect (:57) and the notice branch (:76); it stays only in `disabled` (:79). Test po-detail-page.test.tsx:62 keeps the detail fetch pending and still sees the uncertain sheet with "Kirim Ulang".
- FA-2: fixed in source; R21-1 is open in its test. The builder returns `Omit<RequestPurchaseOrderAmendDTO, "idempotency_key">` (po-amend-payload.ts:40-42), validates with a placeholder UUID, and returns the keyless payload, so the placeholder is never sent (:89-90). The real key is added only at use.po-command.ts:54.
- FA-3: fixed. po-detail-page.test.tsx renders the real page, PurchaseOrderDetail, AmendDrawer, ApproveDialog, and SubmitDialog through a memory router. It mocks only po.service and apiFetch. It covers AC65 (:180), AC68 failed and paused with the real notificationAtom and errorAtom (:211), AC72 with ApiClientError(403) (:152), AC73 in phase uncertain (:166), and FA-1 (:62).
- FA-4: fixed. "persisted:1" with no cast (:30-34); failed and paused refresh for each command, with the queryFn call count (:120-137); a fresh key after success (:112); a changed payload is blocked while uncertain (:104-109); the approvals invalidation (:59). Residual: R21-4.
- FA-5: fixed. One `attemptTitle` helper (:20-22) serves both notices (:78, :99). Test :99 moves from "belum pasti" to "ditolak" after a 422 on the error branch.
- FA-6: fixed. An identity change clears savedRefreshIdentity (:46-47). retrySaved has a per-identity re-entry guard and clears only its own identity (:66-74). accessChecked holds the attempt key and resets on allowed (:44-45). checkAccess sets it only for the same slot key and a client-denied category (:58-65). Tests :115 and :239.
- FA-7: fixed. onCommit actively invalidates `[...purchasePoKeys.all, "approvals"]` (use.po-command.ts:49), outside refreshQueryKeys. That prefix does not match the approval-preview or detail keys (po.queries.ts:20-26).
- FA-8: fixed through FC-7.
- FA-9: fixed. The hook is renamed to useActionPurchaseOrderCommand and all three callers are updated. `poNumber` is removed from AmendSnapshot, and snapshotFromState (amend-form.ts:128-141) never sets it.
- FC-1: fixed. Close callbacks pass their kind (po-detail.tsx:107-110, :301-313), and the page ignores a close from another identity or kind (:100-101). approve-dialog.tsx:41-46 and submit-dialog.tsx:43-48 close a restored dialog on its committedKey. Test :133 fails under the old code. Residual: R21-3 (low).
- FC-7: fixed. features/auth/auth-scope.ts holds the helpers and imports only features/auth plus a type from lib/store, so there is no cycle. tracking-scope.ts re-exports the helpers under their old names. purchase/po no longer imports tracking-scope; only the two pre-existing tracking imports remain. The plan branch records the ownership extension (plan:174, ledger :253).
- FD-1: fixed. po-detail.test.tsx tests a FRAGRANCE PO with number_series null: no pencil, the prefix message, no date or number controls, and an enabled reason field.
- FD-2: fixed. Tests cover an import-only amend key, HAS_RECEIPT and HAS_QC_INCOMING on an ORDERED PO, and an approve attempt that hides the pencil and "Ubah PO".
- FD-3: fixed. beforeEach resets detailMock. The refresh test seeds a real detail query whose queryFn rejects and checks that detailMock ran. The real page test covers the hand-off, the paused refresh, and the toast atoms.
- FD-4: fixed. po-list.test.tsx adds a non-alphabetical order case.
- FD-5: fixed. Findings name files, lines, and rule IDs. Entry points list the four routes with their category keys and `publish`.
- FD-6: fixed through FC-7.

Verify after merge:
- T16 on the plan branch: run `bunx turbo run typecheck --filter=@erp/web` and `bun run --cwd apps/web test:logic src/test/purchase/po/` with `po_number` removed and `idempotency_key` required. This depends on R21-1.
- Check that the real routes enforce these keys: GET /:slug (category read, number_series), PATCH /:slug/amend (amend), POST /:slug/approve (approve), and POST /:slug/submit (order, plus publish when approval is off).
- N8/N9 audit: the backend raises every code in PO_COMMAND_POST_REPLAY_CODES only after the replay lookup.
- Check a real replay of the same key and body on resend for amend, approve, and submit. Check that the pending-approvals count updates after approve and submit.

Coverage: HEAD is 8847c3f03. Read round 1 records A, C, and D at 4d8d69aa1 and the full slice delta b517039c6..8847c3f03. Read all 12 slice files at HEAD. Cross-checked approve-dialog.tsx, submit-dialog.tsx, amend-drawer.tsx, amend-form.ts, po-capability-guard.tsx, po.queries.ts, query-refresh.ts, use-command-outcome.ts, the shared amend and settings schemas, apps/web/tsconfig.json, and the plan Ownership and T16 rows on feature/po-number-format. Integrity checks, with a scenario each: idempotency (S11, FS10) — the placeholder key is never sent, resend reuses the key and body, and a fresh key follows success. Race (D12-D14, T07) — retrySaved re-entry, a late close or refresh from another PO, a late checkAccess after the attempt changes, and the residuals R21-2 and R21-3. N+1 (D09, FQ07) — a commit sends one detail refetch and one refetch per active approvals query; checkAccess sends one GET; no request runs in a loop.
Limitations: Per the brief, no tests, typecheck, or gates were run; the T16 break in R21-1 is derived from the TS2339 rule for destructuring a missing property, not observed. The backend track is not merged, so route guards and replay order are under "Verify after merge". The FC-1 dialog committedKey effects and the other slice 2 files were read only to check FC-1.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 1 medium, 4 low. Each claim was checked against the code at `8847c3f03` before the disposition.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R21-1 | medium | Accepted | `po-amend-payload.test.ts:24` destructures `po_number` from the schema shape; T16 removes the field, so the T16 web typecheck fails and T16 may not write `apps/web/src/test/`. Fix: build the T16 shape without naming the field; drop `idempotencyKey` from the test input (line 18) |
| R21-2 | low | Accepted | `po-detail-page.tsx:46-50` resets the editor in a passive effect, so one render shows the old editor on the new slug. Fix: keep `{ identity, kind, token }` in state and derive the editor during render; remove the slug effect and the `previousSlug` ref |
| R21-3 | low | Accepted | `po-detail-page.tsx:100-101`: a late close of an earlier open of the same PO and kind closes a new open. Fix: the open token of R21-2; a close clears the editor only for its own token |
| R21-4 | low | Accepted | `use.po-command.test.tsx:59-65` checks one of four invalidations. Fix: assert the exact list of invalidation calls with each `refetchType` |
| R21-5 | low | Accepted | `po-detail-page.tsx:5-6,61-62` rebuilds the capability snapshot of `po-capability-guard.tsx`. Fix: one exported helper; merge the two imports |
