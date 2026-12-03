# CODE review fe r1, slice A — po-number-format

- Reviewed commit: `b517039c6` (diff `e42831ab0..b517039c6` of the slice files)
- Stage: CODE, track `fe`, round 1, slice A of 4 (slices A to D split the fe diff by file)
- Reviewer: Antigravity 1.5.20 through Orca 1.4.286 (`worker-start --agent antigravity`, detached review worktree `po-number-format-review-fe`), model `gemini-4-neon-xhigh`
- Builder: Codex CLI, model `gpt-6.1-terra`, effort `xhigh`; orchestrator Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_e27e8bf021dd`, dispatch `ctx_cb59fca2785b`, message `msg_2de902f560f2`
- Slice files:
  - `apps/web/src/features/purchase/po/use.po-command.ts`
  - `apps/web/src/features/purchase/po/po.service.ts`
  - `apps/web/src/features/purchase/po/po-amend-payload.ts`
  - `apps/web/src/features/purchase/po/po-capability-guard.tsx`
  - `apps/web/src/features/purchase/po/components/po-detail-page.tsx`
  - `apps/web/src/test/purchase/po/use.po-command.test.tsx`
  - `apps/web/src/test/purchase/po/po.service.test.ts`
  - `apps/web/src/test/purchase/po/po-amend-payload.test.ts`
  - `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: Reviewed Slice A at commit b517039c6 against the PO number format module docs, plan T11–T14 (N5, N6, N9), ADR 0015, DESIGN.md, and frontend rules. Found 3 high, 4 medium, and 2 low issues: `PurchaseOrderDetailPage` unmounts the open sheet/dialog on any `isFetching` (breaking "Periksa Data"), `buildPurchaseOrderAmendPayload` will break at typecheck and runtime once T16 makes `idempotency_key` required, and `po-detail-page.test.tsx` mocks `PurchaseOrderDetail` and `refetchQueryTargetsFresh` instead of proving the FQ08 UI hand-offs.

Findings:
- id: FA-1
  severity: high
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:40
  evidence: Lines 40 and 49 include `isFetching` in the hide/close condition while an attempt is active (`if (current && (isFetching || isError || capability.status === "denied")) setEditor(null)` and `if (current && (isLoading || isFetching || isError || !data || capability.status !== "allowed"))`). Scenario: user submits an amend/approve/submit whose answer is lost (`current.phase === "uncertain"`, `editor !== null`, `data` is loaded, `!isError`, `capability.status === "allowed"`), then clicks "Periksa Data" inside the open sheet/dialog (or a TanStack Query `refetchOnReconnect` runs). `checkData()` calls `refetchQueryTargetsFresh(queryClient, [purchasePoKeys.detail(slug)])`, setting `isFetching = true`; line 49 immediately unmounts `<PurchaseOrderDetail>` and the open dialog/sheet and replaces the page with a disabled "Periksa Akses" notice, while line 40 sets `editor = null`. When the 200 refetch finishes, the dialog/sheet stays closed (violating DS-M07 "Keep the dialog open and its fields read-only" and ui.md "Periksa Data"); if the refetch fails, `reloadError` inside the unmounted dialog is lost. The same unmount happens if a refetch fires while `current.phase === "sending"`.
  fix: Remove `isFetching` from lines 40 and 49 so the no-PO-data branch runs only when `!data || isLoading || isError || capability.status !== "allowed"`. Keep `disabled={isLoading || isFetching}` on line 52 so "Periksa Akses" remains disabled while refetching from a loading, error, or capability-denied branch.

- id: FA-2
  severity: high
  rule: FD01, FF02, FS10
  path: apps/web/src/features/purchase/po/po-amend-payload.ts:42-44
  evidence: `buildPurchaseOrderAmendPayload` accepts optional `idempotencyKey?: string`, types `payload` and its return value as `RequestPurchaseOrderAmendDTO`, omits `idempotency_key` when `input.idempotencyKey` is falsy (line 44), and runs `RequestPurchaseOrderAmendSchema.parse(payload)` (line 91). `AmendDrawer` (`amend-drawer.tsx:155`) calls it without `idempotencyKey` because `usePurchaseOrderCommand` (`use.po-command.ts:53`) injects `idempotency_key` later from `useCommandOutcome`, and every test in `po-amend-payload.test.ts` omits `idempotencyKey`. Scenario: in plan T16 (whose Ownership row forbids editing `apps/web/src/features/`), `RequestPurchaseOrderAmendSchema` makes `idempotency_key` required (`z.string().uuid()`). Immediately, (1) `po-amend-payload.ts:44` fails `turbo run typecheck --filter=@erp/web` (`Property 'idempotency_key' is missing`), (2) every runtime PO amend in `AmendDrawer` throws `ZodError` at line 91, and (3) `po-amend-payload.test.ts` and `po-amend-flags.test.ts` fail T16's `test:logic` gate. Additionally, `...(input.idempotencyKey ? ... : {})` silently drops an empty string `""` instead of failing UUID validation.
  fix: Overload `buildPurchaseOrderAmendPayload` to return `RequestPurchaseOrderAmendDTO` when `idempotencyKey: string` is provided and `Omit<RequestPurchaseOrderAmendDTO, "idempotency_key">` (inline per FD01) when omitted; check `input.idempotencyKey !== undefined` so `""` is rejected; validate against `RequestPurchaseOrderAmendSchema.parse({ ...payload, idempotency_key: input.idempotencyKey ?? VALIDATION_PLACEHOLDER_UUID })` while returning `payload` without the placeholder when `idempotencyKey` was omitted. Add tests in `po-amend-payload.test.ts` for omitted, valid, and empty/invalid `idempotencyKey`.

- id: FA-3
  severity: high
  rule: FQ08, FQ03
  path: apps/web/src/test/purchase/po/components/po-detail-page.test.tsx:17-23
  evidence: The UI test mocks `PurchaseOrderDetail` (lines 18–23) with synthetic stub buttons and mocks `refetchQueryTargetsFresh` to resolve `true` (line 17), instead of rendering `PurchaseOrderDetailPage` with the real `PurchaseOrderDetail` and dialog/sheet per FQ08 and `frontend-testing/references/patterns.md` ("Mutation outcome"). Scenarios missed or weakened: (1) AC65 (`:56-65`) only calls `slot.claim(...)` (leaving `phase: "sending"`, never `"uncertain"`) and checks stub text `Editor amend`, never proving "Buka Form" reopens `AmendDrawer` in its read-only uncertain state with "Kirim Ulang" when `status === "RECEIVED"`; (2) AC68 (`:66-77`) clicks a fake "Refresh failed" button instead of committing an amend with a failing or paused refresh, never checks the success toast, absence of an error toast, or sheet close, and leaves `result.refetch.mockResolvedValue(...)` on line 69 dead; (3) AC72 (`:30-41`) passes `new Error("403")` instead of `ApiClientError(403, ...)` and keeps `phase: "sending"`; (4) stubbing out `PurchaseOrderDetail` completely hid FA-1 ("Periksa Data" unmounting the open sheet).
  fix: Render the real `PurchaseOrderDetailPage` with `PurchaseOrderDetail` and the real `AmendDrawer` (mocking only the service layer like `tracking-detail-send-lock.test.tsx`, without mocking `PurchaseOrderDetail` or `refetchQueryTargetsFresh`), and assert AC65, AC68 (including a paused offline refresh and toast assertions), AC72 (with `ApiClientError(403, ...)`), AC73 (in `phase: "uncertain"`), and that clicking "Periksa Data" keeps the uncertain sheet open.

- id: FA-4
  severity: medium
  rule: FQ08, FQ07, FT01
  path: apps/web/src/test/purchase/po/use.po-command.test.tsx:32
  evidence: Three gaps in the hook logic suite: (1) FQ08 path 5 is missing for all three commands — no test covers a confirmed commit whose detail refresh fails or stays paused offline (`onlineManager.setOnline(false)`) asserting `onRefreshResult(false)` and `status === "refresh-failed"`, and paused offline refresh is untested anywhere under `apps/web/src/test/purchase/po/`; (2) FQ07 key reset after success is not asserted — lines 68–78 verify key reuse on resend, but never submit a second command after a confirmed success to prove a fresh UUID key is issued, and line 95 calls `submit(command)` with the same payload rather than a changed payload while uncertain; (3) line 32 uses numeric `expected_policy_revision: 1`, which violates `PurchaseApprovalPolicyRevisionSchema` (`z.string().regex(...)`, e.g. `"persisted:1"`), hidden by `as PurchaseOrderCommand` on line 56.
  fix: Replace `expected_policy_revision: 1` with `"persisted:1"` and type `commands` without an unsafe cast. Add per-command tests for failed refresh, paused offline refresh (`onlineManager.setOnline(false)`), key renewal on a new submit after success, blocking a different-payload `submit` while uncertain, and `onCommit` invalidation calls.

- id: FA-5
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:51
  evidence: On the error/denial branch (lines 49–54), line 51 renders `"Status penyimpanan PO belum pasti."` whenever `!changed`, ignoring `current.phase === "failed"`. Scenario: a first send is in flight, a 403/network refetch hides the PO, and the server confirms rejection (422 `VALIDATION_ERROR`), moving the slot to `phase: "failed"`. Unlike line 72 and the tracking pilot (`tracking-detail.tsx:37-40, 229`), line 51 falsely reports the outcome as uncertain (`"Status penyimpanan PO belum pasti."`) instead of confirmed rejected (`"Penyimpanan PO ditolak. Buka form untuk melihat alasannya."`).
  fix: Share a small title helper between lines 51 and 72 so `!changed && current.phase === "failed"` displays `"Penyimpanan PO ditolak. Buka form untuk melihat alasannya."`, and cover this case in `po-detail-page.test.tsx`.

- id: FA-6
  severity: medium
  rule: FS12, FT05, D12
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:33-50
  evidence: Two stale-state / race bugs in the page state block: (1) `savedRefreshIdentity` is never cleared in the identity/slug `useEffect` (`:34-39`), and `PurchaseOrderDetailPage` is mounted without `key={slug}` (`app/(application)/purchase/po/$slug/index.tsx:18`). Scenario: on `po-a` a commit's refresh fails (`savedRefreshIdentity = identity(scopeA, "po-a")`); user navigates `po-a` → `po-b` → `po-a` (fresh load succeeds), yet `savedRefreshIdentity === identity` is still `true` and falsely displays `"PO tersimpan. Data terbaru gagal dimuat."` (compare `tracking-detail.tsx:186`). Also `retrySaved` (`:45-47`) has no re-entry guard and unconditionally runs `setSavedRefreshIdentity(null)`, so a late-resolving retry for `po-a` can clear a newer failure on `po-b`. (2) `accessChecked` (`:33, 41-44, 50`) is set to `true` by any successful `checkAccess()` and only resets when `current?.key` changes. Scenario (AC73): during uncertain attempt `K`, a 403 occurs, user clicks "Periksa Akses" and gets 200 with an allowed category (`accessChecked` becomes `true`); later during the same attempt `K`, a refetch returns a client-denied category — line 50 immediately sets `changed = true` and skips "Status penyimpanan PO belum pasti." + "Periksa Akses", jumping straight to "Akses Anda berubah. Muat ulang halaman untuk melihat PO ini.". Also `checkAccess` does not check `slot.get()?.key` after `await refetch()`.
  fix: Clear `savedRefreshIdentity` in the effect whenever `savedRefreshIdentity !== null && savedRefreshIdentity !== identity` (and reset `editor` on `slug` change). Guard `retrySaved` against concurrent clicks and clear conditionally (`prev === targetIdentity ? null : prev`). Scope `accessChecked` by attempt key, reset it when `capability.status === "allowed"`, and set it in `checkAccess` only if `slot.get()?.key === checkedKey` and the response still falls under client capability denial.

- id: FA-7
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-command.ts:45-49
  evidence: `markOtherReadsStale` invalidates `purchasePoKeys.all` with `refetchType: "none"`, while `refreshQueryKeys` (`:63`) only refetches `[purchasePoKeys.detail(options.slug)]`. In the persistent shell sidebar, `useNavigation` (`components/layout/use.navigation.ts:23`) keeps `usePendingApprovalCount` active under `purchasePoKeys.approvals({ page: 1, take: 1 })` (`staleTime: 60_000`). Previously `useActionPurchaseOrder` (`use.po.ts:40, 525, 537`) invalidated `purchasePoKeys.all` with active refetching. Scenario: an approver approves a pending PO (or a buyer submits a draft for approval) and remains on `/purchase/po/$slug`; `purchasePoKeys.approvals(...)` is marked stale without refetching, so the sidebar pending-approval badge shows the old count until navigation or remount.
  fix: Keep `refetchType: "none"` on `purchasePoKeys.all` so `purchasePoKeys.detail(slug)` never races `refetchQueryTargetsFresh`, and trigger an active invalidation on `[...purchasePoKeys.all, "approvals"]` inside `markOtherReadsStale` (kept outside `refreshQueryKeys` so a failing badge fetch never flags the PO detail save refresh as failed).

- id: FA-8
  severity: low
  rule: FA03, discovery.md §4
  path: apps/web/src/features/purchase/po/use.po-command.ts:9
  evidence: Orchestrator cross-feature import check — two separate determinations: (1) `forecastRmKeys` from `@/features/forecast/rm/rm.queries` (`use.po-command.ts:10`) is explicitly permitted by FA03 ("MAY import another feature's queries..."), does not violate FS1 (not a `.service.ts`), introduces no file cycle (`rm.queries.ts` does not import `purchase/po`), and matches pre-existing `use.po.ts:30` and `candidates/use.candidates.ts:39` — not a violation. (2) `trackingAuthScopeFromStore` and `useTrackingAuthScope` from `@/features/purchase/tracking/tracking-scope` (`use.po-command.ts:9`, `po-detail-page.tsx:9`) also do not violate FS1 and create no file-level import cycle (`tracking-scope.ts` imports only `@/features/auth/*`), but `features/purchase/tracking/` already depends on `features/purchase/po/` (`use.tracking.ts:22`, `tracking-access.ts:3`, `tracking-detail.tsx:17-19`), so borrowing a non-hook helper (`trackingAuthScopeFromStore`) from `tracking` deepens a sub-module-level cycle (FA03 "Keep feature dependencies acyclic") for a pure auth-session identity tuple that now has two consumers (`discovery.md` §4: "A pattern that appears a second time moves into the shared place"). Marked low because FS1 passes, no file cycle exists, and plan Ownership (`docs/plans/2026-12-02-po-number-format.md:174`) restricted `fe` writes to `features/purchase/po/`.
  fix: Extract the session identity scope helper (`authScopeFromStore` / `useAuthScope`) into `apps/web/src/features/auth/` (not `hooks/` or `lib/`, which must not import `@/features/*`) in a follow-up or with plan ownership updated, and import it from `@/features/auth/` in both `purchase/tracking` and `purchase/po`.

- id: FA-9
  severity: low
  rule: FD10
  path: apps/web/src/features/purchase/po/use.po-command.ts:34
  evidence: `usePurchaseOrderCommand` wraps `useCommandOutcome` (which calls `useMutation`), whereas FD10 specifies that mutation-wrapping hooks are named `useForm*` or `useAction*` (matching `useFormTrackingShipment` in `use.tracking.ts:247`; `F002` passed because it only checks direct `useQuery`+`useMutation` mixing). Separately, `po-amend-payload.ts:24` leaves `poNumber?: string` on `AmendSnapshot` unused after removing `manualPoNumber !== initial.poNumber`.
  fix: Optionally rename to `useActionPurchaseOrderCommand` (or keep if callers across Slices B–D are settled and document the rationale), and drop the unused `poNumber` field from `AmendSnapshot` (and its callers) if no longer needed.

Verify after merge:
- Confirm backend routes `PATCH /api/app/purchase/po/:slug/amend`, `POST /api/app/purchase/po/:slug/approve`, and `POST /api/app/purchase/po/:slug/submit` enforce `requirePerm` with the category keys matching `api.md` and `ui.md` (`amend`, `approve`, `order` + `publish`), and reject cross-category writes (AB5) and creator/submitter self-approval (AC48).
- Audit the built backend services (`amend.service.ts`, `approval.service.ts`) against `PO_COMMAND_POST_REPLAY_CODES` in `use.po-command.ts:25-29` per plan N8/N9: verify every listed code is raised strictly after the idempotency replay lookup and by nothing before it, and that `UNAUTHORIZED`, `FORBIDDEN`, `ACT_AS_BLOCKED`, `NOT_FOUND`, 429, `VALIDATION_ERROR`, and `IDEMPOTENCY_CONFLICT` remain excluded.
- After T16 lands on the integrated branch (removing root `po_number` and making `idempotency_key` required in `packages/shared/src/purchase/po/amend/amend.schema.ts`), verify `turbo run typecheck --filter=@erp/api --filter=@erp/web`, `bun run --cwd apps/web test:logic src/test/purchase/po/`, and `bun run --cwd apps/web test:ui src/test/purchase/po/` pass (contingent on fixing FA-2).
- Verify end-to-end replay, `PURCHASE_ORDER_NUMBER_TAKEN` (with and without field path), `PURCHASE_ORDER_NUMBER_EXHAUSTED`, and `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` responses from the real API routes against `po.service.ts` and `use.po-command.ts`.

Coverage:
- Verified `HEAD` is `b517039c6` and working tree is clean; read full diff `e42831ab0..b517039c6` for Slice A (`code-fe-A.diff`).
- Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `docs/conventions/discovery.md`, `docs/architecture/0015-mutation-outcome-states.md`, `docs/reviews/2026-12-02-po-number-format-fe-security.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, and the checklists of `frontend-code-review`, `frontend-security-review`, `frontend-auth`, and `frontend-testing/references/patterns.md`.
- Read module docs (`docs/modules/purchase/po-number-format/{README,ui,flow,api}.md`), plan (`docs/plans/2026-12-02-po-number-format.md` tasks T11–T14, T16, N5, N6, N8, N9, Ownership), and shared contracts (`packages/shared/src/purchase/po/{amend/amend.schema,po.schema,po-number-series,settings.schema}.ts`, `packages/shared/src/purchase/approval/approval.schema.ts`).
- Read all 9 Slice A files in full (`use.po-command.ts`, `po.service.ts`, `po-amend-payload.ts`, `po-capability-guard.tsx`, `components/po-detail-page.tsx`, and their 4 test files) plus supporting context (`use-command-outcome.ts`, `use-command-attempt-slot.ts`, `use-command-key.ts`, `mutation-outcome.ts`, `query-refresh.ts`, `api.ts`, `query.ts`, `mutation-outcome-notice.tsx`, `tracking-scope.ts`, `tracking-detail.tsx`, `use.tracking.ts`, `use.po.ts`, `po.queries.ts`, `po-permissions.ts`, `po-detail.tsx`, `amend-drawer.tsx`, `approve-dialog.tsx`, `submit-dialog.tsx`, `use.navigation.ts`, `app/(application)/purchase/po/$slug/index.tsx`, `scripts/conventions/*.ts`, `test/arch/*.ts`, and `verify-greps.ts`).
- Checked all three integrity classes (idempotency S11/T08/FS10/FS12, race conditions D12–D14/T07, HTTP N+1 D09/FD06/FQ07), permission gating (FS01), cross-feature imports (FA03/FS1/discovery.md §4), contract alignment with `@erp/shared`, and test coverage of AC65, AC68, AC72, AC73, and FQ08.

Limitations:
- Did not execute Vitest suites, `tsc`, `check:conventions`, `check:arch`, or `verify-greps.ts` per read-only review constraint #5; relied on static code/diff inspection and the recorded security evidence output.
- Backend track (`feature/po-number-format-be`) and post-merge T16 contract tightening are not merged on this branch, so backend route guards, service replay ordering, and live HTTP behavior could not be verified here.
- Slices B–D (remaining PO components, form helpers, and their tests) are outside Slice A scope and were read only as caller/callee context for Slice A files.
payload: taskId=task_e27e8bf021dd dispatchId=ctx_cb59fca2785b outcome=succeeded
To give this worker more work: orca orchestration send --to dispatch:ctx_cb59fca2785b --subject "..." --body "..."
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 3 high, 4 medium, 2 low. Each claim was checked against the code at `b517039c6` before the disposition. One fix batch goes to the fe worker; round 2 reviews the delta.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| FA-1 | high | Accepted | `po-detail-page.tsx:40,49` hide and unmount the editor on `isFetching`. Fix: drop `isFetching` from both conditions; keep it only in `disabled` of "Periksa Akses". Test: "Periksa Data" keeps the uncertain sheet open |
| FA-2 | high | Accepted | `po-amend-payload.ts:42-44,91` types and parses the body with the optional key, so T16 (required key, `apps/web/src/features/` outside its ownership) breaks the web typecheck and every amend. Fix: the builder returns the body without `idempotency_key` and its validation does not depend on the key being optional; `use.po-command.ts` adds the key. Test: builder output plus a UUID parses with the T16 shape (key required, no root `po_number`) |
| FA-3 | high | Accepted | `po-detail-page.test.tsx:17-23` mocks `PurchaseOrderDetail` and `refetchQueryTargetsFresh` (FQ08). Fix: render the real page, detail, dialogs and sheet; mock only the service layer; cover AC65, AC68 (failed and paused refresh, toasts), AC72 with `ApiClientError(403)`, AC73 in phase `uncertain`, and FA-1 |
| FA-4 | medium | Accepted | `use.po-command.test.tsx:32` uses a numeric policy revision behind a cast; FQ08 path 5 and the key renewal after success are not tested. Fix as proposed |
| FA-5 | medium | Accepted | `po-detail-page.tsx:51` ignores phase `failed`. Fix: one title helper for lines 51 and 72; test the failed case |
| FA-6 | medium | Accepted | `po-detail-page.tsx:26,33,41-47`: `savedRefreshIdentity` and `accessChecked` outlive their PO and attempt. Fix as proposed, scoped by identity and attempt key |
| FA-7 | medium | Accepted | `use.po-command.ts:45-49` marks `purchasePoKeys.all` stale without a refetch; the sidebar approval count (`use.navigation.ts:23`) stays old. Fix: an active invalidation of the approvals keys outside `refreshQueryKeys` |
| FA-8 | low | Accepted, merged into FC-7 | Same import as FC-7; fixed there |
| FA-9 | low | Accepted | FD10: rename `usePurchaseOrderCommand` to `useActionPurchaseOrderCommand`; remove the unused `poNumber` of `AmendSnapshot` |
