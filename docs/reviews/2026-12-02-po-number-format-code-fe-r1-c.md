# CODE review fe r1, slice C — po-number-format

- Reviewed commit: `b517039c6` (diff `e42831ab0..b517039c6` of the slice files)
- Stage: CODE, track `fe`, round 1, slice C of 4 (slices A to D split the fe diff by file)
- Reviewer: Antigravity 1.5.20 through Orca 1.4.286 (`worker-start --agent antigravity`, detached review worktree `po-number-format-review-fe`), model `gemini-4-neon-xhigh`
- Builder: Codex CLI, model `gpt-6.1-terra`, effort `xhigh`; orchestrator Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_b521ecd66789`, dispatch `ctx_eab464def1e9`, message `msg_baf3895a0dd6`
- Slice files:
  - `apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx`
  - `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx`
  - `apps/web/src/features/purchase/po/components/po-detail-actions.tsx`
  - `apps/web/src/features/purchase/po/components/po-detail-header.tsx`
  - `apps/web/src/features/purchase/po/components/po-detail.tsx`
  - `apps/web/src/test/purchase/po/components/approve-dialog.test.tsx`
  - `apps/web/src/test/purchase/po/components/submit-dialog.test.tsx`
  - `apps/web/src/test/purchase/po/components/submit-dialog.policy.test.tsx`
  - `apps/web/src/test/purchase/po/components/submit-dialog.integration.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-actions.test.tsx`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: Slice C at b517039c6 implements the PO detail pencil entry, attempt-slot action hiding, and outcome-layer adoption in ApproveDialog and SubmitDialog, but has 6 open medium findings in Slice C (unguarded cross-PO close race, conflict/policy error UI remaining active during uncertain state, dropped 429/409/422 resend rejection messages, swallowed pre-send failures, missing settings invalidation on stale policy conflict, and missing AC61/gating UI tests) plus 1 medium finding from the orchestrator note on use.po-command.ts (FA03 sub-feature cycle with purchase/tracking) and 3 low findings.

Findings:
- id: FC-1
  severity: medium
  rule: FS12, ADR 0015 §8
  path: apps/web/src/features/purchase/po/components/po-detail.tsx:297-309
  evidence: SubmitDialog, ApproveDialog, and AmendDrawer receive unconditional `onOpenChange={(open) => setEditor(open ? "<kind>" : null)}`. Because `PurchaseOrderDetailPage` stays mounted across PO-to-PO navigation without `key={slug}` (`apps/web/src/app/(application)/purchase/po/$slug/index.tsx:18`), a late commit from PO A after navigating to PO B closes PO B's active editor: (1) start approve/submit/amend on PO A (in flight) → (2) navigate to PO B (`po-detail-page.tsx:35-37` releases PO A's slot and clears editor) → (3) open "Ubah PO" on PO B → (4) PO A's request resolves 200 OK (the unmounted hook's `readIdentity` captured `options.slug = "po-a"`, so `isCurrent()` stays `true` for the same user) → (5) PO A's `finish()` invokes `onOpenChange(false)` → `setEditor(null)` slams shut PO B's open editor and discards edits. In addition, once close is guarded per `{ slug, kind }` (matching `tracking-detail.tsx:190`), `ApproveDialog` and `SubmitDialog` lack a `slot.committedKey` auto-close effect (matching `tracking-shipment-form-body.tsx:108-112`), so a dialog restored via "Buka Form" while an earlier mount's send is still in flight would remain open and re-enable submit after the original mount commits.
  fix: Guard close callbacks by `{ slug, kind }` (or an open token) so a late close only clears its own editor (`current?.slug === po.slug && current?.kind === kind ? null : current`), and observe `slot.committedKey` in `ApproveDialog` and `SubmitDialog` to close a restored dialog when its own attempt commits elsewhere.

- id: FC-2
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx:43,111,130-138; apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:46,152-160,181-199
  evidence: Both dialogs keep pre-submit queries and conflict/error alerts active during the read-only uncertain state. Scenario 1 (`ApproveDialog`): approve commits on the server (`PENDING_APPROVAL` v2 → `ORDERED` v3), answer is lost (`uncertain = true`), user runs "Periksa Data" and clicks "Buka Form" → `usePurchaseOrderApprovalPreview(po.slug, currentVersion, open)` fires `GET /approval-preview` while uncertain, and lines 111 and 130-138 render `<PoConflictNotice>` (with active "Muat Ulang Data" button) or `preview.isError` (with active "Coba lagi" button) inside the uncertain dialog (contrast `tracking-shipment-form-body.tsx:100-101`: `const isStale = !uncertain && ...`). Scenario 2 (`SubmitDialog`, already triggered during `submit-dialog.policy.test.tsx:73-88`): restoring an uncertain publish while offline causes `usePurchaseApprovalPolicy(open)` to reject (`policyLoadFailed = true`), rendering destructive Alert "Pengaturan PO gagal dimuat. Aksi belum bisa dijalankan." simultaneously with "Status penyimpanan belum pasti" and an enabled "Kirim Ulang" button.
  fix: Gate `usePurchaseOrderApprovalPreview` and `usePurchaseApprovalPolicy` with `open && !uncertain`, and hide `<PoConflictNotice>`, `preview.isError`, `serverVersionAhead`, `modeChanged`, `blockedByPublishKey`, `policyReloadFailed`, and `policyLoadFailed` while `uncertain` is true so only the DS-M07 uncertain notice and read-only summary appear.

- id: FC-3
  severity: medium
  rule: FD03, DS-W03, FS12
  path: apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx:89-92; apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:128-131
  evidence: Both `description` ternaries only display `error.message` when `error instanceof ApiClientError && [401, 403, 404].includes(error.status)`. Scenario: first send loses its answer (`uncertain = true`) → user clicks "Kirim Ulang" → server responds with `429 TOO_MANY_REQUESTS`, `409 IDEMPOTENCY_CONFLICT`, or generic `422 VALIDATION_ERROR` → `useCommandOutcome.resend` stores the `ApiClientError` via `slot.recordResendRejection` (`use-command-outcome.ts:255`) and keeps `uncertain = true` → both dialogs discard `error.message` and display "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali." instead of the actual rate-limit/conflict reason (contrast `tracking-shipment-outcome.tsx:15-19`).
  fix: Extract one PO outcome description helper (also removing the 3-way duplication with `amend-drawer.tsx:189-192`) that mirrors `trackingShipmentOutcomeDescription`: return `reloadError.message`, then identity/401/403/404 messages, then the unreadable-answer fallback only when `classifyMutationOutcome(error) === "uncertain"`, and otherwise `error.message` for any readable `ApiClientError`.

- id: FC-4
  severity: medium
  rule: FD03, FS12
  path: apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx:75-78; apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:110-117
  evidence: Both `submit` handlers swallow caught errors with `catch { /* The slot holds the outcome. */ }` and rely solely on `postReplayRejection ?? firstSendFailure`. Scenario: user queues a first send while offline (`started === false` in `use-command-outcome.ts:178`) and the session identity changes (or a pre-send key mismatch occurs) before the request leaves (`use-command-outcome.ts:95,185-190,199-203`) → `useCommandOutcome` calls `slot.release(key)`, sets `status: "failure"` and `error: caught`, and rethrows → `firstSendFailure`, `postReplayRejection`, `uncertain`, and `errorMessage` are all null/false → the dialog displays zero error feedback and silently resets to idle (contrast `tracking-shipment-form-body.tsx:236-237,338`).
  fix: Render a fallback destructive alert whenever `status === "failure"` and `error` is a non-`ApiClientError` (e.g., `"Sesi berubah. Muat ulang halaman."` for `ApiOutcomeUnknownError("identity")` and a generic Indonesian failure message for other unexpected pre-send errors).

- id: FC-5
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:99-104
  evidence: Regression from `use.po.ts:527-531` when migrating `SubmitDialog` from `useActionPurchaseOrder().submit` to `usePurchaseOrderCommand`. On `isApprovalPolicyConflict(error)` (`409 STALE_PURCHASE_APPROVAL_POLICY_REVISION`), line 104 calls `policyQuery.refetch()` but never invalidates `purchasePoKeys.settings()`, which has `staleTime: 60_000` (`po.queries.ts:87`) and drives the PO detail header CTA (`po-detail.tsx:118`). Scenario: buyer with `order` only opens a DRAFT PO while approval is ON (`settings` cached 60s) → admin switches approval OFF → buyer clicks "Ajukan approval" → 409 stale policy → dialog updates to "Anda tidak punya akses menerbitkan PO" → buyer clicks "Batal" → PO detail header still displays "Ajukan Persetujuan" for up to 60 seconds.
  fix: Call `void queryClient.invalidateQueries({ queryKey: purchasePoKeys.settings() })` alongside `void policyQuery.refetch()` in the `isApprovalPolicyConflict(error)` branch (and add a regression test in `submit-dialog.policy.test.tsx`).

- id: FC-6
  severity: medium
  rule: FQ02, T13 (AC61)
  path: apps/web/src/test/purchase/po/components/submit-dialog.policy.test.tsx:175-191; apps/web/src/test/purchase/po/components/approve-dialog.test.tsx:78-86
  evidence: AC61 (`README.md:357`, Plan T13) requires UI test coverage for both approve and submit returning `409 PURCHASE_ORDER_NUMBER_EXHAUSTED` or `409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET` (server message in Alert, no "Muat Ulang Data" reload) alongside `409 STALE_PURCHASE_ORDER_VERSION`. `approve-dialog.test.tsx:78-86` tests `PURCHASE_ORDER_NUMBER_EXHAUSTED` only (not `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`), and none of the submit test suites (`submit-dialog.policy.test.tsx`, `submit-dialog.test.tsx`, `submit-dialog.integration.test.tsx`, `po-actions.test.tsx`) test `SubmitDialog` receiving `409 PURCHASE_ORDER_NUMBER_EXHAUSTED` or `409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET`. Furthermore, no test covers `po-detail-actions.tsx:92,95,97` hiding the other two commands while `attemptKind` holds the slot (`ui.md:57`) or `po-detail.tsx:165` hiding the pencil when `purchase:po:<category>:amend` is absent or another command holds the slot (`ui.md:84-86`, `frontend-auth` Checklist C).
  fix: Add tests in `submit-dialog.policy.test.tsx` (and `approve-dialog.test.tsx`) for `409 PURCHASE_ORDER_NUMBER_EXHAUSTED` and `409 PURCHASE_FRAGRANCE_PREFIX_NOT_SET` verifying the destructive Alert message and absence of "Muat Ulang Data", plus UI tests verifying `attemptKind` hides the other two write buttons and the pencil is hidden without the category `amend` key or when another command holds the slot.

- id: FC-7
  severity: medium
  rule: FA03, docs/conventions/discovery.md §4
  path: apps/web/src/features/purchase/po/use.po-command.ts:9
  evidence: Evaluated per the orchestrator note (file is outside Slice C's 10 files). First, `@/features/forecast/rm/rm.queries` (`:10`) is allowed by FA03 ("MAY import another feature's queries...") and FS1 (only `.service.ts` is barred) and matches existing `use.po.ts:30` — not a violation. Second, `@/features/purchase/tracking/tracking-scope` (`:9`, and also `po-detail-page.tsx:9`) passes FS1 (not a `.service.ts`), but violates FA03 ("Keep feature dependencies acyclic"): `purchase/tracking` already imports from `purchase/po` in 6 files (`use.tracking.ts:22`, `tracking-access.ts:3`, `tracking-detail.tsx:17-19`, `tracking-list.tsx:18-20`, `tracking-shipments-section.tsx:11`), so importing `purchase/tracking/tracking-scope` from `purchase/po` creates a new sub-feature cycle `purchase/po ↔ purchase/tracking`. Under `docs/conventions/discovery.md` §4, auth-session scope (`currentUserAtom`, `actAsTokenAtom`, `actAsGenerationAtom`) cannot move to `src/hooks/` or `src/lib/` (they never import `@/features/*`); as a second-use auth primitive, its acyclic home is `@/features/auth/`.
  fix: Extract the session-scope helper into `@/features/auth/` (if authorized across track ownership) so both `purchase/tracking` and `purchase/po` import it acyclically, or — to stay within `fe` ownership (`apps/web/src/features/purchase/po/`) — derive the scope directly from `@/features/auth/auth.store` inside `purchase/po` (matching `use.po.ts:33` and `po-capability-guard.tsx:4`) and remove the `purchase/tracking` import.

- id: FC-8
  severity: low
  rule: FU05, DS-B05
  path: apps/web/src/features/purchase/po/components/po-detail-header.tsx:28
  evidence: The pencil icon `<Button aria-label="Ubah tanggal dan nomor PO">` is passed inside `ObjectPageHeader`'s `title` prop, which renders inside `<h1>` (`apps/web/src/components/layout/object-page.tsx:45`). Nesting an interactive button inside `<h1>` appends its `aria-label` to the page heading's accessible name (`"POL20261126001 Ubah tanggal dan nomor PO"`) and aligns the `size-8` icon button on the text baseline of a block `<h1>` instead of the flex `items-center gap-2` row.
  fix: Keep `title={formatPoNumberLabel(po)}` text-only and render the pencil `<Tooltip>...</Tooltip>` at the start of `statuses` (right before `<PurchaseOrderStatusBadge />`), which sits directly to the right of `<h1>` inside `ObjectPageHeader`'s `flex flex-wrap items-center gap-2` row without touching `apps/web/src/components/`.

- id: FC-9
  severity: low
  rule: DS-W03, FU10
  path: apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:109
  evidence: Newly added success toast `notify({ title: "Purchase Order", message: "PO berhasil disimpan." })` introduces a new `"berhasil"` wording violation of DS-W03 ("A success toast SHOULD name the object and the result (`PO dibuat`) without `berhasil`", Known Deviations: "jangan menambah yang baru") and uses generic `"disimpan"` rather than naming whether the PO was submitted for approval or published.
  fix: Pass the response into `finish(data)` and show result-specific wording without `"berhasil"`, e.g. `publishing ? (data.po_number ? `PO ${data.po_number} diterbitkan.` : "PO diterbitkan.") : "PO diajukan untuk persetujuan."`.

- id: FC-10
  severity: low
  rule: FT05
  path: apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx:65-70; apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:91-108
  evidence: Both rejection-acknowledgement `useEffect` calls omit a dependency array (`useEffect(() => { ... });`), causing React to run them on every render instead of only when a rejection arrives (contrast `tracking-shipment-form-body.tsx:217-222`, which keys on `[rejectionKey]`).
  fix: Key each rejection effect on `[rejection?.key]` (or explicit stable dependencies) so it executes only when a new rejection enters the slot.

Verify after merge:
- Confirm built backend services (`approval.service.ts`, `amend.service.ts`) raise every code in `PO_COMMAND_POST_REPLAY_CODES` (`approve`, `submit`, `amend`) strictly after the replay lookup and never before it (Plan N8, N9), and emit `STALE_PURCHASE_ORDER_VERSION`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, and `PURCHASE_ORDER_NUMBER_TAKEN` with the status/code/message shapes mapped by `ApproveDialog` and `SubmitDialog` (`api.md`, `ui.md:153`).
- Confirm `GET /api/app/purchase/po/:slug` returns `number_series`, `number_change_block`, and `retired_po_numbers` (oldest first) driving `po-detail.tsx:165` and `po-detail-header.tsx:34`.
- Confirm backend route `requirePerm` / `requireAnyPerm`, category scope, creator/submitter SoD, and `publish` checks on `POST /:slug/approve`, `POST /:slug/submit`, `PATCH /:slug/amend`, and `GET /:slug` align with `po-detail.tsx` and `po-detail-actions.tsx` permission checks (FS01).
- Confirm live backend replay for `POST /:slug/approve`, `POST /:slug/submit`, and `PATCH /:slug/amend` when "Kirim Ulang" resends the same `idempotency_key` and body (AC44, AC57, AC58).
- Confirm post-merge T16 contract tightening (`idempotency_key` required, root `po_number` removed in `RequestPurchaseOrderAmendSchema`) and full `apps/web` gate, `test:ui`, `check:parity`, and `check:security` on the merged branch.

Coverage:
- Verified `git rev-parse --short HEAD` == `b517039c6` and clean working tree (`git status --short`).
- Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/modules/purchase/po-number-format/{README,ui,flow,api}.md`, `docs/plans/2026-12-02-po-number-format.md` (T11–T14, N5, N6, N9, Ownership), `docs/reviews/2026-12-02-po-number-format-fe-security.md`, `docs/architecture/0015-mutation-outcome-states.md`, `docs/DESIGN.md`, `docs/conventions/{testing-policy,discovery}.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, and `.agents/skills/{frontend-code-review,frontend-security-review,frontend-auth}/SKILL.md`.
- Read the complete Slice C diff (`code-fe-C.diff`) and all 10 Slice C files in full (`approve-dialog.tsx`, `submit-dialog.tsx`, `po-detail-actions.tsx`, `po-detail-header.tsx`, `po-detail.tsx`, `approve-dialog.test.tsx`, `submit-dialog.test.tsx`, `submit-dialog.policy.test.tsx`, `submit-dialog.integration.test.tsx`, `po-actions.test.tsx`), plus contract files (`packages/shared/src/purchase/po/{amend/amend.schema.ts,po-number-series.ts,po.schema.ts}`) and collaborating FE layers (`use.po-command.ts`, `po-detail-page.tsx`, `amend-drawer.tsx`, `use.po.ts`, `po.queries.ts`, `po.service.ts`, `use-command-outcome.ts`, `use-command-attempt-slot.ts`, `use-command-key.ts`, `mutation-outcome.ts`, `tracking-detail.tsx`, `tracking-shipment-form-body.tsx`, `tracking-shipment-outcome.tsx`, `tracking-scope.ts`, `object-page.tsx`, `tooltip.tsx`, `button.tsx`, `dialog.confirm.tsx`, `mutation-outcome-notice.tsx`, `po-detail.test.tsx`, `po-detail-page.test.tsx`, `use.po-command.test.tsx`).
- Checked idempotency lifecycle, race conditions, HTTP N+1/exact call assertions, permission gating, DS-xxx tokens/native controls/banned patterns via read-only grep, and the orchestrator's FA03/FS1/discovery.md §4 note on `use.po-command.ts`.

Limitations:
- Read-only code review: no tests, typechecks, convention scripts, or browser visual checks were executed (per task instructions).
- Backend track (`feature/po-number-format-be`) is not merged into `b517039c6`, so live route/service error codes, replay order, and authorization enforcement are deferred to "Verify after merge".
- Files outside Slice C (other than verifying interfaces/dependencies and evaluating the explicit orchestrator note on `use.po-command.ts`) were not reviewed as full slices because Slices A, B, and D cover them.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 7 medium, 3 low. Each claim was checked against the code at `b517039c6` before the disposition. One fix batch goes to the fe worker; round 2 reviews the delta.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| FC-1 | medium | Accepted | `po-detail.tsx:297-309`: a late close of PO A clears the editor of PO B (no `key={slug}` on the page). Fix: close only the editor of its own slug and kind; approve and submit close a restored dialog when their own attempt commits (`slot.committedKey`) |
| FC-2 | medium | Accepted | `approve-dialog.tsx:43,111,130-138`, `submit-dialog.tsx:46,152-160,181-199` keep preview and policy queries and conflict alerts during `uncertain`. Fix: gate the queries with `open && !uncertain`; while uncertain show only the DS-M07 notice and the read-only summary |
| FC-3 | medium | Accepted | `approve-dialog.tsx:89-92`, `submit-dialog.tsx:128-131` (and `amend-drawer.tsx:189-192`, FB-6) drop readable resend rejections (429, `IDEMPOTENCY_CONFLICT`, 422). Fix: one PO outcome description helper that mirrors `tracking-shipment-outcome.tsx:15-19` |
| FC-4 | medium | Accepted | `approve-dialog.tsx:75-78`, `submit-dialog.tsx:110-117` swallow a pre-send failure (identity change). Fix: show a destructive alert for a failure that is not an `ApiClientError` |
| FC-5 | medium | Accepted | `submit-dialog.tsx:99-104` refetches the policy on `STALE_PURCHASE_APPROVAL_POLICY_REVISION` but not `purchasePoKeys.settings()` (regression of `use.po.ts:527-531`). Fix: invalidate the settings key too; regression test in `submit-dialog.policy.test.tsx` |
| FC-6 | medium | Accepted | AC61: submit has no test for 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED` and `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, approve lacks the prefix code; the attempt-slot hiding (`ui.md:57`) and the pencil gating (`ui.md:84-86`) have no test. Fix: add them (shared with FD-2) |
| FC-7 | medium | Accepted | `use.po-command.ts:9` and `po-detail-page.tsx:9` import `purchase/tracking/tracking-scope`, while `purchase/tracking` imports `purchase/po`: a feature cycle (FA03). Fix: move the generic scope helpers to new `apps/web/src/features/auth/auth-scope.ts`; `tracking-scope.ts` delegates to it with its present exported names (no tracking caller change); `purchase/po` imports `@/features/auth/auth-scope`. The plan extends the `fe` ownership by these two paths (ledger) |
| FC-8 | low | Accepted | `po-detail-header.tsx:28` puts the button inside `<h1>`. Fix: render the pencil first in `statuses`, directly right of the title (user decision A7 holds) |
| FC-9 | low | Accepted | `submit-dialog.tsx:109` adds a new `berhasil` toast. Fix: "PO diajukan untuk persetujuan." or "PO <nomor> diterbitkan." |
| FC-10 | low | Accepted | `approve-dialog.tsx:65-70`, `submit-dialog.tsx:91-108` effects without a dependency array. Fix: key on the rejection key |
