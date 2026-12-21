# CODE review branch r1: QC receive quantity difference

- Stage: CODE whole branch (Full, team mode; QA starts it after the ARC records, T24), round 1
- Reviewed commit: `4498d1071` (diff `ed062d6ff..4498d1071`, merge base with `origin/main`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only`, new session
- Author: Claude Code (`claude-opus-5-5`)
- Input: `bun scripts/check-parity.ts --strict` exit 0, "0 error, 0 warn"
- Verdict: REVISE. The fe r3 findings F10, F14, and F15 are closed (the reviewer checked `incoming-receive-dialog.tsx` and
  its tests). Cross-track wiring, the 422 details shape, and the notification response match. The reviewer replied in
  Indonesian; the record is in English.

## Findings and dispositions

| ID | Severity | Rule | Finding | Disposition |
|---|---|---|---|---|
| F1 | high | FT06 | `ReceiveBoxLines` and `ReceiveItem` (`receive-item.tsx`) type their props inline; the change touched both | Accepted. Named `ReceiveBoxLinesProps` and `ReceiveItemProps`; the touched `IncomingReceiveDialog` gets `IncomingReceiveDialogProps` too |
| F2 | high | FA05 | The new `receive-confirm-dialog.tsx` imports `../../qc-format`, `../incoming-forms`, `../use.return-focus` | Accepted. The three imports use the `@/` alias. The other files of the folder keep their relative imports (not touched by this change, Coding guideline 6) |
| F3 | medium | FA08, F003 | `incoming-receive-dialog.tsx` has 403 lines | Accepted. `receiveDocumentProblems` (final-decision BR24) moves to `receive-documents.tsx`; the dialog has 391 lines; `check:conventions` has no F003 warning for it. Mutation: the Packing List check disabled → AC33 fails (`incoming-receive-dialog.test.tsx`); restored from the copy |
| F4 | medium | BR5, BR9 | `notification/ui.md` permission matrix denies the bell for an account without tracking write | Accepted. Three columns: tracking write, reader (read, no write), no tracking read; separate rows for the payment and the QC notifications |
| F5 | medium | BR5 | `lot-inspection/ui.md` denies the QC bell to the Purchasing reader; `lot-inspection/README.md` Actors still needs tracking write | Accepted. Cell `allow`; the Actors row names BR5 and the old rule |
| F6 | medium | BR1, BR3 | lot-inspection AC29 still says "7.921 is refused" | Accepted. AC29: 7.921 with a reason answers 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` and saves with the confirmation |
| F7 | medium | BR4, BR6 | PRD row and README purpose say one notification per differing item; the code writes one per recipient and receipt | Accepted. Both say one notification per receipt that lists every differing item |
| F8 | medium | N8 | Plan `Environment per track` keeps `PENDING` for be and fe | Accepted. be: `flamboyan_qcrd_be`, `flamboyan_qcrd_be_test`, `REDIS_DB` 3 and 4, API 3041 (from `proteus-be/apps/api/.env*`); fe: Vitest only |
| F9 | low | BR3 | AC19 mock answers 422 for 100 → 110, which BR3 accepts without confirmation | Accepted. The mock uses the server reference 90, as the AC4 and late-422 tests do |
| F10 | low | AC27 | The AC27 test name claims "an item within 110% gets no flag", but both items are above 110% | Accepted. The name states what the test proves; the within-110% clause is the test "exactly 110% sends without a question and without the flag" |
| F11 | low | BR4 | `notification/README.md` says two events; diagrams send every row to PO Tracking; the module index names one event | Accepted. Three events; the ui.md and flow.md diagrams split the payment and QC targets; the `notifyAccounts` row names the three writers and the three unique keys; the module index names three events |
| F12 | low | D13 | The notification ERD shows each source as mandatory | Accepted. `|o--o{` for each source, labelled with its type, and a line that the sources are exclusive (`notifications_source_check`) |
| F13 | low | AB5 | README `Plans: none yet`; C8 names AB1–AB4; L599 points to T15 | Accepted. Plan link; C8 AB1–AB5; L599 names T18 |
| F14 | low | BR3, AC19 | `receive-quantity-difference/ui.md` says a 422 always opens the question | Accepted. ui.md names both paths: same versions → the question; changed versions → the form message "Data penerimaan berubah. …" (Elements and States) |
| F15 | low | S22 | Postman receive misses the combined file limit and `QC_FG_QTY_NOT_WHOLE` | Accepted. At most 5 files together (400 `DOCUMENT_LIMIT_REACHED`, `incoming-arrival-files.shared.ts:46-47`); 422 `QC_FG_QTY_NOT_WHOLE` |

## Checks after the fixes

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0
- `bunx vitest run --config vitest.ui.config.ts src/test/qc/incoming/` (apps/web): 27 files, 655 pass
- `bun run --cwd apps/web check:conventions`: 0 error, 3 warn (none in a changed file); `check:arch`: 11 pass
- `bun run --cwd apps/api postman:validate`: JSON valid; relative link and anchor check of the changed docs: 0 bad

No lesson: each finding is a one-off slip of this branch, and the rules exist (FT06, FA05, FA08, L230).
