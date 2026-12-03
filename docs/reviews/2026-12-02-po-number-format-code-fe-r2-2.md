# CODE review fe r2, slice 2 — po-number-format

- Reviewed commit: `8847c3f03` (delta `b517039c6..8847c3f03` of the slice files)
- Stage: CODE, track `fe`, round 2 of cap 5, slice 2 of 2; round 1: `2026-12-02-po-number-format-code-fe-r1-{a,b,c,d}.md`
- Reviewer: Claude Code 2.1.333 through Orca 1.4.286 (`worker-start --agent claude --model opus`, new session, detached review worktree `po-number-format-review-fe`), model `claude-opus-5-5`. Fallback code reviewer chosen by the user on 2026-12-02 after the agy quota stop; the fe builder is Codex (`gpt-6.1-terra`), another family
- Orchestrator: Claude Code `claude-opus-5-5` (another session)
- Orca: run `run_58e7ed838c7f`, task `task_382f9e22e0e1`, dispatch `ctx_8b39729b895b`, message `msg_dc07dd2194e2`
- Delta files:
  - `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`
  - `apps/web/src/features/purchase/po/components/actions/amend-form.ts`
  - `apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx`
  - `apps/web/src/features/purchase/po/components/actions/use-amend-drawer-state.ts`
  - `apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx`
  - `apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx`
  - `apps/web/src/features/purchase/po/components/po-detail-header.tsx`
  - `apps/web/src/features/purchase/po/po-command-outcome.ts`
  - `apps/web/src/test/purchase/po/amend-form.test.ts`
  - `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx`
  - `apps/web/src/test/purchase/po/components/approve-dialog.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-actions.test.tsx`
  - `apps/web/src/test/purchase/po/components/submit-dialog.integration.test.tsx`
  - `apps/web/src/test/purchase/po/components/submit-dialog.policy.test.tsx`
  - `apps/web/src/test/purchase/po/components/submit-dialog.test.tsx`
  - `apps/web/src/test/purchase/po/po-amend-flags.test.ts`
  - `apps/web/src/test/purchase/po/use-amend-drawer-state.test.ts`

## Reviewer reply (verbatim)

```text
Verdict: APPROVED
Summary: The round 2 delta of slice 2 fixes all 16 round 1 findings in scope (FB-1 to FB-8, FC-2 to FC-6, FC-8 to FC-10). The delta adds no high or medium defect. Three low findings remain: a weak FB-1 regression harness, no pre-send failure message in AmendDrawer, and a cross-feature copy of the outcome helper.

Findings:
- id: R22-1
  severity: low
  rule: FQ02, testing-policy (bug fix test-first)
  path: apps/web/src/test/purchase/po/components/amend-po-number.test.tsx:262
  evidence: The harness passes `po={slot.attempt ? { ...original, version: 4 } : original}`. After the remounted drawer acknowledges the failure, `slot.attempt` is null, so `po` flips back to `original`. The drawer is no longer locked, so `useAmendDrawerState` runs its `[open, po]` reset (`use-amend-drawer-state.ts:36-41`) and replaces the restored state (PO date 2026-10-31) with the stored detail. The test asserts only the reason and "Alasan ditolak". A regression that loses the restored date, lines, or terms still passes. In the page, `po` does not depend on the slot, so production is not affected.
  fix: Keep `po` at the changed object after the attempt clears (for example, latch it in harness state when the slot is first claimed). Also assert the restored PO date and "Versi 3" after "Alasan ditolak" appears.

- id: R22-2
  severity: low
  rule: FD03, FS12 (FC-4 consistency)
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:182,262
  evidence: FC-4 added `poFailureMessage` to approve and submit. AmendDrawer still swallows a failure that is not an `ApiClientError` (`catch {}` at :182) and renders only `formError` (:262). Scenario: a pre-send failure other than an identity change (the slot key check at `use-command-outcome.ts:99`, or a throw in `commandKey.send`) → `status: "failure"`, no rejection → the sheet unlocks with no message. An identity change inside the page is covered, because `po-detail-page.tsx:51-56` closes the editor. Approve also has no test for its new failure alert; only submit has one ("a pre-send identity change shows a failure without sending").
  fix: Render `amend.status === "failure" ? poFailureMessage(amend.error) : null` with `formError` while `!uncertain`. Add one pre-send failure UI test for approve and one for amend.

- id: R22-3
  severity: low
  rule: Coding guideline 3 (DRY), docs/conventions/discovery.md §4
  path: apps/web/src/features/purchase/po/po-command-outcome.ts:4-15
  evidence: `poOutcomeDescription` and `poFailureMessage` repeat `trackingShipmentOutcomeDescription` and `trackingShipmentFailureMessage` (`tracking-shipment-outcome.tsx:10-27`). They differ only in the 403/404 text and the failure noun. This is the second copy of a business-agnostic pattern over `classifyMutationOutcome`. The round 1 disposition asked for a mirror, so this is a follow-up, not a fix for this round.
  fix: Follow-up chore outside the fe ownership: move one helper to `apps/web/src/lib/mutation-outcome.ts` with parameters for the denied text and the failure text, and call it from both features.

Round 1 check:
- FB-1: fixed. The mount-held snapshot initializes `source`, `state`, `termsTouched`, and the form synchronously (amend-drawer.tsx:60-63,72,76; use-amend-drawer-state.ts:28-32). The fresh-open reset skips a restored mount (:82). The rejection effect is keyed on the rejection key (:140-144). A regression test exists (see R22-1 for its gap).
- FB-2: fixed. `useConflictReload` reads `source.version` (:73). The conflict notice shows only when not uncertain (:213). Save is guarded and disabled while stale (:147,270). Test: po-actions.test.tsx "a stale amend cannot be sent again before the conflict is reloaded".
- FB-3: fixed. The own claimed key goes to `ownSendKey` (:178-179) and the restore effect skips it (:112). `termsTouched` is in the snapshot (:176) and restored (:115). `restore` is memoized (use-amend-drawer-state.ts:101-105). Drawer test: po-actions.test.tsx "a rejected currency amend keeps untouched term shares while prices change".
- FB-4: fixed. AC55 `number_series: null` test and BR12 conforming-number test (amend-po-number.test.tsx:106-119).
- FB-5: fixed. A two-segment `[po_number_change, sequence]` path maps to the field only in MANUAL mode (:124). A non-manual sequence issue goes to the form error (:133). `aria-invalid` is on the SelectTrigger (amend-po-number.tsx:60). Three tests cover these paths.
- FB-6: fixed with FC-3. `poOutcomeDescription` is used at :198. Test: "a readable rejected resend stays uncertain and displays its message".
- FB-7: fixed through FC-7. use.po-command.ts:9 and po-detail-page.tsx:9 import `@/features/auth/auth-scope` (checked outside the slice).
- FB-8: fixed. `PurchaseOrderNumberSequenceSchema` is used at amend-drawer.tsx:154 and amend-form.ts:60 (same regex, po-number-series.ts:28-30). The amend toast is "PO disimpan." (:181,188). The stale comments are updated.
- FC-2: fixed. The approve preview query is enabled only on `open && !uncertain` (approve-dialog.tsx:53), and the conflict notice, preview block, outcomes, and error alert are hidden while uncertain (:118,134,176,178). The submit policy query is gated (submit-dialog.tsx:59) and every alert is hidden while uncertain (:163-210). Two tests cover this.
- FC-3: fixed. One helper (po-command-outcome.ts:4-9) returns the message of a readable `ApiClientError`. 429 resend tests exist for approve, submit, and amend.
- FC-4: fixed for approve and submit. `poFailureMessage` (po-command-outcome.ts:11-15) renders at approve-dialog.tsx:178 and submit-dialog.tsx:198. Only submit has a test (R22-2).
- FC-5: fixed. submit-dialog.tsx:117 invalidates `purchasePoKeys.settings()`. Test: "a stale policy refresh also invalidates purchase settings".
- FC-6: fixed. Submit has a `test.each` for 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED` and `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`. Approve has the prefix test. Pencil gating and attempt hiding tests are in po-detail.test.tsx (other slice, seen in the delta).
- FC-8: fixed. The title is text-only and the pencil is first in `statuses` (po-detail-header.tsx:28,30), inside the flex row next to `<h1>` (object-page.tsx).
- FC-9: fixed. submit-dialog.tsx:122 shows "PO <nomor> diterbitkan." or "PO diajukan untuk persetujuan.". The policy test asserts "PO diterbitkan.".
- FC-10: fixed. approve-dialog.tsx:79 and submit-dialog.tsx:121 (and amend-drawer.tsx:144) are keyed on `[rejection?.key]`, like tracking-shipment-form-body.tsx:222.

Verify after merge:
- Approve, submit, and amend return 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED` and `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` with a readable message. Amend 409 `PURCHASE_ORDER_NUMBER_TAKEN` uses `details[].path = ["po_number_change", "sequence"]` only for a manual sequence.
- A 429 and a 409 `IDEMPOTENCY_CONFLICT` on resend carry a JSON body, so `classifyMutationOutcome` returns `failure` and the dialogs show the message.
- A retry with the adopted key after a confirmed first-send 422 is processed again and not replayed as the old 422 (BR11).
- The approve and publish responses carry `po_number` for the new toasts.
- T16: `idempotency_key` becomes required after both tracks merge (planned).

Coverage:
- `git rev-parse --short HEAD` printed 8847c3f03; the working tree stayed clean.
- Read the round 1 records r1-b and r1-c with `git show 4d8d69aa1:<path>`.
- Read the delta `git diff b517039c6..8847c3f03` of all 17 slice files. Read the full current text of amend-drawer.tsx, use-amend-drawer-state.ts, approve-dialog.tsx, submit-dialog.tsx, amend-po-number.tsx, po-command-outcome.ts, and po-detail-header.tsx.
- Context read: use-command-outcome.ts, use-command-attempt-slot.ts, use-conflict-reload.ts, use.po-command.ts, po-detail-page.tsx, po-detail.tsx (dialog mounts), mutation-outcome.ts, tracking-shipment-outcome.tsx, object-page.tsx, po-number-series.ts, po-amend-payload.ts (AmendSnapshot), lib/query.ts defaults.
- Idempotency: the own send claims the key synchronously before `ownSendKey` reads it (use-command-outcome.ts:164-171), so the restore effect never reapplies the drawer's own snapshot. A resend reuses the slot key and payload. After FB-2, `expected_version` always comes from the locked `source`. No defect.
- Race conditions: a double click is blocked by `inFlight` and `slot.get() !== null`. Restored approve and submit dialogs close on `slot.committedKey`. A restored amend closes through the earlier mount's `closeEditor("amend")`. A stale save is blocked by `isStale`. No defect.
- N+1: no request runs in a loop. The delta removes requests (preview and policy queries off while uncertain) and adds one settings invalidation per policy conflict. No defect.

Limitations:
- No tests, gates, typecheck, or browser run, per the read-only instruction.
- The backend track is not merged, so error shapes, replay behavior, and `po_number` in responses were not checked live.
- po-detail.tsx, po-detail-page.tsx, and their tests belong to the other slice; I read them only for context.
- The web gate has no ESLint, so I checked the keyed effects by reasoning against tracking-shipment-form-body.tsx:222.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict APPROVED: 0 high, 0 medium, 3 low. Each claim was checked against the code at `8847c3f03` before the disposition.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R22-1 | low | Accepted | `amend-po-number.test.tsx:262`: the harness flips `po` back after the slot clears, so the FB-1 test checks only the reason. Fix: latch the changed `po` in harness state; also assert the restored PO date and "Versi 3" |
| R22-2 | low | Accepted | `amend-drawer.tsx:182,262` still swallows a failure that is not an `ApiClientError` (FC-4 fixed approve and submit only). Fix: show `poFailureMessage(amend.error)` on `status === "failure"` while not uncertain; add a pre-send failure UI test for approve and for amend |
| R22-3 | low | Accepted, follow-up | `po-command-outcome.ts:4-15` repeats the tracking outcome helpers. Moving one helper to `apps/web/src/lib/mutation-outcome.ts` is outside the fe ownership; record it as a follow-up chore with the `tracking-scope` follow-up |
