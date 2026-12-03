# CODE review fe r3 — po-number-format

- Reviewed commit: `edfa6c247` (delta `8847c3f03..edfa6c247`)
- Stage: CODE, track `fe`, round 3 of cap 5; earlier: `-code-fe-r1-{a,b,c,d}.md`, `-code-fe-r2-{1,2}.md`
- Reviewer: Claude Code 2.1.333 through Orca 1.4.286 (`worker-start --agent claude --model opus`, new session, detached review worktree `po-number-format-review-fe`), model `claude-opus-5-5`; fallback code reviewer (user, 2026-12-02); the fe builder is Codex
- Orchestrator: Claude Code `claude-opus-5-5` (another session)
- Orca: run `run_58e7ed838c7f`, task `task_5ca4a87bb103`, dispatch `ctx_72f4417d7300`, message `msg_8521f2edb675`
- Delta files:
  - `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`
  - `apps/web/src/features/purchase/po/components/po-detail-page.tsx`
  - `apps/web/src/features/purchase/po/po-capability-guard.tsx`
  - `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx`
  - `apps/web/src/test/purchase/po/components/approve-dialog.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-detail-page-editor.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx`
  - `apps/web/src/test/purchase/po/po-amend-payload.test.ts`
  - `apps/web/src/test/purchase/po/po-capability-guard.test.ts`
  - `apps/web/src/test/purchase/po/use.po-amend-number-taken.test.tsx`
  - `apps/web/src/test/purchase/po/use.po-command.test.tsx`
  - `apps/web/src/test/purchase/po/use.po.test.tsx`
  - `docs/reviews/2026-12-02-po-number-format-fe-security.md`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: The delta fixes R21-1, R21-2, R21-4, R21-5, R22-1, and R22-2. It fixes R21-3 for the A to B to A case. One medium finding is open: the open-token guard drops the late close that was the only way a restored amend sheet closed after its earlier mount commits, so the FC-1 restored-dialog defect reopens for amend. One low test-strength finding follows.

Findings:
- id: R3F-1
  severity: medium
  rule: FS12, ADR 0015 §8, T07 (round 1 FC-1 regression)
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:101 (missing counterpart in apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:60-63)
  evidence: The token check `previous.token === activeEditor?.token` rejects every close from an earlier open. Round 2 slice 2 named that late close as the way a restored amend sheet closes ("A restored amend closes through the earlier mount's closeEditor('amend')"). AmendDrawer has no slot.committedKey close, unlike approve-dialog.tsx:40-46, submit-dialog.tsx:42-48, and the FS12 reference tracking-shipment-form-body.tsx:104-112. Scenario (the ADR 0015 §8 path): ORDERED PO A -> "Ubah PO" (token 1) -> "Simpan Perubahan", request in flight -> the read capability turns denied or the detail refetch errors -> :56 clears the editor and :74 shows "Periksa Akses"; the first drawer unmounts while its submit still awaits -> "Periksa Akses" succeeds -> "Buka Form" (:97) opens token 2; the restored drawer shows "Memproses..." -> the first request returns 200 -> amend-drawer.tsx:181 calls its captured onOpenChange(false) -> closeEditor("amend") -> :101 compares token 2 with the captured token 1 and keeps the editor. The slot is released as committed (use-command-outcome.ts:209), so the restored drawer turns idle: the sheet stays open and editable after the "PO disimpan." toast, "Simpan Perubahan" is enabled, and the next send gets a new key. Before the delta the identity plus kind guard closed it. Data stays safe because expected_version comes from source.version and the server rejects a stale version. This is the round 1 FC-1 case ("a dialog restored via Buka Form while an earlier mount's send is still in flight would remain open and re-enable submit after the original mount commits"), now for amend. No test covers it: po-detail-page.test.tsx:152 covers only A to B to A, where the attempt is released.
  fix: Keep the token guard. In AmendDrawer, close a sheet that mounted on a held attempt when that attempt commits, like approve-dialog.tsx:40-46: const mountKey = useRef(amend.attempt?.key ?? null); useEffect(() => { if (mountKey.current !== null && slot.committedKey === mountKey.current) { mountKey.current = null; onOpenChange(false); } }, [slot.committedKey, onOpenChange]). The current onOpenChange carries the current token, so the page accepts it. Add a page test: amend in flight -> capability denial or detail 403 -> "Periksa Akses" -> "Buka Form" shows "Memproses..." -> resolve the first request -> the sheet closes.

- id: R3F-2
  severity: low
  rule: FQ08, testing-policy (a fix needs a test that fails without it)
  path: apps/web/src/test/purchase/po/components/amend-po-number.test.tsx:116 (same pattern at apps/web/src/test/purchase/po/components/approve-dialog.test.tsx:72)
  evidence: "Sesi berubah. Muat ulang halaman." also renders as the description of the uncertain notice (po-command-outcome.ts:6; amend-drawer.tsx:198,212; approve-dialog.tsx:98). After the act(store.set(...)) of the test, the identity effect (use-command-outcome.ts:150-157) sets status "uncertain" with the identity error before the paused send resumes, so the notice shows the same text. Scenario: a regression ends a not-started identity failure as "uncertain" instead of "failure" (use-command-outcome.ts:190), or findByText runs before the failure render commits -> the assertion matches the notice description -> the test passes without the new destructive alert.
  fix: Query the text inside the destructive alert (alert.tsx:32 sets role="alert"), and assert that "Status penyimpanan belum pasti" is absent. Make the same change in the approve test.

Round 2 check:
- R21-1: fixed. po-amend-payload.test.ts:24-25 copies the shape into a Record and deletes po_number without a destructure; :18 has no idempotencyKey. use.po-amend-number-taken.test.tsx:51,64 and use.po.test.tsx:342 now pass idempotency_key to the legacy amend mutation. The other amend fixtures (po.service.test.ts:273,295,308,323) already carry the key, and no web file reads po_number of the amend request.
- R21-2: fixed. The editor is derived during render (po-detail-page.tsx:41-42); the slug effect and previousSlug ref are gone. Tests: po-detail-page.test.tsx:168 and po-detail-page-editor.test.tsx.
- R21-3: fixed for the A to B to A case (token at :43 and :101; test po-detail-page.test.tsx:152, which fails under the old guard). The fix opens R3F-1.
- R21-4: fixed. use.po-command.test.tsx:67-72 asserts the exact four invalidations with each refetchType; refetchQueryTargetsFresh calls no invalidateQueries.
- R21-5: fixed. purchaseOrderCapabilityAuth (po-capability-guard.tsx:20-23) serves :71, :84, :109 and po-detail-page.tsx:60; the imports are merged at :5. The hooks at :118-119 and :142 keep useAtomValue for reactivity, which is correct.
- R22-1: fixed. The harness latches the changed detail (amend-po-number.test.tsx:280-285) and asserts the restored PO date and "Versi 3" (:297-298).
- R22-2: fixed. amend-drawer.tsx:199,263-265 shows poFailureMessage while not uncertain; poFailureMessage returns null for an ApiClientError, so a mapped rejection is not shown twice. Tests: amend-po-number.test.tsx:102 and approve-dialog.test.tsx:58 (see R3F-2).
- R22-3: follow-up. Outside this delta; po-command-outcome.ts is unchanged.

Verify after merge:
- T16 on the plan branch: run bunx turbo run typecheck --filter=@erp/web and bun run --cwd apps/web test:logic src/test/purchase/po/ with po_number removed and idempotency_key required. The security record reports a virtual T16 typecheck pass; this review did not reproduce it.
- Check that the real routes enforce GET /:slug (category read, number_series), PATCH /:slug/amend (amend), POST /:slug/approve (approve), and POST /:slug/submit (order, plus publish when approval is off).
- N8/N9 audit: the backend raises every code in PO_COMMAND_POST_REPLAY_CODES only after the replay lookup.
- A real replay of the same key and body on resend for amend, approve, and submit; the pending-approvals count updates after approve and submit; amend 409 PURCHASE_ORDER_NUMBER_TAKEN uses details[].path ["po_number_change","sequence"] only for a manual sequence.

Coverage: git rev-parse --short HEAD printed edfa6c247; the working tree stayed clean. Read the round 2 records r2-1 and r2-2 at 8ff4aa5ed and round 1 FC-1 at 4d8d69aa1. Read git diff 8847c3f03..edfa6c247 (8 commits, all 13 delta files) and the full current po-detail-page.tsx and amend-drawer.tsx. Context: po-detail.tsx editor wiring (:101-110, :169-189, :301-313), use-command-outcome.ts, the use-command-attempt-slot.ts reducer, use.po-command.ts, approve-dialog.tsx:30-60, po-command-outcome.ts, use-amend-drawer-state.ts:25-41, tracking-shipment-form-body.tsx:104-112, po-capability-guard.tsx, amend.schema.ts, lib/query.ts defaults, ADR 0015 §8-9, rules FS10, FS12, FT05, FQ07, FQ08, and a web grep for amend request usages. Integrity checks: idempotency (S11, FS10): the delta does not change key creation or reuse; a not-started identity failure resets the key, which is correct because nothing was sent; R3F-1 re-enables a send with a new key after a commit, and the server version check blocks a duplicate. Race (D12-D14, T07): the derived editor removes the one-render window; the token blocks the late close of A to B to A; R3F-1 is the race this guard opens. N+1 (D09, FQ07): no request runs in a loop; the capability helper is a synchronous store read; the delta adds no request; the invalidation test asserts the exact calls.
Limitations: Per the brief, no tests, typecheck, or gates were run. R3F-1 and R3F-2 come from reading the code, not from a run. The backend track is not merged, so route guards, replay order, and error shapes are under Verify after merge.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 1 medium, 1 low. Each claim was checked against the code at `edfa6c247` before the disposition.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| R3F-1 | medium | Accepted | `po-detail-page.tsx:101` drops every close of an earlier open; `amend-drawer.tsx` has no `slot.committedKey` close (approve-dialog.tsx:42-46 and submit-dialog.tsx:44-48 have one). A sheet restored by "Buka Form" stays open and editable after the earlier mount commits (round 1 FC-1, now for amend). Fix: keep the token guard; close an amend sheet that mounted on a held attempt when that attempt commits; page test for the ADR 0015 §8 path |
| R3F-2 | low | Accepted | `amend-po-number.test.tsx:116` and `approve-dialog.test.tsx:72` can match the uncertain notice text. Fix: query the text inside the `role="alert"` alert and assert that "Status penyimpanan belum pasti" is absent |
