# CODE review fe r3: QC receive quantity difference

- Stage: CODE track `fe` (Full), round 3 (fix check of round 2; the last round of the cap of 3)
- Reviewed commit: `522f15063` (diff `bef3690b0..522f15063`, plus the ARC commit `e324385ba`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only`, new session
- Author: Claude Code (`claude-opus-5-5`)
- Verdict: REVISE. Round 2 F1, F7, F11, F12, and F13 are closed; F9 waits for the T21 ledger. The reviewer replied in
  Indonesian; the record is in English.

## Findings and dispositions

### FE3-01 (medium) [F10] A stale hidden question shows again during the next save

- Path: `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:175-186,263-296` (BR1, BR3, AC16,
  FT05). The shown question was `busy || !isStale`, so any running request showed a stored stale question.
- Disposition: **accepted**. A `confirming` state is true only while the request of the question's own "Simpan" runs;
  the shown question is `confirming || !isStale`. New UI test (RED first): a question hidden by a PO version change
  does not come back while a save of 110 runs. Mutations: `busy` instead of `confirming` fails it; no `confirming`
  fails the reload-during-request test.

### FE3-02 (medium) [F14] The stale 422 shows a message that asks for a confirmation that never opens

- Path: `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:234-241` (DS-W03, BR1).
- Disposition: **accepted**. A stale 422 confirmation shows "Data penerimaan berubah. Periksa lagi jumlah diterima, lalu
  simpan lagi." on the form. The late-422 test then saves again: 110 against the newest shipment of 80 asks the question
  with "80 Pcs" and "110 Pcs". The three late-422 tests failed first with the old message.

### FE3-03 (low) [F15] A full web gate ran between review rounds

- Path: `docs/reviews/2026-12-21-qc-receive-quantity-difference-code-fe-r2.md:68-73` (L033, testing policy).
- Disposition: **accepted** as a recorded deviation: the round 1 and round 2 fixes each ran the full web gate. The
  round 3 fixes ran the affected tests and the web typecheck only; the full gate runs once at QA (T24).

## Verification after the fixes

- `bun run test:ui src/test/qc/incoming/ src/test/me/`: 713 passed, 1 failed. The failure is
  `incoming-final-dialog.test.tsx` AC35 ("Unable to find role=option Gudang RM B"), outside this change; it passed
  alone (1 passed). The receive dialog file: 58 tests, all passed.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0.

## Cap

This was round 3 of 3. The fixes of FE3-01 and FE3-02 have no reviewer check yet (flow §5: cap reached with medium
findings open). The user decides on a round 4.
