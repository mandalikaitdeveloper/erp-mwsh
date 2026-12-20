# DESIGN review r1 — QC supplier batch

- Reviewed SHA: c684b9fe9
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_de9f4846cbcd, run run_eb8cca34a0fd

## Reply

Verdict: REVISE
Summary: [Certain] The batch gate covers both decision paths, but the PATCH flow can misreport a committed retry as stale. The design also leaves corrected decisions, batch swaps, and preservation of audit history unresolved.

Findings:
- id: F1
  severity: high
  rule: S11, D14, T08
  path: docs/modules/qc/final-decision/flow.md:79-85
  evidence: Two identical requests with one key both miss step 1. The first commits A → B. The second acquires the Incoming lock and compares A with B, returning STALE_VERSION instead of the first result. Existing internal/incoming-lock.shared.ts:77-81 checks replay again after locking.
  fix: Repeat findQcReplay under the Incoming lock before any state or value check. Bind the hash to the path and lines, scope by operation and actor, and test concurrent identical and conflicting payloads.
- id: F2
  severity: high
  rule: S11, T08
  path: docs/modules/qc/final-decision/flow.md:85-89
  evidence: api.md:94-96 allows an all-unchanged request and promises replay. Zero changes produce zero events. qc.shared.ts:260-263 requires one keyed event to store the first result. For two changes, attaching the key to both events violates schema.prisma:4018.
  fix: Specify exactly one key-bearing event per accepted command and store the first result in that transaction. Define the all-unchanged case explicitly, either recording a command without false change rows or rejecting it before success. Test zero, one and multiple changed lots.
- id: F3
  severity: high
  rule: BR43, BR44, I15, I16
  path: docs/modules/qc/final-decision/data.md:42-43
  evidence: A legacy lot can have a partial DECIDED row and 400 left to decide (README.md:226). A corrected final decision also leaves a DECIDED row. Counting any such row blocks batch entry and therefore the next decision for a batchless lot. Counting only active decisions can reopen edits after reversal. Penyerahan reads the current lot batch even for historical documents (penyerahan.service.ts:241,275).
  fix: Define one open-lot predicate for the API and UI. Cover partial legacy decisions and reversed final decisions or rejections. Specify how a reopened batchless lot proceeds and how prior documents retain their decision batch. Add examples for both paths.
- id: F4
  severity: medium
  rule: D13, E03, I12
  path: docs/modules/qc/final-decision/flow.md:86-89
  evidence: Swap A and B between two open lots of one item. The final set passes step 4, but the first direct update collides with the immediate partial unique index (data.md:22,39). incoming-lock.shared.ts:124-137 treats a generic unique error as a replay race and can return STOCK_POSTING_CONFLICT.
  fix: Define swap semantics. For valid swaps, clear affected values together under lock, then apply final values in bulk. Audit only original-to-final changes. Distinguish the batch constraint from the replay constraint and test swaps and real duplicates.
- id: F5
  severity: medium
  rule: D12, D14, BR43
  path: docs/modules/qc/final-decision/api.md:89-90
  evidence: Keeping only the lot version unchanged does not guarantee an open decision remains valid. flow.md:32 says every save increments the Incoming version. incoming-lock.shared.ts:81 and incoming.count.service.ts:76 reject a stale Incoming version before evaluating the lot.
  fix: State that the batch PATCH leaves both versions unchanged, as intended by README.md:302. Cover a previously opened count and decision, including a concurrent batch removal that must trigger the batch gate.
- id: F6
  severity: high
  rule: D01, D11, S17, I14
  path: docs/modules/qc/final-decision/data.md:72-74
  evidence: The rollback drops the history table even after recorded changes. This erases the before/after history promised by I14 and BR45. The existing response parser also validates timeline event types (incoming.schema.ts:97-103). An old build does not recognize LOT_BATCH_CHANGED.
  fix: Preserve populated history and use a forward migration. Document a compatible rollback build or restrict schema removal to an unused migration. Check replay of stored results containing the new event.
- id: F7
  severity: medium
  rule: FS12, DS-M07, FQ08
  path: docs/modules/qc/final-decision/ui.md:184-197
  evidence: QC opens a decision with a batch. The warehouse clears it. The first 422 response is lost. A resend returns QC_SUPPLIER_BATCH_REQUIRED after replay checks. use.incoming-decide.ts:15-18 omits that code, so use-command-outcome.ts:246-254 keeps the command uncertain. The inherited rule blocks other writes on the page (lot-inspection/ui.md:344-351).
  fix: Specify this code as a confirmed post-replay refusal for both decision commands. Refresh the lot, keep the draft, and allow recovery after the warehouse fills the batch. Test a lost refusal and a successful replay.
- id: F8
  severity: medium
  rule: D09, S22, T09, FD06
  path: docs/modules/qc/final-decision/api.md:19
  evidence: The design returns all changes oldest first with no read bound. Every edit also adds a timeline event. incoming-read.shared.ts:89-92,245-252 loads the full timeline. incoming-lock.shared.ts:103-106 stores the full detail per command. Repeated edits to one open lot therefore grow stored history copies quadratically. The design specifies no batch read for the new relation.
  fix: Define a bounded history projection and a way to access older rows without one call per lot. Bound the added timeline data in stored replies while preserving replay. Use one nested select or one query over lot IDs and verify one versus many lots.
- id: F9
  severity: medium
  rule: FU10, DS-F04
  path: docs/modules/qc/final-decision/ui.md:85-111
  evidence: The new dialog edits a line per open lot across several items. Nine open lots already exceed the eight-field limit. docs/DESIGN.md:569-571 excludes line items from edit dialogs. The cited S2 D1 exception covers counts, corrections and decisions (lot-inspection/ui.md:63).
  fix: Use the object-page edit layout or record an approved deviation for this specific multi-lot dialog, including navigation and validation for long receipts.
- id: F10
  severity: medium
  rule: BR43, BR44, AC53, AC56, AC59
  path: docs/modules/qc/final-decision/README.md:254-260
  evidence: AC56 expects the edit dialog for a closed lot, but ui.md:43-45 hides its opener when the last lot closes. AC53 and AC59 ask QA to use disabled actions (ui.md:195-197). A generic held lot in AC59 may lack a completed count or quality HOLD (incoming-decision-rules.shared.ts:55-60).
  fix: Give AC56 an open sibling and test the all-closed hidden state separately. For AC53 and AC59 distinguish disabled controls and the warning from direct API rejection. Start AC59 with a counted, otherwise eligible quality HOLD.
- id: F11
  severity: medium
  rule: H02, S06, S22
  path: docs/modules/qc/final-decision/api.md:86-90
  evidence: A trimmed batch containing U+0000 satisfies the documented length rule. The receive field at incoming.schema.ts:226 lacks the existing refuseNulCharacter guard at lines 41-44. PostgreSQL cannot store that value. The PATCH also lacks an explicit bound for expected_supplier_batch and a pre-parse body limit.
  fix: Specify nullable, bounded, NUL-safe expected and new values using the shared QC guard. Reuse incomingBodyLimit (incoming-multipart.shared.ts:87-92). Check field errors and the 413 response.
- id: F12
  severity: medium
  rule: A04, S02
  path: docs/modules/qc/final-decision/flow.md:88-89
  evidence: Step 5 assigns the activity log to the service alongside transactional history. The controller owns logActivity after success and skips replay (incoming.controller.ts:44-46). The existing service pattern stores domain events inside the transaction.
  fix: Keep change rows, QC audit and replay storage in the transaction. Put one logActivity call in the handler after a successful first save.
- id: F13
  severity: low
  rule: I12, BR47
  path: docs/modules/qc/final-decision/api.md:88-94
  evidence: With A and null on two lots of one item, clearing A leaves two nulls. The partial index permits that. The receive validator treats two absent batches as duplicates (incoming.schema.ts:277-278). The PATCH duplicate rule does not say whether missing values count.
  fix: State the intended null policy for PATCH and explain any difference from receipt validation. Add a clearing example for two lots of one item.
- id: F14
  severity: low
  rule: module-documentation §2, §5
  path: docs/modules/qc/final-decision/ui.md:41-50
  evidence: The changed Incoming detail appears only in prose. No Elements row consumes GET /qc/incoming/:slug for batch_changes or maps Riwayat to AC55. The new history choice also lacks a read-scope SOP entry. The screen flow names only QC staff at the Incoming entry despite the warehouse action.
  fix: Add Incoming detail rows for the opener, lot batch, warning and history. Name the GET, fields, keys and ACs. Mark the warehouse entry and record the existing read scope under S05.
- id: F15
  severity: low
  rule: discovery §5, D06, H06, FU07
  path: docs/modules/qc/final-decision/README.md:71-99
  evidence: The version and column claim lacks line references (schema.prisma:3401,3419). The practice entries lack URLs and the Odoo claim has no named Odoo source. The affected list omits the timeline enum, exhaustive label map and stored-response parser (packages/shared/src/enums.ts:146-151, qc-labels.ts:127-152, incoming-stored-result.shared.ts:39-57). C11 also omits references for Penyerahan and prints.
  fix: Add verifiable sources, reusable lock and replay helpers, and affected callers. Record compatibility for responses stored before batch_changes. Cite penyerahan.service.ts:275 and prints/lot-document.ts:18.
- id: F16
  severity: low
  rule: DS-W01, DS-O05
  path: docs/modules/qc/final-decision/ui.md:100-112
  evidence: The normal edit action says Tutup even though it discards edits after confirmation. docs/DESIGN.md:694-701 reserves Batal for stopping a dialog. The existing UI rule at ui.md:39 also uses Batal when entries do not persist.
  fix: Use Batal in the normal edit footer. Keep the separate uncertain-save confirmation and the Buang/Batal discard actions.

Coverage: Reviewed c684b9fe9, DESIGN round 1, only the 2026-12-19 change in README.md, ui.md, api.md, data.md and flow.md. Checked W7–W9, actors, BR41–47, AC51–59, AB16–20, SOP, coverage, clarifications, Ready, I12–16, migrations 7–8, consumers, fields and permissions. Every new AC names a screen and the matrix has no empty cells. Read AGENTS.md, CLAUDE.md, product context, discovery, DESIGN, testing policy, both rule catalogs and the six requested checklists. Traced incoming.route.ts, incoming.final-decision.service.ts, incoming.decision.service.ts, incoming-lock.shared.ts, incoming-receive-correction.shared.ts, qc.shared.ts, incoming.schema.ts, QCLot, QCAuditEventType, QCAuditEvent, incoming-detail.tsx, incoming-receive-dialog.tsx, receive-item.tsx, incoming-lot-work.tsx and incoming-count-history.tsx. Cross-checked decision correction, stored replay, detail projection, permission dependencies, recovery hooks, Penyerahan and print consumers. S11 F1–F2, D12–D14 F3–F5, D09 F8. No per-row call is prescribed.
Limitations: Static design review only. No implementation, tests, gates or database reads. The worktree lacked a CodeGraph index, so I used read-only source searches. I could not independently verify the production copy or uncited research.
## Dispositions (author, 2026-12-19)

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted | `flow.md` steps 1–2: the key is looked up again under the Incoming lock; AB21 |
| F2 | accepted | One `INCOMING_UPDATED` event per accepted request holds the key and the first answer; a request with no change answers 422 (`api.md`, `flow.md` step 6, SOP row) |
| F3 | accepted | Open lot = `hold_qty` > 0 (I15, `isLotBatchOpen`); BR44 covers a corrected decision and an older part decision; `flow.md` notes the documents |
| F4 | accepted | Swap is valid: clear, then set, in two statements; a P2002 of the batch index maps to the 422, not a replay (`flow.md` steps 6–7, AC57) |
| F5 | accepted | Neither the lot nor the Incoming `version` changes (`api.md`, SOP row) |
| F6 | accepted | No new enum value (reuse `INCOMING_UPDATED`); migration forward-only, no table drop after a change exists (`data.md` migration 7) |
| F7 | accepted | 422 `QC_SUPPLIER_BATCH_REQUIRED` is a sure refusal on the web (`ui.md` Batch gate, plan N9) |
| F8 | accepted in part | The detail returns the 20 newest rows per lot in one nested read. No second read path: no screen needs older rows, and they stay in the table. The stored answer per command is the existing pattern of every QC write |
| F9 | accepted | DS-F04 deviation recorded (`ui.md` → Known deviations), mirroring `Terima Fisik` (DS-F03); the records task adds the `docs/DESIGN.md` row |
| F10 | accepted | AC53, AC56, AC59 rewritten: screen state and direct request apart; AC56 with an open sibling; AC59 from a counted quality HOLD |
| F11 | accepted | One field schema with `refuseNulCharacter`; `expected_supplier_batch` bounded; `incomingBodyLimit`; AB22 |
| F12 | accepted | Activity log in the handler after a first save (`flow.md` step 8, SOP row) |
| F13 | accepted | A batch cannot be emptied (BR42); lots without a batch do not count as duplicates (I12) |
| F14 | accepted | `ui.md` → "Incoming detail" Elements table; entry label of the warehouse; SOP row for the read scope (S05) |
| F15 | accepted | Line references, URLs, reusable helpers, and affected readers in `## Codebase findings` |
| F16 | accepted | Footer "Simpan" and "Batal"; "Buang perubahan?" with "Buang" and "Batal" |
