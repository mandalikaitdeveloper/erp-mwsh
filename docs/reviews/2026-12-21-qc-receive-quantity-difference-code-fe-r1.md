# CODE review fe r1: QC receive quantity difference

- Stage: CODE track `fe` (Full), round 1, with the contract commits `8e0293eb9` (T6) and `60a4e8e40` (T7)
- Reviewed commit: `1d5ca1182` (diff `8e0293eb9..1d5ca1182`, saved as `/tmp/qc-receive-diff/review-fe-1d5ca1182.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only` (read only)
- Author: Claude Code (`claude-opus-5-5`), this session holds SA, ARC, BE, FE, and QA
- Verdict: REVISE. The reviewer replied in Indonesian; the findings below are a faithful English record.

## Findings and dispositions

### FE1-01 (high) [F1] The confirmation can send against data the user has not seen

- Path: `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:199-220,238-252,273-289` (BR1, BR3,
  AC16, AC27). The question kept only the item list; "Simpan" read the newest version and references.
- Disposition: **accepted**. The question now stores the Incoming version, the PO version, and the references it was
  asked with. An effect closes it when a reload changes one of them, unless a request runs. "Simpan" checks the same
  again and sends nothing when the question is stale. New UI test: a rerender with the same version keeps the
  question; a rerender with a new version and SJ 80 closes it, and no request goes out.

### FE1-02 (medium) [F2] The question can close while the request runs

- Path: `apps/web/src/features/qc/incoming/components/receive-confirm-dialog.tsx:23-27` (T17, `ui.md` → States).
- Disposition: **accepted**. A ref marks the running request; `onOpenChange(false)` from Escape, the close button, or
  an outside click is ignored while it is set. New UI test with an unresolved promise: Escape and "Close" leave the
  question open on "Memproses..."; the answer closes it.

### FE1-03 (high) [F3] A local `z.object` copies the 422 details shape

- Path: `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:142-149`, `incoming-forms.ts:109`
  (FT02, FD01, N6).
- Disposition: **accepted**. ARC added `QCReceiveConfirmationDetailsSchema` and its DTO to `@erp/shared`
  (`644fd45f5`, additive, shared gate green), merged into the fe branch. The parse moved to
  `receiveConfirmationOf` in `use.incoming.ts` with a logic test; `ReceiveAboveTolerance` is the shared item type.

### FE1-04 (high) [F4] The bell lines use the array index as the key

- Path: `apps/web/src/features/me/notification/components/notification-list.tsx:120-124` (FT08).
- Disposition: **accepted**, the variant without a contract change: the item lines are one `whitespace-pre-line` text
  block (`data-receive-items`), one line per item. The bell tests read the one block and split its lines.

### FE1-05 (high) [F5] `ReceiveConfirmDialog` has an anonymous props type

- Path: `apps/web/src/features/qc/incoming/components/receive-confirm-dialog.tsx:13-19` (FT06).
- Disposition: **accepted**: `ReceiveConfirmDialogProps`.

### FE1-06 (medium) [F6] "Simpan" uses the `default` variant

- Path: `apps/web/src/features/qc/incoming/components/receive-confirm-dialog.tsx:23-27` (FU10, DS-B01).
- Disposition: **accepted**. `ConfirmDialog` takes `variant="success"` and passes the variant to `Button`; the two old
  values map as before. The question uses `success`; a UI test checks the class.

### FE1-07 (medium) [F7] The AC28 test does not use the AC28 numbers; the box suggestion uses the SJ quantity

- Path: `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:602-615`, `receive-item.tsx:147` (BR1, AC28).
- Disposition: **accepted**. The AC28 test now uses SJ 150 kg, allocation 100 kg, and 5 box of 25 kg, and checks the
  total, the difference, the warning, and the question. `ReceiveBoxLines` gets the reference; a new test shows that
  1 box of 125 kg adds no rest line (RED before the fix: a 25 kg rest line).

### FE1-08 (low) [F8] Two copies of the quantity-with-unit formatter

- Path: `apps/web/src/features/me/notification/components/notification-list.tsx:30`, `qc-format.ts:5-6` (DRY).
- Disposition: **accepted**: `formatQuantityWithUnit` in `@/lib/utils`; `qty` of the QC feature is that function.

### FE1-09 (low) [F9] T17 tests were written after the component

- Path: `docs/plans/2026-12-21-qc-receive-quantity-difference.md:61` (T17).
- Disposition: **accepted**. The plan ledger row of T17, written by ARC at T21, names the deviation (round 2 F9). The r1 fixes ran test-first (8 RED, then
  green). Mutation checks, each file restored from its copy:
  - the local question skipped → AC16, AC27, and AC28 fail;
  - the server question not read → AC4 fails;
  - no flag on "Simpan" → AC16, AC27, and AC4 fail;
  - the stale effect off → the rerender test fails; the sending ref off → the close test fails;
  - the suggestion from `sj_qty` → the rest-line test fails.
  The check at "Simpan" backs up the stale effect; RTL runs the effect before the next click, so no test reaches it.

## Verification after the fixes

- `bun run test:ui` of `incoming-receive-dialog.test.tsx` and `src/test/me/notification/`: 77 passed.
- `bun run test:logic src/test/qc/incoming/use.incoming-receive-confirmation.test.ts`: 2 passed.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (conventions, arch, typecheck, 5161 logic tests).
- `bun run test:ui` of the 7 test files that use `ConfirmDialog`, `src/test/qc/incoming`, and `src/test/me`: 42 files, 802 passed.
- Lessons L602 and L603; `lessons.ts check`: ok.
