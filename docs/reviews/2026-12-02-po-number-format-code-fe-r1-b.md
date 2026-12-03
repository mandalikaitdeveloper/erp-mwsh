# CODE review fe r1, slice B — po-number-format

- Reviewed commit: `b517039c6` (diff `e42831ab0..b517039c6` of the slice files)
- Stage: CODE, track `fe`, round 1, slice B of 4 (slices A to D split the fe diff by file)
- Reviewer: Antigravity 1.5.20 through Orca 1.4.286 (`worker-start --agent antigravity`, detached review worktree `po-number-format-review-fe`), model `gemini-4-neon-xhigh`
- Builder: Codex CLI, model `gpt-6.1-terra`, effort `xhigh`; orchestrator Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_af159097f3b1`, dispatch `ctx_ff92c665747b`, message `msg_78ab1ce473ec`
- Slice files:
  - `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`
  - `apps/web/src/features/purchase/po/components/actions/amend-form.ts`
  - `apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx`
  - `apps/web/src/features/purchase/po/components/actions/amend-summary.tsx`
  - `apps/web/src/features/purchase/po/components/actions/use-amend-drawer-state.ts`
  - `apps/web/src/test/purchase/po/amend-form.test.ts`
  - `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx`
  - `apps/web/src/test/purchase/po/components/amend-drawer.flags.test.tsx`
  - `apps/web/src/test/purchase/po/po-amend-flags.test.ts`
  - `apps/web/src/test/purchase/po/use-amend-drawer-state.test.ts`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: Reviewed Slice B (amend drawer, form helpers, PO number section, summary, drawer state hook, and all five test files) at commit b517039c6 against the module docs, plan (T11-T14, N5/N6/N9), ADR 0015, DESIGN.md, and frontend rules. Found one high defect in AmendDrawer's remount/rejection effect ordering that wipes server rejection messages and reason on hidden first-send failure recovery, three medium defects (stale-version bypass on locked/restored attempts, currency-switch term rescaling regression after a confirmed rejection, and missing UI tests for AC55 and BR12), and four low findings (including the orchestrator note on use.po-command.ts cross-feature imports).

Findings:
- id: FB-1
  severity: high
  rule: FS12, FD03, FF06
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:75-82,104-111,132-137
  evidence: Effect `:75-82` (`deps: [open, source, form]`) resets `form` (`reason: ""`) and clears `formError`, `fieldErrors`, and `chargeError` whenever `open && !amend.attempt`. Scenario (`flow.md:149` hidden first-send rejection): (1) User edits `poDate` and `reason: "Salah tanggal"` on `po1` (v3) and submits; `slot` claims key `K` with `formSnapshot: { source: po1, state, reason }`. (2) While in flight, a detail refetch sets `isFetching: true`, hiding `AmendDrawer` (`po-detail-page.tsx:40`), and completes with a new `po2` object (`po2 !== po1`). (3) The in-flight amend rejects with a confirmed server error (e.g., 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED` or 422 on `po_date` / `po_number_change` / `reason`), putting the slot in `phase: "failed"`. (4) User clicks "Buka Form" on "Penyimpanan PO ditolak. Buka form untuk melihat alasannya." and `AmendDrawer` mounts with `po = po2`. On Render 1, effect `:104-111` calls `restore(po1, saved.state)` (`setSource(po1)`) and `form.reset({ ...saved.state, reason })`; in the same commit, effect `:133-137` calls `handleFailure(...)` (also reading un-restored `state.lines` at `:125`) and `amend.acknowledge(K)` (`amend.attempt` becomes `null`). On Render 2, `source` changed `po2 -> po1` and `!amend.attempt` is now true, so effect `:75-82` fires and erases `formError`, `fieldErrors`, `chargeError`, RHF `reason` errors, and wipes `reason` to `""`. Effect `:133-137` also has no dependency array and runs on every render.
  fix: Initialize restored `source`, `state`, and `form` defaultValues synchronously on mount when `amend.attempt` already holds a `formSnapshot` (as `tracking-shipment-form-body.tsx:105,127` does), or track a ref so `restore(...)` does not trigger the fresh-open reset at `:75-82`; run rejection handling with `[rejection?.key]` after restored state is active and acknowledge in a follow-up effect (`tracking-shipment-form-body.tsx:214-228`); add a regression UI test in `amend-po-number.test.tsx` for remounting with `firstSendFailure` when `po` changed.

- id: FB-2
  severity: medium
  rule: FS12, D12
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:60,256
  evidence: `amend-drawer.tsx:60` passes live `po.version` to `useConflictReload` even while `useAmendDrawerState` keeps `source` locked to the submitted snapshot (`amend-drawer.tsx:67`, `use-amend-drawer-state.ts:37`). Line `:256` disables "Simpan Perubahan" only on `amend.isSaving || isReloading`, not `isStale` (unlike `approve-dialog.tsx:177`, `submit-dialog.tsx:209`, and `tracking-shipment-form-body.tsx:346`). Scenario: (1) User submits an amend on `po1` (v3, `unit_price: 100`) and gets a lost answer (`uncertain`, `source` locked at v3). (2) Another user updates the PO to v4 (`unit_price: 200`); a detail refetch or "Periksa Data" updates `po` to v4 (or "Buka Form" remounts `AmendDrawer` with v4), advancing `currentVersion` to 4 while `source` and `initial` stay at v3. (3) "Kirim Ulang" sends the v3 attempt -> server replies 409 `STALE_PURCHASE_ORDER_VERSION` -> sheet unlocks with `isStale = true`, `currentVersion = 4`, `source` at v3, and "Simpan Perubahan" enabled. (4) Clicking "Simpan Perubahan" without "Muat Ulang Data" sends `expected_version: 4` with a diff computed against v3 (`source`), bypassing optimistic concurrency.
  fix: Pass `source.version` (from the locked/restored `source`, not live `po.version`) to `useConflictReload`, render `PoConflictNotice` only when `!uncertain && isStale`, and disable "Simpan Perubahan" while `isStale` is true (`disabled={amend.isSaving || isReloading || isStale}`).

- id: FB-3
  severity: medium
  rule: FT05, FQ01
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:104-111
  evidence: Effect `:104-111` calls `restore(saved.source, saved.state)` whenever `attempt.key !== restoredKey.current`, which also fires during `phase: "sending"` on the already-mounted drawer that just called `submit()`. `restore` (`use-amend-drawer-state.ts:101-105`) unconditionally calls `setTermsTouched(true)` and is unmemoized while listed in `[amend.attempt, form, restore]`. Scenario: (1) On an IDR PO with `[50%, 50%]` terms, user switches currency to `USD` (`changeCurrency` sets `termsTouched = false`), enters price `0.5` (terms rescale to `[2.5, 2.5]`), and clicks "Simpan Perubahan". (2) Effect `:104-111` runs during `sending` and sets `termsTouched = true`. (3) Server returns a confirmed 422 rejection and unlocks the drawer. (4) User adjusts price to `0.6`: instead of rescaling original 50%/50% shares to `[3, 3]` (`use-amend-drawer-state.ts:31,66-68`), `rebalanceAmendTerms` runs and leaves Term 1 stuck at `2.5` (`[2.5, 3.5]`).
  fix: Restore `formSnapshot` only when mounting onto a pre-existing slot attempt (or record the newly claimed key in `restoredKey.current` on submit and preserve `termsTouched` in `formSnapshot`), and wrap `restore` in `useCallback`.

- id: FB-4
  severity: medium
  rule: FQ02
  path: apps/web/src/test/purchase/po/components/amend-po-number.test.tsx:99-112
  evidence: (1) `AC55` (`docs/modules/purchase/po-number-format/README.md:351`, `Covered by: UI test`) requires testing that when `number_series` is `null` (fragrance PO without a configured prefix), the "Tanggal & Nomor PO" section of "Ubah PO" shows "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." Neither `amend-po-number.test.tsx` (`:99-104` covers only `number_series: undefined`, AC63) nor any other test in `apps/web/src/test/` renders `AmendDrawer` with `number_series: null` (`po-detail.test.tsx:195-196,211` checks only that the header pencil is hidden). (2) `ui.md:126` (BR12) requires hiding "Format baru" when the stored number already conforms to the series and stored PO date; every test in `amend-po-number.test.tsx` uses non-conforming `PO-202611-0007`, leaving the conforming-number hiding rule untested.
  fix: Add UI tests in `amend-po-number.test.tsx` verifying (a) `number_series: null` renders "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem.", hides date/number controls, and keeps "Catatan perubahan" enabled (AC55), and (b) a conforming PO (`POL20261103001` on `2026-11-03` with `POL`/`GENERAL`) omits "Format baru" from the "Nomor PO" Select (BR12).

- id: FB-5
  severity: low
  rule: FF06, FU05
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:116-121
  evidence: `amend-drawer.tsx:118-119` maps any 409 `PURCHASE_ORDER_NUMBER_TAKEN` whose `details` has `item.path[0] === "po_number_change"` unconditionally to `fieldErrors["po_number_change.sequence"]`. Because `amend-po-number.tsx:70-86` renders the sequence input only when `state.numberMode === "MANUAL"`, a 1-segment path `["po_number_change"]` or a taken response while `numberMode !== "MANUAL"` stores the message on an unmounted control and hides it (`ui.md:117`). Also, `amend-po-number.tsx:60` omits `aria-invalid={fieldErrors.po_number_change ? true : undefined}` on `SelectTrigger` (unlike `Input` at `:79`), so a 422 on `po_number_change` does not mark the combobox invalid.
  fix: Match `item.path[0] === "po_number_change" && item.path[1] === "sequence"` and target `"po_number_change.sequence"` only when `state.numberMode === "MANUAL"` (else fall back to `"po_number_change"` or `formError`), and pass `aria-invalid={fieldErrors.po_number_change ? true : undefined}` to `SelectTrigger` at `amend-po-number.tsx:60`.

- id: FB-6
  severity: low
  rule: DS-W03, FS12
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:189-192
  evidence: When a resend receives a non-listed 4xx that stays uncertain (429 `TOO_MANY_REQUESTS`, 409 `IDEMPOTENCY_CONFLICT`, or generic 422 `VALIDATION_ERROR`), `useCommandOutcome` stores the `ApiClientError` in `amend.error`, but `uncertainDescription` (`:189-192`) inspects only `[401, 403, 404]` and drops `amend.error.message`, continuing to say "Server belum memberi jawaban yang dapat dibaca..." despite a readable server rejection (contrast `tracking-shipment-outcome.tsx:15-18`).
  fix: Use `classifyMutationOutcome(amend.error)` as `tracking-shipment-outcome.tsx:15-18` does: show the lost-answer text only when uncertain, and surface `amend.error.message` for readable `ApiClientError` resend rejections.

- id: FB-7
  severity: low
  rule: FA03, discovery.md §4
  path: apps/web/src/features/purchase/po/use.po-command.ts:9-10
  evidence: Orchestrator note (outside Slice B files) checked against rule text: (1) `@/features/forecast/rm/rm.queries` (`:10`) is allowed by `FA03` ("MAY import another feature's queries, hooks, labels, types, and components") and `FS1` (forbids only cross-feature `.service.ts`); `rm.queries.ts` has no import from `purchase/po`, matching `use.po.ts:30`, `use.candidates.ts:39`, and `use.receipt.ts:9`. (2) `@/features/purchase/tracking/tracking-scope` (`:9`, also `po-detail-page.tsx:9`) does not violate `FS1` and creates no file-level cycle (`tracking-scope.ts` imports only `@/features/auth/*` and `@/lib/store`), but `features/purchase/tracking/` already imports from `features/purchase/po/` (`tracking-access.ts`, `use.tracking.ts`, `tracking-detail.tsx`), adding to `purchase/po <-> purchase/tracking` sub-feature coupling (`FA03`: "Keep feature dependencies acyclic"), and `trackingAuthScopeFromStore` / `useTrackingAuthScope` contain only auth-store logic now shared by a second feature (`docs/conventions/discovery.md §4`: "A pattern that appears a second time moves into the shared place"). Plan `fe` track ownership (`docs/plans/2026-12-02-po-number-format.md:174`) restricts `fe` writes to `apps/web/src/features/purchase/po/`.
  fix: Expand ownership or schedule a follow-up chore to extract the auth-scope helpers into `apps/web/src/features/auth/` (not `src/lib/` or `src/hooks/`, which must not import `@/features/*` per `discovery.md §4`) and import from `features/auth` in both `purchase/tracking` and `purchase/po`.

- id: FB-8
  severity: low
  rule: DS-W03, DRY
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:147,172,179
  evidence: `amend-drawer.tsx:147` and `amend-form.ts:60` duplicate `/^(?!000$)\d{3}$/` instead of reusing `PurchaseOrderNumberSequenceSchema` from `@erp/shared/purchase/po/po-number-series`; `amend-drawer.tsx:172,179` use `"PO berhasil disimpan."` (`DS-W03` advises omitting `"berhasil"` in success toasts); `amend-po-number.test.tsx:251,264,298` retain outdated 6-digit / Q3 comments contradicting the updated 3-digit tests below them.
  fix: Reuse `PurchaseOrderNumberSequenceSchema.safeParse(sequence).success` in `amend-drawer.tsx:147` and `amend-form.ts:60`, update the stale comments in `amend-po-number.test.tsx:251,264,298`, and align the success toast wording with `DS-W03` if updated across PO tests.

Verify after merge:
- Backend `PATCH /api/app/purchase/po/:slug/amend` enforces `purchase:po:<category>:amend` (`requirePerm` + category scope), rejects root `po_number` (400) and missing `idempotency_key` (400, T16), validates `po_number_change` (`AUTOMATIC` conforming 422 on `po_number_change`, `AUTOMATIC` with changed `po_date` 422 on `po_number_change`, manual taken 409 `PURCHASE_ORDER_NUMBER_TAKEN` with `details: [{ path: ["po_number_change", "sequence"] }]`, auto taken 409 without field, exhausted 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED`, missing prefix 409 `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`), and replays identical `(po, amend, actor, idempotency_key)` responses without duplicate activity logs.
- Built amend service post-replay error codes match `PO_COMMAND_POST_REPLAY_CODES.amend` (`use.po-command.ts:26`, plan N8/N9).
- `GET /api/app/purchase/po/:slug` returns `number_series` (`{ prefix, format } | null`) without extra supplier queries (D09) and `retired_po_numbers` oldest first.
- End-to-end visual/keyboard verification of `AmendDrawer` (pencil focus on "Tanggal PO", Select options, uncertain notice at desktop and 375px) after backend merge (T21).

Coverage:
- Read AGENTS.md, CLAUDE.md, docs/product-context.md, docs/modules/purchase/po-number-format/{README.md,ui.md,flow.md,api.md}, docs/plans/2026-12-02-po-number-format.md (T11-T14, N5/N6/N9, Ownership), docs/reviews/2026-12-02-po-number-format-fe-security.md, docs/architecture/0015-mutation-outcome-states.md, docs/DESIGN.md, docs/conventions/{testing-policy.md,discovery.md}, .agents/skills/{frontend-dev-flow/references/rules.md,frontend-code-review/SKILL.md,frontend-security-review/SKILL.md,frontend-auth/SKILL.md,backend-dev-flow/references/rules/owasp.md}, packages/shared/src/purchase/po/{po-number-series.ts,amend/amend.schema.ts}, and the Slice B diff (`e42831ab0..b517039c6`).
- Inspected all 10 Slice B files in full: `amend-drawer.tsx`, `amend-form.ts`, `amend-po-number.tsx`, `amend-summary.tsx`, `use-amend-drawer-state.ts`, `amend-form.test.ts`, `amend-po-number.test.tsx`, `amend-drawer.flags.test.tsx`, `po-amend-flags.test.ts`, `use-amend-drawer-state.test.ts`; plus cross-checked callers/dependencies (`use.po-command.ts`, `po-amend-payload.ts`, `po-detail-page.tsx`, `po-detail.tsx`, `use-command-outcome.ts`, `use-command-attempt-slot.ts`, `use-command-key.ts`, `use-conflict-reload.ts`, `tracking-scope.ts`, `tracking-shipment-form-body.tsx`, `tracking-shipment-outcome.tsx`, `fs1-no-cross-feature-service-import.ts`).
- Coverage (owasp.md):
  - Idempotency: not found in key reuse/wire contract — checked `AmendDrawer` non-enumerable `formSnapshot`, `useCommandOutcome` same-key resend, confirmed close discard, and key tests in `amend-po-number.test.tsx` & `po-amend-flags.test.ts`; backend replay transaction pending merge.
  - Race conditions: found (`FB-1`, `FB-2`) — double-submit lock in `useCommandOutcome` is synchronous, but stale-refetch interaction with `useConflictReload` (`FB-2`) and hidden first-send failure remount (`FB-1`) break recovery state; backend lock races pending merge.
  - N+1: not found — checked `AmendDrawer` and `useAmendDrawerState` (no API calls in loops or per row; `amendMock` exact payload assertions present in `amend-po-number.test.tsx` and `amend-drawer.flags.test.tsx`).
  - A01 Access control / API1 / API5 / API7: not found in Slice B — checked amend entry points (`po-detail.tsx` `canAmend`, `po-detail-page.tsx` `"Buka Form"` permission disable) and absence of outbound user URLs; backend `requirePerm` verify after merge; tenant isolation n/a (S09).
  - A02 Misconfiguration / API8: n/a — Slice B touches no server config, headers, or CORS.
  - A03 Supply chain: n/a — no dependency changes in Slice B.
  - A04 Cryptography: n/a — no cryptographic code or token storage in Slice B.
  - A05 Injection: not found — checked all Slice B TSX files for `dangerouslySetInnerHTML`, user-controlled `href`/`src`, and HTML string building; all values render as React text nodes.
  - A06 Insecure design / API6: found (`FB-2`) — `AmendDrawer` never constructs or sends `po_number` as client authority (`S10`), only `po_date` and `po_number_change`, but `FB-2` allows sending a stale `source` diff under an advanced `expected_version`.
  - A07 Authentication / API2: n/a — no auth transport or session storage changes in Slice B (identity check at send lives in `use.po-command.ts` / `useCommandOutcome`).
  - A08 Data integrity: found (`FB-1`, `FB-2`, `FB-3`) — hidden first-send rejection loss (`FB-1`), version/source mismatch (`FB-2`), and currency term-rescaling state corruption (`FB-3`); backend transaction/activity-log integrity verify after merge.
  - A09 Logging and alerting: n/a — no logging or alerting code in Slice B (`console.*` absent).
  - A10 Exceptional conditions: found (`FB-1`, `FB-5`, `FB-6`) — no stack traces rendered, but hidden first-send failure errors are wiped (`FB-1`), non-manual `PURCHASE_ORDER_NUMBER_TAKEN` field path can hide errors (`FB-5`), and readable 429/409/422 resend rejections are masked (`FB-6`).
  - API3 Object properties: not found — `AmendDrawer` sends only shared `RequestPurchaseOrderAmendDTO` fields built by `buildPurchaseOrderAmendPayload`; `formSnapshot` stays non-enumerable on the wrapper command and never enters `body`.
  - API4 Resource consumption: n/a — no endpoints or server limits in Slice B.
  - API9 Inventory: n/a — no routes added or removed in Slice B.
  - API10 Third-party APIs: n/a — no third-party API consumption in Slice B.

Limitations:
- Per read-only reviewer instructions, no tests, typechecks, convention scripts, or browser runs were executed.
- The backend track is not merged in this worktree, so live endpoint error shapes, `requirePerm` enforcement, and built-service post-replay code alignment (N8) could not be verified here and are listed under Verify after merge.
- Files outside Slice B (Slices A, C, D) were only read for dependency context and the orchestrator's `use.po-command.ts` note, not reviewed end to end.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 1 high, 3 medium, 4 low. Each claim was checked against the code at `b517039c6` before the disposition. One fix batch goes to the fe worker; round 2 reviews the delta.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| FB-1 | high | Accepted | `amend-drawer.tsx:75-82,104-111,133-137`: the fresh-open reset runs after `restore`, and the rejection effect has no dependency array, so a hidden first-send rejection loses its messages and reason. Fix: restore the snapshot before the fresh-open reset can run (initial values on mount, or a guard ref); handle the rejection keyed on its key, acknowledge after the restored state is active. Test: remount with `firstSendFailure` after `po` changed |
| FB-2 | medium | Accepted | `amend-drawer.tsx:60,256`: the conflict guard reads the live `po.version` while `source` stays locked, and save ignores `isStale`. Fix: pass `source.version`; disable "Simpan Perubahan" while stale; show the conflict notice only when not uncertain |
| FB-3 | medium | Accepted | `amend-drawer.tsx:104-111` restores on the drawer that just submitted and sets `termsTouched`. Fix: restore only onto an attempt that existed before mount (record the claimed key on submit); keep `termsTouched` in the snapshot; memoize `restore` |
| FB-4 | medium | Accepted | AC55 (`number_series: null`) and the BR12 conforming case (no "Format baru") have no UI test. Fix: add both to `amend-po-number.test.tsx`; FD-1 covers the detail entry |
| FB-5 | low | Accepted | `amend-drawer.tsx:118-119` and `amend-po-number.tsx:60`. Fix: map to `po_number_change.sequence` only for path `[po_number_change, sequence]` in manual mode, else the form error; add `aria-invalid` to the `SelectTrigger` |
| FB-6 | low | Accepted, fixed with FC-3 | One outcome description helper for amend, approve and submit |
| FB-7 | low | Accepted, merged into FC-7 | Same import as FC-7; fixed there |
| FB-8 | low | Accepted | Reuse `PurchaseOrderNumberSequenceSchema` in `amend-drawer.tsx:147` and `amend-form.ts:60`; the new amend toast becomes "PO disimpan." (DS-W03, no new `berhasil`); fix the stale comments in `amend-po-number.test.tsx:251,264,298` |
