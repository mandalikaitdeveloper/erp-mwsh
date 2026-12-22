# DESIGN review r1 — QC batch per box line and internal batch number

- Reviewed commit: `9067473f5`
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-5)
- Review worktree `git status --short`: empty before and after

## Reply

Verdict: REVISE
Summary: [Certain] The design needs changes before implementation. The proposed sequence can return an invalid number, the lot guard misses parent changes, and the replay contract omits new inputs.

Findings:
- id: F1
  severity: high
  rule: BR58, BR59
  path: docs/modules/qc/final-decision/flow.md:134-136
  evidence: AC82 permits SJ-2612-IMP-GDG1. It sorts ahead of SJ-2612-IMP-009 by length. The referenced qc.shared.ts:168-178 selects by prefix and adds one with Number(), yielding NaN. Even numeric 0001 sorts ahead of 999.
  fix: Define which suffixes count, filter before ordering, and compare numeric values exactly. Specify overflow at 100 characters. Test GDG1 alongside 009, padded values, 999, and long digits. Keep the suggestion read lock-free.
- id: F2
  severity: high
  rule: D13, D14, I20
  path: docs/modules/qc/final-decision/data.md:50-51
  evidence: An existing unmarked lot of item A has batch X. A PATCH marks only item B with X. Flow steps 3 and 5 inspect only requested items (flow.md:85-94,144). I19 permits NULL to X. I20 never fires on A and I12 spans only one item. The service requirement to refuse X lacks a matching database guard.
  fix: Check all items of the Incoming, including closed lots, in one scoped read under the Incoming lock. Guard first assignment on the parent too. Serialize competing lot writes with that parent and guard changes of incoming_id. Test both write orders.
- id: F3
  severity: high
  rule: D13, I12, I20, BR62
  path: docs/modules/qc/final-decision/flow.md:138-143
  evidence: The retained step 6 clears supplier_batch first (flow.md:95-97, incoming.supplier-batch.service.ts:123-130). For AC86 this leaves NULL and true, violating I20 unless the clearing write also resets the mark. An older API after migration 8 still performs that update (data.md:99-103).
  fix: Explicitly clear both columns to NULL and false in the first write. Set both final values together in the second. Preserve the original mark for history. Document how to prevent older batch writers from editing marked lots during rollout or rollback.
- id: F4
  severity: high
  rule: S11, H06
  path: docs/modules/qc/final-decision/flow.md:79-84,121-132,138
  evidence: The retained PATCH hash covers the slug and lines. Changing only internal_batch_number from X to Y with the same key leaves it identical. Receive also hashes neither the number nor the mark (incoming.receive.service.ts:89-99,137-145, incoming.supplier-batch.service.ts:74-77). AB31 retries only an identical body. Adding undefined keys changes legacy hashes because qc.shared.ts:184-195 converts them to null.
  fix: Include the trimmed number and each supplied true mark in both hashes only when present. Distinguish an unmarked empty row from a marked row in receive ordering. Specify legacy replay, identical replay, and changed-number or changed-mark 409 cases for both commands.
- id: F5
  severity: medium
  rule: D12, FS12, BR61
  path: docs/modules/qc/final-decision/ui.md:184-186
  evidence: Two sessions edit different empty lots of one Incoming. A stores X while B has typed Y. B's expected lot value is still null, so api.md:165-167 returns QC_INTERNAL_BATCH_FIXED. The UI handles only TAKEN and the old refusals. The old resend list lacks FIXED (use.incoming-supplier-batch.ts:14-21). A suggestion can also return stored:true while the detail still has no number.
  fix: Specify recovery for FIXED and stored:true. Refresh or reconcile the fixed number, show it as text, preserve other edits, and require confirmation of the revised payload. Classify FIXED and TAKEN after the locked replay check for the relevant commands. Test lost responses and stale dialogs.
- id: F6
  severity: medium
  rule: FF06, DS-M01, I20
  path: docs/modules/qc/final-decision/api.md:169-174
  evidence: An Incoming already owns X. A user enters X as a supplier batch on another item. I20 forbids it, but the documented duplicate path is internal_batch_number. That field is hidden and absent from this PATCH (ui.md:184-186). A checked duplicate can also lack the supplier_batch input named at api.md:107-108.
  fix: Distinguish a proposed number colliding with stored text from a typed batch colliding with the fixed number. Target the editable batch or checkbox for each affected lot. Specify the status and path for each case, including replacement with identical text and same-request collisions.
- id: F7
  severity: medium
  rule: BR54, H06
  path: docs/modules/qc/final-decision/ui.md:127-133
  evidence: Six items with 17 distinct batches each fit the 20-line item limit but produce 102 request rows. Both incoming-receive.shared.ts:10-20 and packages/shared/src/qc/incoming/incoming.schema.ts:260 cap the request at 100. A receipt consumes every item's allocation (incoming.receive.service.ts:309-318), so splitting the POST is unsafe.
  fix: Define the total lot limit and the form response before submission. If retaining 100, show the grouped count and actionable refusal. If increasing it, reconcile the payload and downstream limits. Cover 100 and 101 grouped rows.
- id: F8
  severity: medium
  rule: BR61, AC51, AC52
  path: docs/modules/qc/final-decision/README.md:462-463
  evidence: The mandatory rerun includes AC51 and AC52. Lines 412-413 require only the batch field and no choice for a lot without a batch. The same empty lot must show the new checkbox under ui.md:183. The replacement table at README.md:352-354 omits those assertions.
  fix: State the revised AC51 and AC52 assertions in the delta. Keep the read-only receipt, permission, length, and non-clearing checks. Require the checkbox for an empty lot and hide it for a real supplier batch.
- id: F9
  severity: medium
  rule: BR59, D12, D14
  path: docs/modules/qc/final-decision/README.md:448
  evidence: AC81 and AB28 allow two Incomings of one PO. With the same expected_po_version, the first receive increments the PO version. The second can fail STALE_VERSION before checking the number (incoming.receive.service.ts:154-164,334-338). A new suggestion alone cannot fix that stale version.
  fix: Use different POs of the same supplier source for the pure number race. Specify error precedence and refresh behavior for concurrent shipments of one PO. Include a receive versus PATCH race for the same number.
- id: F10
  severity: medium
  rule: AC87, AB29
  path: docs/modules/qc/final-decision/README.md:454,497
  evidence: The 422 case for two internal numbers gives no representable payload. The wire has one scalar at the root and only true on rows (api.md:121-135). Repeating a JSON key can leave just the last value after parsing. Changing a stored number instead has a documented 400.
  fix: Give a concrete invalid request shape, such as root X plus an extra row-level internal_batch_number Y. Require a strict-schema 422 at that row. Keep the separate 400 case for changing an existing number.
- id: F11
  severity: medium
  rule: FF06, FS12, BR54
  path: docs/modules/qc/final-decision/ui.md:133
  evidence: AC76 groups original lines 1 and 3 into request row 0. An error on items.0.packing_lines.1.box_count belongs on line 3. The current mapper uses the packing index directly (incoming-receive-dialog.tsx:42-62). Reopening an uncertain attempt reconstructs rows from the grouped payload (lines 82-106), which loses the original order.
  fix: Define the reverse mapping from grouped rows and packing indexes to visible lines. Preserve the submitted marks, number, and mapping during uncertain saves. Test a nonadjacent batch, a hidden absent item, and a rejected resend.
- id: F12
  severity: low
  rule: BR26
  path: docs/modules/qc/final-decision/ui.md:173-177
  evidence: The example shows 5,470 sent and two lots totaling 5,470 + 1,000 = 6,470. This exceeds the 110% ceiling of 6,017 (incoming.receive.service.ts:224-235).
  fix: Show 6,470 sent or reduce the first lot to 44 boxes of 100 plus one of 70.
- id: F13
  severity: low
  rule: S01, S05, FS01
  path: docs/modules/qc/final-decision/api.md:25-28
  evidence: The combined GET row says “as above” immediately after a receive-only permission. Incoming detail and Penyerahan use different read grants (lines 14-19). In ui.md:332-334 a blank line separates the new permission rows from their table header. The new lot-list mark has no named display in ui.md:60, which specifies only Penyerahan detail.
  fix: Name the established grants and exact response fields for each GET. Identify the lot-list display or omit that unused addition. Keep both permission rows inside the table.
- id: F14
  severity: low
  rule: D14
  path: docs/modules/qc/final-decision/README.md:536
  evidence: The new cross-Incoming advisory lock follows the Incoming lock. The detailed D14 rule requires the first transaction statement for global or cross-row decisions (.agents/skills/backend-dev-flow/references/rules/data.md:314-320). The proposed order follows the QC document-number convention instead. No reversed pair appears in the two proposed writers.
  fix: Reconcile the SOP decision with D14. Document why this lock follows the QC number order or specify one compliant order for both writers, including the replay recheck.
- id: F15
  severity: medium
  rule: D13, I19, I21, BR60
  path: docs/modules/qc/final-decision/data.md:52
  evidence: The proposed CHECK accepts old_value X, new_value Y, old_internal true and new_internal true. I13 accepts different nonempty texts. I19 makes two different internal numbers impossible for one Incoming. I14 then freezes a history row which Riwayat labels incorrectly.
  fix: Forbid both marks together and validate marked history values against the immutable Incoming number at insertion. Keep the checks compatible with old unmarked history.

Coverage: Reviewed 9067473f5 against the supplied diff, AGENTS.md, CLAUDE.md, product context, both rule catalogs and DESIGN dialog rules. Checked the 2026-12-21 README scope, findings, BR54–62, replacements, AC75–87, AB27–31, SOP, coverage, clarifications and Ready. Checked both dialogs, read displays, prints, permissions, API rows, errors, flow, I18–21, normalization and migration 8. Traced incoming.schema.ts, receive and supplier-batch services, qc.shared.ts, Prisma models, the I12–17 migration, receive-item.tsx and incoming-forms.ts. Cross-checked multipart validation, replay locks, error mapping, response schemas, Penyerahan and print consumers.
Limitations: Static DESIGN review only. No implementation of this delta was present. No files changed and no tests or gates ran. External practice citations were outside the local code review.

## Dispositions (author, 2026-12-21)

- F1 accepted. BR58, api.md → Suggestion read, and flow.md now count only a suffix of 1 to 15 digits, compared as a number; the
  suggestion does not reuse `nextInSequence`. ASSUMPTION 2 names `GDG1`.
- F2 accepted. I19 now also guards the first value against unmarked lots of the Incoming (trigger on `qc_incomings`); I20 reads the
  Incoming `FOR SHARE` and refuses an update of `incoming_id`; flow.md reads and locks all lots of the Incoming before the number.
- F3 accepted. flow.md step 6: the first write clears the batch and the mark together; the history reads the values before it. data.md
  migration 8 states that an older API fails closed on a marked lot.
- F4 accepted. api.md → Replay rules for both commands (hash adds the number and marks only when present; marked and unmarked rows sort
  apart); AB31 adds the 409 and the legacy replay.
- F5 accepted. ui.md "Ubah Terima Fisik" Simpan row: recovery for `QC_INTERNAL_BATCH_FIXED` and `stored: true`; both codes are sure
  refusals after the locked replay check.
- F6 accepted. api.md names the field and message of each collision: a first number equal to a stored supplier batch, and a typed batch
  equal to the number, also inside one request; ui.md shows each at its field.
- F7 accepted. New AC88 and the SOP row "Lot limit": the form refuses more than 100 lots before the send.
- F8 accepted. "Rules that this change replaces" states the new AC51, AC52, and AC26 assertions; the QA scope cites them.
- F9 accepted. AC81 uses two POs of `IMPORT` suppliers and adds the receive versus "Ubah Terima Fisik" race.
- F10 accepted. AC87 gives the concrete row-level `internal_batch_number`; api.md says a row is strict.
- F11 accepted. ui.md "Terima ke Gudang QC": the map from (request row, packing index) to the visible line, and the stored attempt keeps
  the visible lines.
- F12 accepted. The wireframe lot is 44 boxes of 100 and one of 70 (4.470 + 1.000 = 5.470).
- F13 accepted. api.md splits the GET rows with their own grants and fields; `GET /qc/penyerahan/lots` no longer changes (no batch on
  "Siap Diserahkan", `apps/web/src/features/qc/penyerahan/` reads the batch only in the detail and the print). The permission rows are
  inside the table.
- F14 accepted. README → SOP decisions "Number check" records the deviation from the D14 first-statement form and why no reversed
  pair exists.
- F15 accepted. I21: no row has both marks, and an insert trigger checks a marked value against the Incoming number.

Candidate lessons: F1 (a sequence helper reused on a user-editable column must filter non-numeric suffixes); F3 (a two-step swap write
must clear every column that a CHECK ties to the cleared one).
