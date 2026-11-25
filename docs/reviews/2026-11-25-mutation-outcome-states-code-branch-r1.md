# CODE review r1 — mutation-outcome-states (whole branch, Standard)

- Reviewed SHA: 9a90a6a86 (diff d3109b3f4..9a90a6a86), 5 slices of at most 10 files
- Reviewer: AGY CLI 1.5.16, model `gemini-4-neon-high`, `agy --mode plan --sandbox` (read-only; tree clean after the run)
- Builders: Codex CLI `gpt-6-luna` (apps/web), Claude Code `claude-opus-5-5` (skills, docs)
- Verdict: REVISE in all 5 slices

## Slice s1 reply

Verdict: REVISE
Summary: [Certain] Slice s1 implements the opt-in `apiFetch` error, pure outcome classifier, and `useCommandKey` cleanly, but `useCommandOutcome` and `api.ts` have 1 high and 5 medium defects affecting post-commit refresh accuracy, identity-change handling, and stale-session cleanup. Most critically, a failed "Periksa Data" reload during an uncertain outcome fires `onRefreshResult(false)`, which falsely signals a confirmed save whose refresh failed.

Findings:
- id: s1-F1
  severity: high
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:107-111,212-217
  evidence: "`refreshTargets` unconditionally calls `options.onRefreshResult?.(fresh)` (line 109), and `checkData` (`Periksa Data`) calls `refreshTargets()` (line 213). Scenario (BR9, BR13): a first save fails with a network error (outcome is `uncertain`, never confirmed). The user clicks `Periksa Data` while offline or during a 500 read error. `refetchTargets` returns `false`, invoking `onRefreshResult(false)`. In the pilot (`tracking-detail.tsx:175-178,87`), this sets `savedRefreshFailed = true`, showing `Pengiriman tersimpan. Data terbaru gagal dimuat.` in the shipments section and hiding `TrackingRefreshNotice` for an unconfirmed write, even after the user discards the sheet."
  fix: "Remove `options.onRefreshResult?.(fresh)` from `refreshTargets`. Call `options.onRefreshResult?.(fresh)` only in `refreshAfterCommit` (and in `checkData` only when `status === 'refresh-failed'`), never during an `uncertain` outcome. Add a test in `use.command-outcome.test.tsx` asserting `onRefreshResult` is not called when `checkData()` fails while uncertain."

- id: s1-F2
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:119-127
  evidence: "The identity-change `useEffect` depends on `[commandKey.reset, options.onPendingAttemptChange, options.pendingAttempt, options.readIdentity]` (line 127) — the `readIdentity` function reference rather than the identity value it returns. Scenario (BR6, AC9, AC22): a caller memoizes `readIdentity` with `useCallback` (as `useFormTrackingShipment` does at `use.tracking.ts:243-246`, reading from the stable Jotai store) and passes a stable `onPendingAttemptChange` (e.g., a `useState` setter or `useCallback`). After an uncertain write, the session identity changes and the component re-renders. Because none of the four dependencies changed, the effect never runs: `onPendingAttemptChange(null)`, `commandKey.reset()`, and `setError(identityError())` are skipped. Meanwhile line 229 sets `canResend = false`, leaving the previous network error instead of the session-changed error and keeping the stale `pendingAttempt`. `use.command-outcome.test.tsx:32` masked this by passing an unmemoized inline arrow for `readIdentity`."
  fix: "Evaluate `const currentIdentity = options.readIdentity()` during render, reuse it for `identityMatches` on line 230, and include `currentIdentity` in the `useEffect` dependency array. Add a test in `use.command-outcome.test.tsx` using a `useCallback`-memoized `readIdentity` and stable `onPendingAttemptChange`."

- id: s1-F3
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:40-47
  evidence: "`refetchTargets` flattens `queryClient.getQueryCache().findAll({ queryKey, exact: true })` across all `queryKeys` and only checks `if (before.length === 0) return false` (line 47). Scenario (BR9, ADR 0013 item 9): `refreshQueryKeys` has two keys `[detailKey, shipmentsKey]`; `detailKey` is cached, but `shipmentsKey` is missing from the cache (evicted or not yet mounted). `before.length` is 1, `refetchQueries` for `shipmentsKey` matches zero queries and resolves immediately (skipped), and `before.every(...)` checks only `detailKey` and returns `true`, treating a skipped target read as fresh."
  fix: "Map each `queryKey` to its cache matches first (`const matchedPerKey = queryKeys.map(...)`) and return `false` if `matchedPerKey.some((matches) => matches.length === 0)` before calling `refetchQueries`. Add a test in `use.command-outcome.test.tsx` with two `refreshQueryKeys` where one is absent from the cache and assert `status` becomes `refresh-failed`."

- id: s1-F4
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:130,151-158,228-237
  evidence: "In `submit()` (lines 153-155), catching `ApiOutcomeUnknownError('identity')` calls `options.onPendingAttemptChange(createdAttempt)` and does not reset `commandKey` (unlike `resend()` at lines 200-203). In addition, `accessError` (line 228) checks only `ApiClientError` 401/403/404, not `ApiOutcomeUnknownError('identity')`. Scenario (BR6): during the first `submit()`, `apiFetch`'s `sessionCurrent()` returns `false` (session rotated or re-authenticated with the same `readIdentity()` scope) and throws `ApiOutcomeUnknownError('identity')`. `submit()` persists `createdAttempt`, `identityMatches` stays `true`, `accessError` is `false`, and `canResend` remains `true`, allowing a resend after a session change. Also, once an identity change clears `pendingAttempt` to `null` while `status` stays `uncertain`, `submit()` (line 130) checks only `inFlight.current || options.pendingAttempt !== null`, not `status === 'uncertain'`."
  fix: "In `submit()` catch, when `caught instanceof ApiOutcomeUnknownError && caught.reason === 'identity'`, call `options.onPendingAttemptChange(null)` and `commandKey.reset()` instead of storing `createdAttempt`, and set `status` to `'uncertain'`. Exclude `error instanceof ApiOutcomeUnknownError && error.reason === 'identity'` from `canResend`, and guard `submit()` against `status === 'uncertain'`."

- id: s1-F5
  severity: medium
  rule: FS12
  path: apps/web/src/lib/api.ts:302
  evidence: "When a 401 triggers `authBridge.refresh()` and `refresh()` throws `StaleSessionError`, line 302 throws `new ApiClientError(401, STALE_IDENTITY_MESSAGE)` even when `options.throwOnUnknownOutcome` is `true`, unlike `assertCurrent()` four lines below (line 306, which throws `new ApiOutcomeUnknownError('identity', cause)` via line 264). Scenario (BR6, BR15): during `resend()`, the access token expired (401), `authBridge.refresh()` runs while the session switches, and `refresh()` throws `StaleSessionError`. `useCommandOutcome.resend()` line 200 checks `caught instanceof ApiOutcomeUnknownError && caught.reason === 'identity'`, misses the `ApiClientError(401)`, and fails to clear `pendingAttempt` and reset `commandKey`."
  fix: "In `apps/web/src/lib/api.ts:302`, wrap the `ApiClientError(401, STALE_IDENTITY_MESSAGE)` in `new ApiOutcomeUnknownError('identity', cause)` when `options.throwOnUnknownOutcome` is `true` (matching `assertCurrent()`). Add a unit test in `api.outcome.test.ts` covering 401 -> `refresh()` throwing `StaleSessionError` with `throwOnUnknownOutcome: true`."

- id: s1-F6
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:84-101
  evidence: "`mutationFn` calls `options.readIdentity()` directly from the render closure (lines 85, 89, 100). Under `networkMode: 'online'`, TanStack Query v5 creates the `Mutation` with `mutationFn` when `mutateAsync` is called; subsequent re-renders do not replace the paused mutation's `mutationFn`. Scenario (BR6, ADR 0013 item 6): a caller of the shared hook passes a render-captured reader (e.g., `readIdentity: () => currentAccountId` from state/props instead of a mutable ref/store). The device is offline, the user clicks `Kirim Ulang`, the account changes and re-renders, and the device returns online. The paused render-1 `mutationFn` evaluates `options.readIdentity()` from render 1 (`account-a`), sees `Object.is('account-a', 'account-a') === true`, and sends the resend under `account-b`'s active Bearer token."
  fix: "Store `readIdentity` in a ref updated each render (`const readIdentityRef = useRef(options.readIdentity); readIdentityRef.current = options.readIdentity;`) and call `readIdentityRef.current()` inside `mutationFn` and the `isCurrent` callback. Add a test in `use.command-outcome.test.tsx` where `readIdentity` reads React state (`useState`) across an offline pause and identity change."

- id: s1-F7
  severity: low
  rule: FQ01
  path: apps/web/src/test/hooks/use.command-outcome.test.tsx:45-293
  evidence: "The `useCommandOutcome` logic suite does not test `checkData()` (successful reload, failed reload setting `reloadError`, recovery from `refresh-failed`, and no `onRefreshResult` call while uncertain), `discard()` (key reset, attempt clear, and in-flight guard), or a confirmed failure on first `submit()` (4xx with body unlocks with `status: 'failure'` and `pendingAttempt: null`). `apps/web/src/test/lib/mutation-outcome.test.ts:1-49` also omits the 4xx-without-body (`null`/`undefined`) branch of `classifyMutationOutcome`."
  fix: "Add unit tests in `use.command-outcome.test.tsx` covering `checkData()`, `discard()`, and first-submit confirmed failure, and add a 4xx-with-null-body case in `mutation-outcome.test.ts`."

Coverage: Checked `/tmp/mutation-outcome-states/code-r1/review-s1.diff` (full, lines 1-974) and all 8 slice files in full (`apps/web/src/lib/api.ts`, `apps/web/src/lib/mutation-outcome.ts`, `apps/web/src/hooks/use-command-key.ts`, `apps/web/src/hooks/use-command-outcome.ts`, `apps/web/src/test/lib/api.outcome.test.ts`, `apps/web/src/test/lib/mutation-outcome.test.ts`, `apps/web/src/test/hooks/use.command-key.test.tsx`, `apps/web/src/test/hooks/use.command-outcome.test.tsx`), cross-checked against `docs/plans/2026-11-25-mutation-outcome-states.md` (BR1-BR15, AC1-AC24, AB1-AB4, N1-N5), `docs/architecture/0013-mutation-outcome-states.md`, `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-testing/references/patterns.md`, and pilot callers (`use.tracking.ts`, `tracking-detail.tsx`, `tracking-shipment-sheet.tsx`) for call-site behavior.
Limitations: No shell commands, tests, or gates were run per the no-shell rule; author gate and test outputs were taken as provided. `@tanstack/query-core` source files under Bun's `node_modules/.bun/` layout were not directly readable by path without shell discovery (s1-F6 relies on TanStack Query v5 `Mutation` construction semantics). Slices s2-s5 (tracking feature code, UI notices, and skills/docs) are outside this slice and were not reviewed in full.

## Slice s2 reply

Verdict: REVISE
Summary: Four high-severity and four medium-severity defects break core BR/AC safety properties in the tracking shipment pilot: viewing another shipment silently deletes a pending uncertain attempt (allowing a new idempotency key), a blocked identity-changed resend triggers a fake success toast and closes the sheet, a failed "Periksa Data" falsely marks an unconfirmed save as saved, and "Muat Ulang" is permanently stuck after creating a new shipment due to a cached `skipToken` query.

Findings:
- id: s2-F1
  severity: high
  rule: FS10, FS12
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:128,143
  evidence: |
    While `pendingShipment` is active (e.g., an uncertain new shipment with `target: {}` and `attempt.identity = [scope, poSlug, null]`, or an uncertain update of `ship-1`), `TrackingDetailBody` sets `canWrite={writable && pendingShipment === null}` on `TrackingShipmentsSection`, but the row button in `tracking-shipments-section.tsx:105` remains clickable as "Lihat" and calls `onOpenShipment(entry.slug)`. `TrackingDetailBody` (`tracking-detail.tsx:143`) then passes `pendingAttempt={pendingShipment?.attempt ?? null}` to `TrackingShipmentSheet` unconditionally without checking whether `pendingShipment.target.shipmentSlug` matches `shipmentEditor.shipmentSlug`, and `useFormTrackingShipment` (`use.tracking.ts:262-267`) forwards `createAttempt`/`updateAttempt` without checking `options.shipmentSlug`. Because `readIdentity` (`use.tracking.ts:243-246`) includes `options.shipmentSlug`, `useCommandOutcome`'s effect (`use-command-outcome.ts:119-127`) sees `attempt.identity !== readIdentity()` and immediately calls `options.onPendingAttemptChange(null)` -> `setPendingShipment(null)`. Scenario: (1) Create a new shipment -> network failure -> uncertain; terminal read closes sheet; access returns. (2) Click "Lihat" on existing `ship-1`. `create`'s effect wipes `pendingShipment` with no BR5 confirmation. (3) Close `ship-1`: "Tambah Pengiriman" reappears and allows submitting the same command with a brand-new idempotency key while the first attempt may have committed. For an uncertain edit of `ship-1`, clicking "Lihat" on `ship-2` also wipes `ship-1`'s pending attempt and shows "Sesi berubah. Muat ulang halaman." on `ship-2`. Violates BR5, BR15, FS10, and FS12.
  fix: Pass `pendingAttempt` to `TrackingShipmentSheet` only when `(pendingShipment.target.shipmentSlug ?? undefined) === (shipmentEditor.shipmentSlug ?? undefined)`, and pass a no-op `onPendingAttemptChange` when viewing a different shipment while a pending attempt exists. Also guard `createAttempt` (`options.shipmentSlug === undefined`) and `updateAttempt` (`options.pendingAttempt.payload.variables.shipmentSlug === options.shipmentSlug`) in `useFormTrackingShipment`, and derive `target` from `attempt.payload` inside `onPendingAttemptChange` (`tracking-detail.tsx:170-173`) instead of reading `shipmentEditor`.

- id: s2-F2
  severity: high
  rule: FS12
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx:154-155,165-166,183-184
  evidence: |
    `useCommandOutcome.resend()` (`use-command-outcome.ts:165-175`) returns `Promise<TResponse | undefined>` and resolves to `undefined` (without throwing) when `!Object.is(options.readIdentity(), attempt.identity)` or `!attempt || inFlight.current`. Likewise, `useCommandOutcome.submit()` (`use-command-outcome.ts:129-130`) resolves to `undefined` when `inFlight.current || options.pendingAttempt !== null`. `TrackingShipmentFormBody` ignores the return value: `await outcome.resend(); done(isNew ? "Pengiriman ditambahkan." : "Pengiriman disimpan.");` (lines 183-184), and similarly for `create.submit` (lines 154-155) and `update.submit` (lines 165-166). Scenario: the sheet is in the uncertain state (`canResend === true`), session identity changes in the store before React re-renders the footer button away, and the user clicks "Kirim Ulang". `outcome.resend()` sends zero requests, sets the identity error, and returns `undefined`; `TrackingShipmentFormBody` immediately calls `done(...)`, displaying a fake success toast ("Pengiriman ditambahkan." / "Pengiriman disimpan.") and closing the sheet while hiding "Sesi berubah. Muat ulang halaman." Violates BR1, BR6, BR8, AC9, AB3, and FS12.
  fix: Check the resolved value before calling `done(...)`: `const saved = await outcome.resend(); if (saved !== undefined) done(isNew ? "Pengiriman ditambahkan." : "Pengiriman disimpan.");` and apply the same `if (saved !== undefined)` check to `create.submit(...)` and `update.submit(...)`.

- id: s2-F3
  severity: high
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:143,160-163
  evidence: |
    In `useCommandOutcome` (`use-command-outcome.ts:107-111,212-216`), `checkData()` calls `refreshTargets()`, which unconditionally invokes `options.onRefreshResult?.(fresh)`. `useFormTrackingShipment` (`use.tracking.ts:276,291`) forwards `options.onRefreshResult` directly, and `TrackingDetailBody` (`tracking-detail.tsx:143`) wires `onRefreshResult={(fresh) => onShipmentRefreshResult(shipmentEditor, fresh)}`, which sets `savedRefresh` when `fresh === false` (`tracking-detail.tsx:160-163`). Scenario: a shipment save fails with a network error -> outcome is uncertain (NOT confirmed). The user clicks "Periksa Data" while offline or while the read fails -> `checkData()` triggers `onRefreshResult(false)` -> `savedRefreshFailed` becomes `true`. `TrackingShipmentsSection` (`tracking-shipments-section.tsx:119`) renders `"Pengiriman tersimpan. Data terbaru gagal dimuat."` with "Muat Ulang" (and `TrackingDetailBody:87` hides `TrackingRefreshNotice`). If the user then confirms "Tutup" to discard the uncertain attempt, the page still tells the user the shipment was saved even though it was never confirmed. Violates BR1, BR9, BR13, FS12, and DS-M07.
  fix: Fire `onRefreshResult` only from post-commit `refreshAfterCommit` (never from `checkData`), or pass a separate callback for post-commit refresh so a failed "Periksa Data" only sets `reloadError` inside the uncertain sheet and never sets `savedRefresh` in `TrackingDetail`.

- id: s2-F4
  severity: high
  rule: FS12, FD05
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:180-195
  evidence: |
    When "Tambah Pengiriman" opens (`shipmentSlug === undefined`), `TrackingShipmentSheet` (`tracking-shipment-sheet.tsx:345`) calls `useTrackingShipment(poSlug, undefined)`. `trackingQueries.shipment` (`tracking.queries.ts:23-24,441-449`) creates a cache entry keyed `["purchase-tracking", scope, "shipment", poSlug, ""]` with `queryFn: skipToken` (`status: "pending"`, `dataUpdateCount: 0`), which remains in the cache for `gcTime` after the sheet closes. Scenario: (1) User creates a new shipment (201) -> sheet closes, post-commit refresh fails (AC12) -> Pengiriman shows `"Pengiriman tersimpan. Data terbaru gagal dimuat."` with "Muat Ulang". (2) Network recovers and user clicks "Muat Ulang" (`retrySavedRefresh`). (3) `tracking-detail.tsx:184-188` collects all cached queries for `poSlug` where `kind` is `"detail" | "shipments" | "changes" | "shipment"`, which matches `["purchase-tracking", scope, "shipment", poSlug, ""]`. (4) Because a `skipToken` query cannot transition to `status === "success"` with `dataUpdateCount > count` (line 191), `fresh` is always `false` and `setSavedRefresh(null)` can never execute. The notice stays stuck forever even when all real PO reads succeed (violates BR9 and AC13). Additionally, `retrySavedRefresh` duplicates `refetchTargets` from `use-command-outcome.ts:34-62` and omits `try/finally` around `setSavedRefreshRetrying(false)`.
  fix: Filter `targets` to active, enabled tracking reads for the PO (`kind === "detail" || kind === "shipments" || kind === "changes"` per `ui.md:108`, or exclude empty/disabled `skipToken` `shipment` entries), extract a shared freshness-refetch helper so `use-command-outcome.ts` and `tracking-detail.tsx` do not duplicate the `dataUpdatedAt`/`dataUpdateCount` logic, and wrap `setSavedRefreshRetrying(false)` in `try/finally`.

- id: s2-F5
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/tracking/use.tracking.ts:247-261
  evidence: |
    Previously `useFormTrackingShipment` called `queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" })` on success. Now it only refetches `refreshQueryKeys`, which contains `detail`, currently cached `shipments` keys, and optional `shipment`: (1) `changes` (`GET /:poSlug/changes`, rendered on the same PO detail page in `TrackingChangesSection` and listed in `ui.md:108` and `tracking-detail.tsx:187`) is never refetched or invalidated after a shipment create or update, leaving `Riwayat Perubahan` stale on screen. (2) `list` (`GET /`, `staleTime: TRACKING_PO_STALE_MS = 5_000`) is never invalidated, violating FD05 ("invalidateQueries({ queryKey: [FEATURE_KEY], type: 'all' }) after every mutation") so returning to the worklist within 5 seconds shows stale PO tracking status. (3) `refreshQueryKeys` is computed inside `useMemo(..., [options.poSlug, options.shipmentSlug, queryClient, scope])`: because `queryClient` is a stable reference, any `shipments` query added to the cache after the sheet mounts (e.g., after a terminal-read `resetQueries` or paging) is never included.
  fix: Resolve query keys dynamically when refreshing (pass a key-getter or compute at call time instead of freezing `findAll()` in `useMemo`), include `changes` in post-commit refresh while keeping `checkData` scoped to `detail`, `shipments`, and optional `shipment` (BR13), and call `void queryClient.invalidateQueries({ queryKey: purchaseTrackingKeys.all, type: "all" })` (or invalidate `list` and inactive pages) after a confirmed commit outside the mutation promise.

- id: s2-F6
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx:114
  evidence: |
    `TrackingShipmentFormBody` initializes `useForm` unconditionally with `defaultValues: shipmentFormDefaults(base.shipment, base.detail.items)`. Scenario (AC21/AC24, BR15): user fills a new shipment (`transport_choice: "AIR"`, `reference: "AWB-999"`, item quantity `10`) and submits -> uncertain -> terminal read (403) unmounts the sheet -> access returns via "Periksa Akses" -> user clicks "Buka Form". The remounted read-only sheet displays empty fields and default `"Laut (SEA)"` instead of the pending attempt's payload that "Kirim Ulang" will send (`ui.md:215`). For a restored shipment edit, fields show pre-edit saved values; if "Kirim Ulang" then rejects with a listed post-replay code such as `REASON_REQUIRED` and unlocks the form, the user's edited draft is gone and adding only a reason triggers `"Minimal satu data pengiriman harus diubah"`.
  fix: When `pendingAttempt` is non-null on mount, populate `defaultValues` from `pendingAttempt.payload.variables.body` merged onto `shipmentFormDefaults(base.shipment, base.detail.items)` so the restored read-only sheet accurately displays the pending payload and preserves the user's edits if a post-replay code unlocks the form.

- id: s2-F7
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx:100-101,255-256
  evidence: |
    When editing an existing shipment (`base.shipment.revision === 1`), if the first PATCH committed on the server (bumping `revision` to `2`) while the response was lost, clicking "Periksa Data" refetches `GET /:poSlug/shipments/:shipmentSlug` and receives `shipment.revision === 2`. Line 100 computes `liveConflict = base.shipment !== null && shipment !== null && shipment.revision !== base.shipment.revision` (`true`), making `isStale = true`. Line 255 then renders `TrackingStaleNotice` (`"Data sudah berubah. Muat ulang sebelum menyimpan lagi."`) with an enabled "Muat ulang" button directly above `TrackingShipmentUncertainNotice`. Clicking "Muat ulang" calls `reload()` (lines 219-232), calling `setBase(fresh)` and `form.reset(...)` while the sheet is supposed to stay locked in the uncertain state (BR3, DS-M07), desynchronizing the displayed form from `pendingAttempt.payload`.
  fix: Render `TrackingStaleNotice` only when `{isStale && !uncertain && <TrackingStaleNotice ... />}` and return early from `reload()` when `uncertain` is `true`.

- id: s2-F8
  severity: medium
  rule: FD03, FS12
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx:167-173
  evidence: |
    In `send`'s `catch` block, errors are surfaced only when `classifyMutationOutcome(error) !== "uncertain" && error instanceof ApiClientError`. Scenario: user submits a first save while offline (`networkMode: 'online'`); session identity changes before `mutationFn` runs; device goes online; `useCommandOutcome` (`use-command-outcome.ts:85,153-159`) throws `ApiOutcomeUnknownError('identity')` before `onAttemptCreated` runs, setting `status = 'failure'` (so `uncertain` is `false`). `send` catches `ApiOutcomeUnknownError('identity')`, sees `classifyMutationOutcome(error) === "uncertain"` (and not `ApiClientError`), and does nothing. Because `uncertain` is `false`, `TrackingShipmentUncertainNotice` does not render either. The failure is completely swallowed with zero user feedback (violates FD03 and BR6). Any non-`ApiClientError` thrown before `onAttemptCreated` hits the same silent swallow.
  fix: When `send` catches an error that did not enter the uncertain state (no pending attempt created), surface it in `form.setError("root", { message })` — showing `"Sesi berubah. Muat ulang halaman."` for `ApiOutcomeUnknownError('identity')` and a generic Indonesian error message for any other unexpected non-`ApiClientError`.

- id: s2-F9
  severity: low
  rule: DS-N05
  path: apps/web/src/components/ui/mutation-outcome-notice.tsx:4-25
  evidence: |
    `DS-N05` (`docs/DESIGN.md:436-438`) requires every new shared primitive in `apps/web/src/components/ui/` to accept and forward `className` via `cn()`. `MutationOutcomeNoticeProps` omits `className` and hardcodes `className="rounded-md"` on `<Alert>`.
  fix: Add `className?: string` to `MutationOutcomeNoticeProps` and pass `className={cn("rounded-md", className)}` to `<Alert>`.

- id: s2-F10
  severity: low
  rule: DS-W01
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-outcome.tsx:47-54
  evidence: |
    `TrackingShipmentUncertainFooter` always renders `<Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Batal</Button>` even when `canResend` is `false`. Plan BR6 and AC10 state that when identity changes or "Kirim Ulang" gets 401/403/404, "Only 'Periksa Data' and 'Tutup' remain", matching DS-W01 (`Tutup` dismisses a message/read-only view, as used on the read-only sheet at `tracking-shipment-sheet.tsx:248`).
  fix: Label the footer outline button `{canResend ? "Batal" : "Tutup"}` in `TrackingShipmentUncertainFooter` while keeping the BR5 close confirmation dialog on `onCancel`.

Coverage:
- Reviewed the full slice s2 diff (`/tmp/mutation-outcome-states/code-r1/review-s2.diff`, lines 1-894) and read all 10 slice files in full: `alert.tsx`, `mutation-outcome-notice.tsx`, `tracking.service.ts`, `use.tracking.ts`, `tracking-detail.tsx`, `tracking-shipment-sheet.tsx`, `tracking-shipment-outcome.tsx`, `tracking-shipment-close-dialog.tsx`, `tracking-shipment-load-state.tsx`, and `tracking-shipments-section.tsx`.
- Checked requirements against `docs/plans/2026-11-25-mutation-outcome-states.md` (BR1-BR15, AC1-AC24, AB1-AB4, Clarifications, Tasks T10-T12, Notes N1-N5), `docs/architecture/0013-mutation-outcome-states.md`, `docs/modules/purchase/tracking/ui.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `docs/DESIGN.md`, and `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md`.
- Verified backend post-replay error codes against `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`executeCommand`, `runCreateShipment`, `runUpdateShipment`) and cross-checked interactions with `apps/web/src/hooks/use-command-outcome.ts`, `use-command-key.ts`, `lib/mutation-outcome.ts`, `lib/api.ts`, `tracking.queries.ts`, `tracking-form.schema.ts`, `tracking-scope.ts`, `tracking-access.ts`, `tracking-errors.ts`, `tracking-changes-section.tsx`, `date-picker.tsx`, `dialog.confirm.tsx`, and `tracking-detail.test.tsx`.

Limitations:
- No shell commands, tests, typecheck, or convention/arch gates were executed per the no-shell review rule; author evidence was accepted as reported.
- Test files and skills/docs diffs belonging to other slices (s1, s3-s5) were not exhaustively audited here, except targeted reads of `use-command-outcome.ts`, `tracking-detail.test.tsx`, `tracking-shipment-sheet.test.tsx`, and `mutation-outcome-notice.test.tsx` to verify slice s2 behavior.

## Slice s3 reply

Verdict: REVISE
Summary: [Certain] The tracking pilot test slice leaves major FQ08 and plan acceptance paths untested across `use.tracking.test.tsx`, `tracking-detail.test.tsx`, `tracking-shipment-sheet.test.tsx`, and `tracking.service.test.ts`. Most critically, `useFormTrackingShipment` omits identity-change, offline-wait identity-change, 429 resend, changed-payload refusal, and paused-refresh tests, while `tracking-detail.test.tsx` stubs `TrackingShipmentSheet` for the AC12 and AC24 hand-off cases and never verifies success/error toasts, `Kirim Ulang` completion after restore, or `Muat Ulang` (AC13).

Findings:
- id: s3-F1
  severity: high
  rule: FQ08
  path: apps/web/src/test/purchase/tracking/use.tracking.test.tsx:689-776
  evidence: |
    `FQ08` (`rules.md:144`, `frontend-testing/references/patterns.md:177-185`) requires every write hook on the outcome layer to test: (1) identity change before resend, including an offline-waiting resend (`onlineManager.setOnline(false)` -> `resend()` -> identity change -> `onlineManager.setOnline(true)`) with zero further service calls (AC9, AC22); (2) a 429 rejected resend and a subsequent `submit()` with a different payload sending nothing (AC20); and (3) a commit whose refresh stays paused offline (AC14). None of these exist in `describe("useFormTrackingShipment")` (`lines 689-776`; `onlineManager` is not even imported). Testing `useCommandOutcome` with a local ref in `use.command-outcome.test.tsx` does not verify `useFormTrackingShipment`'s Jotai store wiring (`useScope` / `trackingAuthScopeFromStore(store)` / `trackingShipmentIdentity(current(), poSlug, shipmentSlug)`): if `useFormTrackingShipment` closed over reactive `scope` instead of `current()`, an offline resend after `currentUserAtom` or `beginActAsAtom` changed could dispatch under the wrong actor (BR6, F11) while `use.tracking.test.tsx` stays green.
  fix: |
    Add tests in `describe("useFormTrackingShipment")` for: (a) switching `currentUserAtom` and `beginActAsAtom` before `resend()` and during an offline-paused `resend()`, asserting zero additional calls to `createShipmentMock`/`updateShipmentMock` and cleared `pendingAttempt`; (b) a `429` resend rejection followed by `submit()` with a changed payload, asserting status remains `"uncertain"` and no extra service call runs; and (c) a confirmed save while `onlineManager.setOnline(false)` resolving to status `"refresh-failed"`.

- id: s3-F2
  severity: high
  rule: FQ08
  path: apps/web/src/test/purchase/tracking/tracking-detail.test.tsx:204-278
  evidence: |
    `FQ08` (`patterns.md:187-189`) and Plan T12 Verification (`docs/plans/2026-11-25-mutation-outcome-states.md:314`) require rendering `TrackingDetail` together with the real `TrackingShipmentSheet` (mocking only the feature hook module, not the dialog) to prove the hand-off. In `describe("pending shipment outcome")`:
    1. AC12 (`lines 246-256`) leaves `realSheetMode.enabled = false` (renders the fake `<div role="dialog" aria-label="Form Pengiriman" />`) and calls `shipmentSheetProps.onRefreshResult?.(false)` and `shipmentSheetProps.onOpenChange?.(false)` directly instead of saving through the real sheet. Neither `tracking-detail.test.tsx` nor `tracking-shipment-sheet.test.tsx` imports or asserts `notificationAtom` (one success toast, AC6/AC12) or `errorAtom` (no error toast, AC12).
    2. AC13 (`line 254`) only checks that `"Muat Ulang"` is rendered and never clicks it; `TrackingDetail`'s `retrySavedRefresh` (`tracking-detail.tsx:180-195`) — clearing the notice on fresh refetch and keeping it on failed/paused refetch — has zero test coverage.
    3. AC21 (`lines 205-244`) sets `shipmentOutcomeStatus = "uncertain"` globally before mounting (`line 207`), so the sheet shows `"Kirim Ulang"` regardless of `pendingAttempt` restoration, and never clicks `"Kirim Ulang"` after `"Buka Form"` to verify replay dispatch, one success toast, and sheet close.
    4. AC24 (`lines 258-277`) leaves `realSheetMode.enabled = false` and never clicks `"Buka Form"` to prove the real sheet opens in uncertain mode when `shippable_qty` is 0.
  fix: |
    Make the mocked `useFormTrackingShipment` in `tracking-detail.test.tsx` derive `status` and `canResend` from its `options.pendingAttempt` argument and invoke `options.onRefreshResult` / `options.onPendingAttemptChange`. Run AC6, AC12, AC21, and AC24 with `realSheetMode.enabled = true`: assert `store.get(notificationAtom)` gets one success toast, `store.get(errorAtom)` stays `null`, the sheet closes, and `"Pengiriman tersimpan. Data terbaru gagal dimuat."` renders in `"Pengiriman"` after unmount; click `"Muat Ulang"` against seeded `QueryClient` entries to prove AC13 (clears on fresh refetch, stays on failed/paused refetch); click `"Kirim Ulang"` in AC21; and click `"Buka Form"` in AC24 to confirm the real sheet opens in uncertain state.

- id: s3-F3
  severity: medium
  rule: FQ07
  path: apps/web/src/test/purchase/tracking/use.tracking.test.tsx:689-776
  evidence: |
    `FQ07` (`rules.md:143`) requires mutations with an `idempotency_key` to assert key reuse and key reset, and `BR11` (`docs/plans/2026-11-25-mutation-outcome-states.md:155`) requires that after a confirmed failure an unchanged retry reuses the key, a changed payload rotates the key, and `update` on `409 STALE_VERSION` leaves the cache untouched. The diff deleted the prior `useFormTrackingShipment` tests (`review-s3.diff:689-734,825-849`) covering key reset after success, key reuse/rotation on confirmed failure, separate `create`/`update` keys, and no cache invalidation on `STALE_VERSION`. The replacement tests (`lines 701-775`) only check key reuse on `create.resend()` after an uncertain error (`lines 709-723`), leaving key reset after success and BR11 confirmed-failure key behavior untested on `useFormTrackingShipment`.
  fix: |
    Restore tests in `describe("useFormTrackingShipment")` verifying: (a) after a confirmed 4xx failure, retrying unchanged input reuses the same `idempotency_key` and submitting changed input rotates to a new UUID; (b) after a confirmed success, the next submit sends a new UUID; and (c) `update` on `409 STALE_VERSION` does not refetch or invalidate tracking queries.

- id: s3-F4
  severity: medium
  rule: FQ07
  path: apps/web/src/test/purchase/tracking/tracking.service.test.ts:111-125
  evidence: |
    This branch added a `guard?: ReadGuard` parameter to `createShipment` and `updateShipment` (`apps/web/src/features/purchase/tracking/tracking.service.ts:118-147`) to forward `isCurrent: guard` to `apiFetch` for post-send identity enforcement (BR6, ADR 0013 item 6). `tracking.service.test.ts` asserts `isCurrent: guard` only on read helpers `detail` and `shipments` (`lines 164-174`); neither `createShipment` nor `updateShipment` is tested with a `guard` argument. Dropping `...(guard ? { isCurrent: guard } : {})` from either write service would go undetected.
  fix: |
    Add a test in `describe("tracking.service writes")` calling `createShipment("po-a", createBody, guard)` and `updateShipment("po-a", "ship-a", updateBody, guard)` and asserting the exact `apiFetchMock.mock.calls` include `{ method, json, throwOnUnknownOutcome: true, isCurrent: guard }`.

- id: s3-F5
  severity: medium
  rule: FQ02
  path: apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx:78
  evidence: |
    Two behavior-risk UI paths in `TrackingShipmentSheet` / `tracking-shipment-outcome.tsx` remain untested:
    1. Identity-change and 401/403/404 resend blocking (AC9, AC10; `tracking-shipment-outcome.tsx:12-14,51`): `useShipmentOutcomeMock` (`line 88`) forces `canResend = true` whenever `status === "uncertain"`, and `describe("uncertain shipment outcome presentation")` (`lines 1041-1064`) only covers 500, 502, invalid-response 500, and 429. Neither `"Sesi berubah. Muat ulang halaman."` (AC9) nor `TRACKING_DENIED_MESSAGE` on 403/404 with `"Kirim Ulang"` hidden via `canResend: false` (AC10) is tested anywhere in the UI suite.
    2. Post-replay unlock on `Kirim Ulang` (AC11; `tracking-shipment-sheet.tsx:185-195`): `submitLikeOutcome` (`line 78`) hardcodes `replay ? "uncertain" : classifyMutationOutcome(error)`, so `TrackingShipmentFormBody.resend()`'s catch block that extracts `submittedSlugs` from `pendingAttempt` and delegates `STALE_VERSION` / `PO_NOT_EDITABLE` / `REASON_REQUIRED` to `fail(...)` is never executed.
  fix: |
    Let `useShipmentOutcomeMock` honor a configurable `canResend` (false for identity-change and 401/403/404 errors) and transition `resend` to `"failure"` for listed post-replay codes. Add tests asserting: (a) `ApiOutcomeUnknownError("identity", ...)` shows `"Sesi berubah. Muat ulang halaman."` and omits `"Kirim Ulang"`; (b) `403` on resend shows `"PO tidak ditemukan atau Anda tidak memiliki akses"` and omits `"Kirim Ulang"`; and (c) `409 STALE_VERSION` on resend unlocks the form and renders `TrackingStaleNotice`.

- id: s3-F6
  severity: low
  rule: -
  path: apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx:45-53
  evidence: |
    Dead test code left from the pre-outcome hook shape: `tracking-shipment-sheet.test.tsx` retains unused `settleLikeQuery` (`lines 45-53`) and dead `mutate`/`isPending` mock properties (`lines 108-109, 121-122`); `tracking-real-date-picker.test.tsx` retains dead `mutate`/`isPending` mock properties (`lines 34-35`); and `tracking-detail.test.tsx` declares `authStore` (`line 93`) and assigns it in `lines 209, 260` without ever reading it there.
  fix: |
    Remove `settleLikeQuery` and the unused `mutate`/`isPending` properties from `tracking-shipment-sheet.test.tsx` and `tracking-real-date-picker.test.tsx`, and remove the unused `authStore` variable from `tracking-detail.test.tsx` (or assert toast atoms against the local `store` when fixing `s3-F2`).

Coverage: Checked `/tmp/mutation-outcome-states/code-r1/review-s3.diff` (all 866 lines) and read in full `apps/web/src/test/components/ui/mutation-outcome-notice.test.tsx`, `apps/web/src/test/purchase/tracking/tracking.service.test.ts`, `apps/web/src/test/purchase/tracking/use.tracking.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx`, and `apps/web/src/test/purchase/tracking/tracking-real-date-picker.test.tsx`. Cross-checked against `tracking.service.ts`, `use.tracking.ts`, `use-command-outcome.ts`, `use.command-outcome.test.tsx`, `tracking-detail.tsx`, `tracking-shipments-section.tsx`, `tracking-shipment-sheet.tsx`, `tracking-shipment-outcome.tsx`, `mutation-outcome-notice.tsx`, `render-with-store.tsx`, `fixtures.ts`, `docs/plans/2026-11-25-mutation-outcome-states.md` (BR1–BR15, AC1–AC24, AB1–AB4, T10–T12, N1–N5), `docs/architecture/0013-mutation-outcome-states.md`, `docs/modules/purchase/tracking/ui.md`, `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, and `.agents/skills/frontend-testing/references/patterns.md`.
Limitations: Under the no-shell read-only review rule, I did not execute Vitest, typecheck, or git commands; test pass status relies on the author's reported gate evidence on commit `9a90a6a8674aa47f78943ea2307b361d37990ad7`. Production code in slices s1–s2 and skills/docs in slices s4–s5 were read only as reference for slice s3, not audited in full.

## Slice s4 reply

Verdict: REVISE
Summary: Three medium findings and four low findings exist in slice s4. The FS12 classifier text in the binding rule catalog and API client/forms skills disagrees with `classifyMutationOutcome` after the T13 security fix (omitting non-`ApiClientError` post-send errors, bodyless 4xx, and `INTERNAL_SERVER_ERROR` in two skills), and `form-component.md` still recommends resetting the idempotency key in dialog hook state on every reopen. **[Certain]**

Findings:
- id: s4-F1
  severity: medium
  rule: FS12
  path: .agents/skills/frontend-dev-flow/references/rules.md:131
  evidence: FS12 in `rules.md:131` and the classifier row in `.agents/skills/frontend-api-client/references/client.md:335` list only `ApiOutcomeUnknownError` (rejected/aborted `fetch`, unreadable 2xx body, session change after send) and a 5xx without the backend envelope or with `INTERNAL_SERVER_ERROR` as uncertain. After T13 security fix `dc44b0437` (finding O1/S2 in `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md:5-6,34`), `apps/web/src/lib/mutation-outcome.ts:6-20` classifies any non-`ApiClientError` thrown after the send (for example a `TypeError` in response mapping) and any 4xx with `body === null || body === undefined` as `'uncertain'`. Leaving those cases out of the binding rule text invites future hooks to reintroduce finding O1/S2 by unlocking the form after an untyped post-send error.
  fix: Update `rules.md:131` and `client.md:335` to state that `classifyMutationOutcome` is fail-safe: only a 4xx with a body or a 5xx with a domain code other than `INTERNAL_SERVER_ERROR` is a confirmed failure, and every other post-send error (`ApiOutcomeUnknownError`, 5xx without a domain code or with `INTERNAL_SERVER_ERROR`, bodyless 4xx, or any non-`ApiClientError`) stays uncertain.

- id: s4-F2
  severity: medium
  rule: FS12
  path: .agents/skills/frontend-api-client/SKILL.md:152-153
  evidence: `frontend-api-client/SKILL.md:152-153` says "a 5xx without a domain code is uncertain, not a failure", and `.agents/skills/frontend-forms/references/form-component.md:97` says "Answer lost: network, abort, 5xx without a domain code, unreadable 2xx (FS12)". Both omit `INTERNAL_SERVER_ERROR`, and `form-component.md:97` also omits session change after the send and untyped post-send errors. Because the backend `errorHandler` emits HTTP 500 with `code: "INTERNAL_SERVER_ERROR"` (plan F14), following these two files literally treats an unhandled server 500 as a confirmed failure, contradicting BR1, `rules.md:131`, and `apps/web/src/lib/mutation-outcome.ts:12`.
  fix: Change `frontend-api-client/SKILL.md:152-153` to say "a 5xx without a domain code or with `INTERNAL_SERVER_ERROR` (or any non-`ApiClientError` after the send) is uncertain, not a failure". Update `form-component.md:97` to include 5xx with `INTERNAL_SERVER_ERROR`, session change after the send, and untyped post-send errors.

- id: s4-F3
  severity: medium
  rule: FS10, FS12
  path: .agents/skills/frontend-forms/references/form-component.md:93
  evidence: `form-component.md` contradicts itself and FS10/FS12/BR6/BR7 in three lines: (1) line 93 ("Dialog opens (`open` false -> true) | New `crypto.randomUUID()`") and the verdict table at lines 119-121 ("Hook state, reset on open and on success | Dialog reopened: New key | **Use this**") recommend renewing the key in dialog hook state on every reopen, contradicting line 98 (pending attempt kept in the page on terminal-read unmount), line 101 (`use-command-key` + `use-command-outcome`), and FS10 (`rules.md:129`); (2) line 99 ("A resend rejected before the server's replay check (429, 401/403/404, generic 422) | Same key; still uncertain") narrows BR7/FS12 (any rejection not in the caller's post-replay code list stays uncertain, including 409 `IDEMPOTENCY_CONFLICT` and 5xx, per `apps/web/src/hooks/use-command-outcome.ts:195-205`) and omits BR6 (401/403/404 on resend also stops offering "Kirim Ulang", `use-command-outcome.ts:228,237`).
  fix: Add the FS12 uncertain-outcome exception to line 93 and replace the recommended row at line 121 so new write forms use `@/hooks/use-command-key` and `@/hooks/use-command-outcome` with the pending attempt held by the mounted parent while uncertain. Update line 99 to state that any resend rejection outside the command's post-replay allowlist (including 429, 401/403/404, generic 422, 409 `IDEMPOTENCY_CONFLICT`, and 5xx) keeps the key and stays uncertain, and that 401/403/404 also removes "Kirim Ulang".

- id: s4-F4
  severity: low
  rule: FS12
  path: .agents/skills/frontend-api-client/references/client.md:87-91
  evidence: `client.md:334` refers to "`apiFetch` opt-in flag in `RequestOptions` (`@/lib/api`)" and `client.md:340` says the hook "passes `isCurrent`", yet neither `client.md` nor `frontend-api-client/SKILL.md:54-55,149,152` names the actual property `throwOnUnknownOutcome`. In the same file, `client.md:8` omits `ApiOutcomeUnknownError` and `apiErrorCode`, and the `RequestOptions` snippet at `client.md:87-91` omits both `isCurrent` and `throwOnUnknownOutcome` (`apps/web/src/lib/api.ts:44,55,150,152`). Also `frontend-api-client/SKILL.md:151` tells callers to narrow only with `instanceof ApiClientError` directly below the new `ApiOutcomeUnknownError` row.
  fix: Document `isCurrent?: () => boolean` and `throwOnUnknownOutcome?: boolean` in `RequestOptions` (`client.md:87-91`), name `throwOnUnknownOutcome` in `client.md:334` and `SKILL.md:54-55,149,152`, add `ApiOutcomeUnknownError` and `apiErrorCode` to `client.md:8` and `SKILL.md:15`, and mention narrowing `ApiOutcomeUnknownError` / `classifyMutationOutcome` in `SKILL.md:151`.

- id: s4-F5
  severity: low
  rule: FS10, FS12, FT05
  path: .agents/skills/frontend-forms/SKILL.md:94-95
  evidence: Three cross-referenced skill entries still state pre-FS12 rules without the uncertain-outcome exception: (1) `frontend-forms/SKILL.md:94-95` points to `references/server-errors-and-dialogs.md` (`same`), where line 49 still states `5xx, network | errorAtom toast; fields untouched` and line 71 still states `A dialog with an idempotency key resets the key on open (form-component.md)`; (2) `.agents/skills/frontend-dev-flow/references/rules.md:63` (FT05) still lists `the idempotency key reset when a dialog opens (FS10)` without the exception that `.agents/skills/frontend-dev-flow/references/react.md:90-91` added; (3) `.agents/skills/frontend-testing/references/patterns.md:166` still lists `a new key per dialog open` without noting the FS12 exception that `.agents/skills/frontend-testing/SKILL.md:18` added.
  fix: Add the FS12 uncertain-outcome exception to `rules.md:63` (FT05), `frontend-testing/references/patterns.md:166`, and `frontend-forms/references/server-errors-and-dialogs.md:49,71`.

- id: s4-F6
  severity: low
  rule: FQ08
  path: .agents/skills/frontend-testing/references/patterns.md:182
  evidence: `patterns.md:182` instructs tests to assert `"Kirim Ulang" sends the identical body and key (mock.calls[1] equals mock.calls[0])`. Because `useCommandOutcome` passes a fresh `isCurrent` arrow closure on each send (`apps/web/src/hooks/use-command-outcome.ts:88-90,100`), a literal `expect(mock.calls[1]).toEqual(mock.calls[0])` fails in Vitest for services that take `isCurrent`; the reference test (`apps/web/src/test/purchase/tracking/use.tracking.test.tsx:719-720`) instead compares `mock.calls[0]?.slice(0, 2)` and asserts `expect.any(Function)` for the guard. Separately, `docs/architecture/0013-mutation-outcome-states.md:66-68` still states "FQ08 requires two tests per write hook" (server rejection and lost answer), contradicting the five hook paths and UI hand-off required by `rules.md:144` and `patterns.md:179-189`.
  fix: Update `patterns.md:182` to assert that the path and body (including `idempotency_key`) match across `mock.calls[0]` and `mock.calls[1]` while matching the `isCurrent` guard with `expect.any(Function)`, and align ADR 0013 item 11 (`docs/architecture/0013-mutation-outcome-states.md:66-68`) with the full FQ08 requirements in `rules.md:144`.

- id: s4-F7
  severity: low
  rule: FU10
  path: .agents/skills/frontend-dev-flow/references/rules.md:114
  evidence: `FU10` in the binding rule catalog lists `DS-M01–M06`, excluding the new `DS-M07` rule added in `docs/DESIGN.md:673-683` and cited by `frontend-forms/SKILL.md:129` and `frontend-forms/references/form-component.md:104`.
  fix: Update `DS-M01–M06` in `rules.md:114` to `DS-M01–M07` (and optionally cite `DS-M07` in `FS12` at `rules.md:131`).

Coverage: Checked `/tmp/mutation-outcome-states/code-r1/review-s4.diff` in full and all nine slice s4 files in full (`frontend-dev-flow/references/{rules,anti-patterns,react}.md`, `frontend-api-client/{SKILL.md,references/client.md}`, `frontend-forms/{SKILL.md,references/form-component.md}`, `frontend-testing/{SKILL.md,references/patterns.md}`), cross-checked against `docs/plans/2026-11-25-mutation-outcome-states.md` (BR1-BR15, AC1-AC24, AB1-AB4, Tasks, Notes N1-N5, Ledger), `docs/architecture/0013-mutation-outcome-states.md`, `docs/DESIGN.md` (Screen Patterns), `docs/modules/purchase/tracking/ui.md`, `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md`, `frontend-code-review/SKILL.md`, `frontend-security-review/SKILL.md`, `frontend-forms/references/server-errors-and-dialogs.md`, and the implemented code/tests (`apps/web/src/lib/{api,mutation-outcome}.ts`, `apps/web/src/hooks/{use-command-key,use-command-outcome}.ts`, `apps/web/src/features/purchase/tracking/{tracking.service.ts,use.tracking.ts,components/tracking-shipment-sheet.tsx,components/tracking-shipment-outcome.tsx,components/tracking-detail.tsx}`, `apps/web/src/test/lib/mutation-outcome.test.ts`, `apps/web/src/test/hooks/use.command-outcome.test.tsx`, `apps/web/src/test/purchase/tracking/use.tracking.test.tsx`).
Limitations: Read-only review per no-shell rule; did not execute `check:workflow`, `check`, Vitest, or grep scripts, and did not inspect the slice s5 diffs (`frontend-design`, `docs/design.rules.json`, `docs/DESIGN.md` diff) beyond the sections of `docs/DESIGN.md`, `frontend-code-review/SKILL.md`, `frontend-security-review/SKILL.md`, and `owasp.md` read for cross-checking.

## Slice s5 reply

Verdict: REVISE
Summary: Slice s5 has one high doc-to-code safety violation where a failed "Periksa Data" during an uncertain save falsely triggers the "Pengiriman tersimpan" banner, plus four medium contradictions/disagreements across ADR 0013, `ui.md`, and the tracking refresh implementation. Four low inconsistencies remain in updated skill rule ranges and internal references.

Findings:
- id: s5-F1
  severity: high
  rule: DS-M07, FS12
  path: apps/web/src/hooks/use-command-outcome.ts:107-111,212-217
  evidence: >
    `docs/DESIGN.md:679-682` (DS-M07), `docs/modules/purchase/tracking/ui.md:90-94,173-175`, BR9, and BR13 require
    that `"Pengiriman tersimpan. Data terbaru gagal dimuat."` appears only after a confirmed save whose follow-up
    refresh fails, while a failed `"Periksa Data"` only shows `"Data terbaru gagal dimuat. Coba lagi."` in the
    uncertain sheet `Alert`. In `apps/web/src/hooks/use-command-outcome.ts:212-217`, `checkData()` calls
    `refreshTargets()`, which unconditionally invokes `options.onRefreshResult?.(fresh)` (line 109). In
    `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:143,175-178`, `onRefreshResult(false)`
    sets `savedRefresh`, causing `tracking-shipments-section.tsx:119` to render
    `"Pengiriman tersimpan. Data terbaru gagal dimuat."` and `tracking-detail.tsx:87` to suppress
    `TrackingRefreshNotice`. Scenario: user submits a new shipment → `fetch` rejects (uncertain, never confirmed)
    → user clicks `"Periksa Data"` while offline or on 500 → `refetchTargets` returns `false` → `savedRefresh` is
    set → user discards via `"Tutup tanpa memastikan status?"` → the detail page falsely displays
    `"Pengiriman tersimpan. Data terbaru gagal dimuat."` for a save that may never have committed.
  fix: >
    Call `options.onRefreshResult?.(fresh)` only from `refreshAfterCommit()` (or pass a `notifyRefreshResult` flag),
    not from `checkData()` while status is `uncertain`. Add a logic and UI test proving a failed `checkData()`
    during an uncertain outcome does not invoke `onRefreshResult` or show the saved-but-stale notice.

- id: s5-F2
  severity: medium
  rule: FQ08
  path: docs/architecture/0013-mutation-outcome-states.md:66-68
  evidence: >
    ADR 0013 Decision #11 states: `"FQ08 requires two tests per write hook that uses the primitive: a server
    rejection, and a commit whose answer is lost."` This contradicts the binding `FQ08` rule in
    `.agents/skills/frontend-dev-flow/references/rules.md:144`, `.agents/skills/frontend-code-review/SKILL.md:93`,
    `.agents/skills/frontend-testing/SKILL.md:19`, and `.agents/skills/frontend-testing/references/patterns.md:179-189`,
    which require five logic paths (server rejection, commit with lost answer then resend, rejected resend keeping
    uncertain such as 429 or generic 422, identity change including offline wait with zero requests, and refresh
    failure/paused after commit) plus the UI hand-off test.
  fix: >
    Update ADR 0013 Decision #11 (`docs/architecture/0013-mutation-outcome-states.md:66-68`) to match `FQ08`
    (all five logic paths and the UI hand-off test).

- id: s5-F3
  severity: medium
  rule: -
  path: docs/architecture/0013-mutation-outcome-states.md:62-65
  evidence: >
    ADR 0013 Decision #10 (status `Accepted`) states: `"`apps/web/src/components/ui/` gets two notices with the
    approved text: the uncertain notice (title, body, "Periksa Data") and the saved-but-stale notice ("<Objek>
    tersimpan. Data terbaru gagal dimuat." with "Muat Ulang")."` In the implemented code,
    `apps/web/src/components/ui/mutation-outcome-notice.tsx:13-25` exports only one generic, text-free
    `MutationOutcomeNotice` component; the approved Indonesian strings live in feature components
    (`apps/web/src/features/purchase/tracking/components/tracking-shipment-outcome.tsx:10-38` and
    `tracking-shipments-section.tsx:119`).
  fix: >
    Either update ADR 0013 Decision #10 to document the single generic `MutationOutcomeNotice` primitive in
    `components/ui/` (with callers supplying the DS-M07 copy), or extract the two approved-copy notice components
    into `apps/web/src/components/ui/mutation-outcome-notice.tsx`.

- id: s5-F4
  severity: medium
  rule: FS12
  path: docs/modules/purchase/tracking/ui.md:170-172
  evidence: >
    Under `### Uncertain save outcome`, the `Kirim Ulang` bullet (`ui.md:171-172`) states: `"A confirmed failure
    unlocks the form and shows the failure as for a first save."` Under BR1 (`plan:145`) and ADR 0013 item 2
    (`0013-mutation-outcome-states.md:31`), "confirmed failure" includes every 4xx with a body (400, 401, 403, 404,
    generic 422 `VALIDATION_ERROR`, 409 `IDEMPOTENCY_CONFLICT`, 429) and any non-`INTERNAL_SERVER_ERROR` 5xx. This
    directly contradicts `ui.md:179-184` (ten lines below), BR7 (`plan:151`), ADR 0013 item 7, and
    `apps/web/src/hooks/use-command-outcome.ts:195-205`, where only an exclusive post-replay code unlocks the form
    on resend and all other rejections keep the form locked and uncertain.
  fix: >
    Change `docs/modules/purchase/tracking/ui.md:171-172` to: `"A rejection with an exclusive post-replay code
    unlocks the form and shows the failure as for a first save; other rejections keep this state (see below)."`

- id: s5-F5
  severity: medium
  rule: FD05, FS12
  path: docs/modules/purchase/tracking/ui.md:90-94,108
  evidence: >
    `docs/modules/purchase/tracking/ui.md:90-91,108` specifies that after a confirmed shipment save, the detail
    refreshes the tracking reads including `GET /:poSlug/changes` (and `tracking-detail.tsx:184-188` includes
    `kind === "changes"` in `retrySavedRefresh`). However, `useFormTrackingShipment` in
    `apps/web/src/features/purchase/tracking/use.tracking.ts:247-261` builds `refreshQueryKeys` with only `detail`,
    `shipments`, and (on edit) `shipment` — omitting `changes` and never invalidating `purchaseTrackingKeys.all`
    (FD05). Scenario: user saves a shipment and the refresh succeeds → the `Riwayat Perubahan` section on the same
    detail page remains stale until manually reloaded, and returning to `/purchase/tracking` shows stale list data
    until `staleTime` (15 min) expires.
  fix: >
    Include cached `changes` query keys in the post-commit refresh (matching `ui.md:108` and `retrySavedRefresh`
    in `tracking-detail.tsx:187`), and invalidate remaining `purchaseTrackingKeys.all` queries (such as the list)
    after commit outside the mutation.

- id: s5-F6
  severity: low
  rule: FS10, FS12
  path: .agents/skills/frontend-security-review/SKILL.md:17,128-130
  evidence: >
    Line 17 still reads `Rules: FS01–FS11, FA02, FA07, FD03, FF05, FF07, FF08`, omitting `FS12` even though
    Section 8 (line 121) and Coverage (line 177) include `FS12`. Additionally, the FS10 bullet at lines 128-130
    reads `"a new key per\n      dialog open, a new key when the payload changes, a reset after success"` without
    noting the FS12 uncertain-outcome exception (the line wrap across `per` / `dialog open` caused T5's single-line
    `rg -n -e "per dialog open"` verification to miss it).
  fix: >
    Update line 17 to `FS01–FS12`, and add `"(except while an outcome is uncertain, FS12)"` to the FS10 bullet at
    lines 128-130.

- id: s5-F7
  severity: low
  rule: DS-M07
  path: .agents/skills/frontend-design/SKILL.md:48,156
  evidence: >
    Step 6 (`frontend-design/SKILL.md:48`) still cites `(DS-M01–M06)` and the Checklist (line 156) cites
    `(DS-M01–M03)`, while lines 115-116 add `DS-M07`. Similarly,
    `.agents/skills/frontend-design/references/actions-and-messages.md:5` still reads
    `Binding rules: docs/DESIGN.md → DS-B01–B05, DS-M01–M06.` even though lines 78-79 of the same file add two
    `DS-M07` rows.
  fix: >
    Update the rule range to `DS-M01–M07` in `.agents/skills/frontend-design/SKILL.md:48` and
    `.agents/skills/frontend-design/references/actions-and-messages.md:5`, and include `DS-M07` in the checklist
    item at `.agents/skills/frontend-design/SKILL.md:156`.

- id: s5-F8
  severity: low
  rule: -
  path: docs/modules/purchase/tracking/ui.md:162,186,211-216
  evidence: >
    Line 186 writes `"shows the pending-save Alert (below) on the denial screen"`, but the pending-save `Alert`
    section and wireframe are above at lines 110-135 (line 194 correctly writes `"above"`). Line 162 cites
    `BR1–BR13` and omits `BR15` despite lines 185-188 documenting BR15. The Elements table at lines 211-216 omits
    `MO-AC23` (generic 422 `VALIDATION_ERROR` on resend).
  fix: >
    Change `(below)` to `(above)` at line 186, update line 162 to `BR1–BR13, BR15`, and add `MO-AC23` to the
    `Uncertain notice` / `Resend` AC column in the Elements table.

- id: s5-F9
  severity: low
  rule: -
  path: docs/architecture/0013-mutation-outcome-states.md:9,12,48
  evidence: >
    Three stale/incomplete references in slice s5 docs: (1) `0013-mutation-outcome-states.md:9` cites
    `plan → Discovery, F1–F14`, omitting `F15` (which backs Decision #7); (2) `0013-mutation-outcome-states.md:12`
    cites pre-change line numbers `apps/web/src/lib/api.ts:199,285,292-295` (now lines `222`, `326`, `337-340` after
    T7); (3) `0013-mutation-outcome-states.md:48` cites `tracking.service.ts:420-438`, which ends before
    `findStoredResponse` (line 439) and `command.run` (line 441); (4)
    `.agents/skills/backend-dev-flow/references/rules/owasp.md:19` adds `(FS12)` to the `Check` column but leaves
    the `Rules` column as `S11, T08, FS10`.
  fix: >
    Update `0013-mutation-outcome-states.md` to `F1–F15` (line 9), either current `api.ts` lines or base-commit
    qualifier (line 12), and `tracking.service.ts:425-441` (line 48); add `FS12` to the `Rules` column of
    `.agents/skills/backend-dev-flow/references/rules/owasp.md:19`.

Coverage: >
  Read in full: `/tmp/mutation-outcome-states/code-r1/review-s5.diff`; all 10 slice s5 files
  (`.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-security-review/SKILL.md`,
  `.agents/skills/frontend-design/SKILL.md`, `.agents/skills/frontend-design/references/ux-writing.md`,
  `.agents/skills/frontend-design/references/actions-and-messages.md`,
  `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `docs/DESIGN.md`, `docs/design.rules.json`,
  `docs/modules/purchase/tracking/ui.md`, `docs/architecture/0013-mutation-outcome-states.md`). Cross-checked
  against `docs/plans/2026-11-25-mutation-outcome-states.md`,
  `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md`, `.design-config.ts`,
  `docs/architecture/README.md`, `docs/prd/README.md`, `.agents/skills/frontend-dev-flow/references/{rules,anti-patterns,react}.md`,
  `.agents/skills/frontend-api-client/{SKILL.md,references/client.md}`,
  `.agents/skills/frontend-forms/{SKILL.md,references/form-component.md}`,
  `.agents/skills/frontend-testing/{SKILL.md,references/patterns.md}`,
  `.agents/skills/frontend-ui/SKILL.md`, `.agents/skills/frontend-design/references/component-map.md`,
  `apps/web/src/lib/{api,mutation-outcome}.ts`, `apps/web/src/hooks/{use-command-key,use-command-outcome}.ts`,
  `apps/web/src/components/ui/{alert,mutation-outcome-notice,dialog/dialog.confirm}.tsx`,
  `apps/web/src/features/purchase/tracking/{tracking.service,use.tracking}.ts`,
  `apps/web/src/features/purchase/tracking/components/{tracking-detail,tracking-shipment-sheet,tracking-shipment-outcome,tracking-shipments-section,tracking-shipment-close-dialog}.tsx`,
  `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:400-470`, and `apps/api/src/lib/validator.ts`.
  Checked BR1–BR15, AC1–AC24, AB1–AB4, FS10, FS12, FQ08, FD05, DS-M07, DS-W01, and cross-file consistency.

Limitations: >
  No shell, git, grep, or test commands were executed per the no-shell review rule; author test/gate outputs on
  `9a90a6a8674aa47f78943ea2307b361d37990ad7` were taken as reported. Test files (`src/test/**`) and the external
  `node_modules/@tanstack/query-core` line numbers cited in ADR 0013 were not read in this slice (covered by the
  code/test slices s1–s4).

## Dispositions (author)

Every finding was checked against the code or the docs at 9a90a6a86. Duplicates: s1-F1 = s2-F3 = s5-F1; s2-F5 = s5-F5
(code part).

| Finding | Severity | Disposition | Owner | Evidence and fix |
|---|---|---|---|---|
| s1-F1, s2-F3, s5-F1 | high | Accepted | FE | `use-command-outcome.ts:107-111,212-217`: `checkData` reports `onRefreshResult(false)`; only the post-commit refresh may report it |
| s2-F1 | high | Accepted | FE | `tracking-detail.tsx:143,170-173`: the attempt reaches any opened sheet; match the attempt target to the opened sheet; never clear it from another sheet |
| s2-F2 | high | Accepted | FE | `tracking-shipment-sheet.tsx:154-155,165-166,183-184`: `done()` runs when `submit`/`resend` resolve `undefined` without a send |
| s2-F4 | high | Accepted | FE | `tracking-detail.tsx:180-195`: skipToken `shipment` entry is never fresh; duplicate freshness logic (DRY); no `finally` |
| s3-F1 | high | Accepted | FE | FQ08 paths missing at the pilot hook level (identity offline, 429 then changed payload, paused refresh) |
| s3-F2 | high | Accepted | FE | AC6, AC12, AC13, AC21, AC24 are not proven with the real sheet; no toast-atom assertions |
| s1-F2 | medium | Accepted | FE | Identity effect depends on the reader reference, not the identity value |
| s1-F3 | medium | Accepted | FE | A target key with no cache entry counts as fresh |
| s1-F4 | medium | Accepted | FE | Identity error after the send in `submit` keeps `canResend`; `submit` does not guard `status === "uncertain"` |
| s1-F5 | medium | Accepted | FE | `api.ts:302` StaleSessionError path throws `ApiClientError(401)` despite the flag |
| s1-F6 | medium | Accepted | FE | `mutationFn` reads the reader of the render that started a paused mutation; use a ref |
| s2-F5, s5-F5 | medium | Accepted | FE | Post-commit refresh omits `changes`; other tracking keys (list) are never marked stale (FD05) |
| s2-F6 | medium | Accepted | FE | A restored sheet shows default values, not the pending payload |
| s2-F7 | medium | Accepted | FE | Stale notice and its reload run while uncertain |
| s2-F8 | medium | Accepted | FE | An identity error before the attempt exists is swallowed without a message |
| s3-F3 | medium | Accepted | FE | Key reuse/rotation and STALE_VERSION cache tests of `useFormTrackingShipment` were dropped (FQ07, BR11) |
| s3-F4 | medium | Accepted | FE | Write service tests do not assert the `isCurrent` guard |
| s3-F5 | medium | Accepted | FE | UI tests miss identity and 403 resend blocking and the post-replay unlock |
| s4-F1, s4-F2, s4-F3 | medium | Accepted | ARC | Skill text lags the fail-safe classifier and BR6/BR7 (`rules.md:131`, `client.md:335`, `SKILL.md:152`, `form-component.md:93,97,99,119-121`) |
| s5-F2, s5-F3 | medium | Accepted | ARC | ADR 0013 items 10 and 11 disagree with the code and FQ08 |
| s5-F4 | medium | Accepted | ARC | `ui.md` "Kirim Ulang" bullet says any confirmed failure unlocks the form |
| s1-F7, s3-F6 | low | Accepted | FE | Missing `checkData`/`discard`/first-failure tests; dead test code |
| s2-F9, s2-F10 | low | Accepted | FE | `className` on the shared notice (DS-N05); footer "Tutup" when no resend is offered (BR6) |
| s4-F4–F7, s5-F6–F9 | low | Accepted | ARC | Option names, rule ranges (FU10, DS-M01–M07, FS01–FS12), FT05 and patterns exceptions, ADR and ui.md references |

Fix route: FE findings go to the `fe` worker as one fix dispatch; ARC findings are fixed by the orchestrator on
`feature/mutation-outcome-states`. Round 2 reviews the delta.

Candidate lessons (write with the fix, L032): (1) a status callback shared by "check" and "post-commit refresh" leaks
an unconfirmed save into the page; (2) a hook API that resolves `undefined` on a refused action needs a caller check
before success UI; (3) an identity effect must depend on the identity value, not on the reader function.
