# CODE review fe r2: QC receive quantity difference

- Stage: CODE track `fe` (Full), round 2 (fix check of round 1)
- Reviewed commit: `bef3690b0` (diff `1d5ca1182..bef3690b0`, saved as `/tmp/qc-receive-diff/review-fe-r2.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only`, new session
- Author: Claude Code (`claude-opus-5-5`)
- Verdict: REVISE. Round 1 F2–F6 and F8 are closed; the `ConfirmDialog` variant change keeps both old variants. The
  reviewer replied in Indonesian; the record is in English.

## Findings and dispositions

### FE2-01 (high) [F1] A late 422 opens the question with the versions of the newer detail

- Path: `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:179-183,231-238,257-258,291-293`
  (BR1, BR3, AC4, AC19). A request of version 1 gets the 422 after the detail moved to version 2; `ask` stored version 2.
- Disposition: **accepted**. The refusal effect asks only when the versions of the sent request equal the shown
  Incoming and PO versions. Otherwise the server message shows on the form, and the next save checks the current
  references again. New UI tests (RED first): a late 422 of an older Incoming version, of an older PO version, and the
  same on the "Kirim Ulang" path; none opens the question.

### FE2-02 (medium) [F7] The box hint still names the sent quantity

- Path: `apps/web/src/features/qc/incoming/components/receive-item.tsx:41-42,60,115-116,147` (BR1, AC28,
  final-decision BR29).
- Disposition: **accepted**. The hint says "Jumlah Box dihitung dari jumlah dikirim" or "… dialokasikan", from the
  reference basis. New UI test (RED first): Isi per Box 25 kg alone fills 4 box from the allocation of 100 kg. ARC added
  BR29 of `docs/modules/qc/final-decision/README.md` to T30, so SA aligns its text (`e324385ba`). The AC26 box test now
  reads the difference line only, because the hint also names the allocation.

### FE2-03 (low) [F9] The disposition claims a ledger row that does not exist yet

- Path: `docs/reviews/2026-12-21-qc-receive-quantity-difference-code-fe-r1.md:64-74`.
- Disposition: **accepted**. The r1 record now says that ARC writes the T17 row at T21. The row text is ready and
  names the deviation and the mutation checks.

### FE2-04 (high) [F10] An effect derives the question state

- Path: `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:185-189` (FT05).
- Disposition: **accepted**. The effect is gone. The shown question is derived at render: the stored question while a
  request runs, else only when it is not stale. "Simpan" checks the stale state again. New UI tests: a question closes
  when only the PO version moves; a reload during the confirmed request keeps the busy question until the answer.

### FE2-05 (medium) [F11] The plan does not name the contract revision or the shared web files

- Path: `docs/plans/2026-12-21-qc-receive-quantity-difference.md:155,177-178` (flow §6.2, §6.3).
- Disposition: **accepted**. ARC commit `e324385ba` records the contract revision `644fd45f5` next to the T6 contract
  SHA, and the fe row of the ownership table lists `dialog.confirm.tsx`, `lib/utils/index.ts`, `qc-format.ts`, and the
  lessons.

### FE2-06 (low) [F12] The shared schema test misses the bounds

- Path: `packages/shared/src/qc/incoming/incoming.schema.test.ts:839-854` (FQ01).
- Disposition: **accepted** (ARC, `e324385ba`): 100 items pass, 101 fail, and a negative reference or received quantity
  fails. Each bound was removed once, and one test failed each time.

### FE2-07 (low) [F13] A doc comment moved away from its function

- Path: `apps/web/src/lib/utils/index.ts:74-79`.
- Disposition: **accepted**: the comment is above `formatSignedQuantity` again.

## Mutation checks of the round 2 fixes

Each file was copied, broken once, and restored from the copy:
- the request-version check off → both late-422 tests fail; only the PO part off → the PO-version test fails;
- the derived question always shown → the reload test fails; its PO part off → the PO-version close test fails;
- the busy part off → the reload-during-request test fails.

## Verification after the fixes

- `bun run test:ui src/test/qc/incoming/ src/test/me/`: 35 files, 710 passed (before the three last tests); the
  receive dialog file: 57 tests.
- `bun test packages/shared/src/qc/incoming/`: 226 pass.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0.
