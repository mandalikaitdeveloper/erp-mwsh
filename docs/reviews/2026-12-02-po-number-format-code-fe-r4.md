# CODE review fe r4 — po-number-format

- Reviewed commit: `f5cfade32` (delta `edfa6c247..f5cfade32`)
- Stage: CODE, track `fe`, round 4 of cap 5; earlier: `-code-fe-r1-{a,b,c,d}.md`, `-code-fe-r2-{1,2}.md`, `-code-fe-r3.md`
- Reviewer: Claude Code 2.1.333 through Orca 1.4.286 (`worker-start --agent claude --model opus`, new session, detached review worktree `po-number-format-review-fe`), model `claude-opus-5-5`; fallback code reviewer (user, 2026-12-02); the fe builder is Codex
- Orchestrator: Claude Code `claude-opus-5-5` (another session)
- Orca: run `run_58e7ed838c7f`, task `task_b8665b86e6db`, dispatch `ctx_2c60e6f3f269`, message `msg_0f2c174cb36c`
- Delta files:
  - `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`
  - `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx`
  - `apps/web/src/test/purchase/po/components/approve-dialog.test.tsx`
  - `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx`
  - `docs/reviews/2026-12-02-po-number-format-fe-security.md`

## Reviewer reply (verbatim)

```text
Verdict: APPROVED
Summary: The delta fixes R3F-1 and R3F-2 as their dispositions say. AmendDrawer now closes a sheet that mounted on a held amend attempt when that attempt commits. The page test covers the ADR 0015 §8 path, and the two pre-send failure tests now read the destructive alert and exclude the uncertain notice. I found no new defect in the delta.

Findings:
(none)

Round 3 check:
- R3F-1: fixed. amend-drawer.tsx:61-67 copies the approve-dialog.tsx:40-46 pattern. mountKey holds amend.attempt?.key at mount, and amend.attempt holds only amend attempts of this slug (use.po-command.ts:44 ownsAttempt). The drawer mounts only while the editor is "amend" (po-detail.tsx:313), so the ref is the held attempt of the restored open. When the slot releases that key as committed (use-command-attempt-slot.ts:80), the effect calls the current onOpenChange. That callback is a new closure on each render and carries token 2, so the guard at po-detail-page.tsx:101 accepts it. The earlier mount's late close at amend-drawer.tsx:188 still carries token 1 and stays rejected, so A to B to A stays fixed. The new test po-detail-page.test.tsx:115-130 follows the exact scenario: amend in flight, detail 403, "Periksa Akses", "Buka Form" with "Memproses...", resolve, sheet closed, one amend call. Without the fix the sheet stays mounted and the waitFor at :128 times out, so the test proves the fix.
- R3F-2: fixed. amend-po-number.test.tsx:116-117 and approve-dialog.test.tsx:72-73 read the text inside findByRole("alert") and assert that "Status penyimpanan belum pasti" is absent. MutationOutcomeNotice also renders an Alert with role="alert" (mutation-outcome-notice.tsx:17, alert.tsx:32), so the second assertion is the one that catches an "uncertain" regression; a second alert would make findByRole throw, which fails the test and never passes it falsely.

Integrity checks (scenarios):
- Idempotency (S11, FS10): the delta creates and renews no key. Commit of K1 -> restored sheet closes -> no send with a new key can follow on a committed attempt (the R3F-1 hole is closed). A restored "Kirim Ulang" of K1 that commits closes through :195 and the effect; the second close finds editorState null and does nothing.
- Race (D12-D14, T07): late close of open 1 -> rejected by the token; commit seen by open 2 -> closed with token 2. A restored attempt that fails or is discarded never sets committedKey to mountKey, so the effect cannot close a later open. The user cannot close while saving (:200), so no close races the in-flight send.
- N+1 (D09, FQ07): the delta adds no request; the effect only calls onOpenChange.

Verify after merge:
- T16 on the plan branch: run bunx turbo run typecheck --filter=@erp/web and bun run --cwd apps/web test:logic src/test/purchase/po/ with po_number removed and idempotency_key required. The security record now says the virtual T16 typecheck is from the previous round; the delta does not touch the amend request shape, but this review did not reproduce it.
- The real routes enforce GET /:slug (category read, number_series), PATCH /:slug/amend (amend), POST /:slug/approve (approve), and POST /:slug/submit (order, plus publish when approval is off).
- N8/N9: the backend raises every code in PO_COMMAND_POST_REPLAY_CODES only after the replay lookup.
- A real replay of the same key and body on resend for amend, approve, and submit; amend 409 PURCHASE_ORDER_NUMBER_TAKEN uses details[].path ["po_number_change","sequence"] only for a manual sequence.

Coverage: git rev-parse --short HEAD printed f5cfade32; git status stayed clean. Read the round 3 record at bc249de94 with dispositions, git diff edfa6c247..f5cfade32 (3 commits, all 5 delta files), the full current amend-drawer.tsx, and the new and changed tests. Context: po-detail-page.tsx (editor token, :56, :74, :97-101), po-detail.tsx:101-110 and :301-313, use-command-attempt-slot.ts (reducer and committedKey), use.po-command.ts:36-75 (ownsAttempt), approve-dialog.tsx:37-46, mutation-outcome-notice.tsx, alert.tsx, other role="alert" uses in the amend and approve components, the security record change (749 UI tests, +1 for the new test), and rules FT05, FS10, FS12, FQ08.
Limitations: Per the brief, no tests, typecheck, or gates were run; the RED and GREEN claims come from reading the code, not from a run. The backend track is not merged here, so route guards, replay order, and error shapes stay under Verify after merge.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict APPROVED with no finding. The fe track CODE review loop ends at round 4 of 5. The "verify after merge" items go to T16 and the whole-branch review (O7). R22-3 and the `tracking-scope` move stay follow-up chores.
