# DESIGN review r2 — QC supplier batch

- Reviewed SHA: daca00714
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_f6d1b7b0ff03, run run_eb8cca34a0fd

## Reply

Verdict: REVISE
Summary: [Certain] The locked replay check, single audit event, swap sequence and forward-only history repair the main round-one failures. I accept the 20-row projection and no second history endpoint because no screen consumes older rows. I cannot close F8 because each save still copies every earlier batch event into its stored response.

Findings:
- id: F1
  severity: medium
  rule: S11, T08
  path: docs/modules/qc/final-decision/flow.md:79-83
  evidence: The second lookup fixes the concurrent retry. The design still specifies conflicts only for another body (api.md:101-103). Send the same key and body to Incoming A, then B. Both replay lookups precede lot membership checks. A body-only hash returns A for B. qc.shared.ts:235-245 compares only the supplied hash within the scope and key.
  fix: Specify a distinct PATCH operation plus actor scope. Hash the path slug and validated lines, including expected values, as incoming.final-decision.service.ts:75-81 does. Test changed paths, changed lines and separate actors.
- id: F2
  severity: medium
  rule: D12, D14, I12, discovery §1.4
  path: docs/modules/qc/final-decision/flow.md:84-89
  evidence: The prescribed lockIncomingLots accepts only requested slugs with expected_lot_version. It rejects corrected lots and compares versions (internal/incoming-lock.shared.ts:52-62). PATCH supplies no versions. Passing only changed lots misses closed siblings. Passing all siblings rejects a valid edit beside a corrected lot.
  fix: Resolve requested slugs within the Incoming. Collect all sibling IDs for affected items in bulk. Reuse qc.shared.ts:307-320 lockLots and check openness and expected values only on submitted lines. Keep every sibling in the duplicate check.
- id: F3
  severity: medium
  rule: FS12, FQ08, E01, DS-M07
  path: docs/modules/qc/final-decision/api.md:96-100
  evidence: A concurrent edit claims the requested batch on another lot. PATCH returns a duplicate 422 after replay checks, but the answer is lost. The resend gets the same field error. No distinct post-replay code is specified. ValidationError defaults to VALIDATION_ERROR (apps/api/src/lib/errors.ts:37-39). The outcome hook keeps generic 422 uncertain (apps/web/src/hooks/use-command-outcome.ts:246-256). Other writes stay blocked (lot-inspection/ui.md:344-351).
  fix: Give locked duplicate and no-change refusals dedicated codes. List them for PATCH recovery alongside the confirmed stale and closed cases. Keep generic validation uncertain. Test a lost duplicate refusal followed by an identical resend.
- id: F4
  severity: medium
  rule: E02, E03, D13, S11
  path: docs/modules/qc/final-decision/flow.md:90-96
  evidence: Step 7 names isConcurrentUniqueViolation as the audit-key discriminator. It accepts every non-AppError P2002 (qc.shared.ts:54-55). An unrelated unique failure can therefore become STOCK_POSTING_CONFLICT (incoming-lock.shared.ts:124-137). The new batch-setting statement uses raw SQL. The P2002-only helper misses raw P2010 with SQLSTATE 23505 (apps/api/src/lib/prisma-errors.ts:8-13,51-61).
  fix: Specify the raw batch constraint mapping at the bulk statement. Restrict replay recovery to the audit scope/key constraint. Propagate unrelated errors. Test both driver error shapes with the real adapter.
- id: F5
  severity: medium
  rule: D13, I15, BR44
  path: docs/modules/qc/final-decision/data.md:41
  evidence: I15 now depends entirely on qc_lots.hold_qty. A direct change from A to unused B on a row with hold_qty = 0 passes I12. I13 and I14 protect only history. No second table is needed to compare the old quantity and the changed batch.
  fix: Back I15 with a named guard on supplier_batch updates that rejects a changed value when OLD.hold_qty is zero. Test closed, reopened and open swap cases. Keep the service check for the user-facing error.
- id: F6
  severity: low
  rule: D13, I12
  path: docs/modules/qc/final-decision/data.md:21
  evidence: The change table still specifies a unique index “where supplier_batch is not null”. I12 at line 38 explicitly specifies @@unique without WHERE. These produce different migration definitions.
  fix: Describe the same ordinary compound unique index with distinct NULLs in both places.
- id: F7
  severity: low
  rule: FT08, D09, BR45
  path: docs/modules/qc/final-decision/api.md:19
  evidence: The newest 20 rows expose only from, to, changed_by and changed_at. None uniquely identifies a row. Repeated edits can reuse the same transition and actor. Equal timestamps leave the cutoff order unspecified. Existing history keys use slugs (incoming-count-history.tsx, IncomingCountHistory).
  fix: Return an immutable change slug. Use a unique tie-breaker after changed_at when limiting and ordering the rows. Key the rendered rows by slug.
- id: F8
  severity: medium
  rule: S22, D09, T09
  path: docs/modules/qc/final-decision/flow.md:92-94
  evidence: The 20-row cap bounds batch_changes and the nested read avoids N+1. Each accepted PATCH also creates INCOMING_UPDATED. incoming-read.shared.ts:89-92,245-251 reads every such event into timeline. incoming-lock.shared.ts:103-106 stores that detail for every command. Alternating A and B 1,000 times adds 500,500 copied timeline entries across the replies. Existing storage practice leaves this growth unchanged.
  fix: Keep every immutable audit event. Exclude SUPPLIER_BATCH events from the general timeline at query time, or bound their projection before saving and returning the same first response. Verify stable response size after the cap and exact replay.
- id: F9
  severity: low
  rule: BR43, AC53, AC54, DS-W01
  path: docs/modules/qc/final-decision/ui.md:195-209
  evidence: With two ready lots, the first has “Simpan & Lanjut” and “Simpan” instead of “Simpan & Transfer” (incoming-final-dialog.tsx:63-67,171-172 and lot-dialog-frame.tsx:162-166). The gate table names only the single-lot action. The new wireframe also says “Batal” unconditionally despite the retained draft rule at ui.md:39.
  fix: Cover both multi-lot actions and form submission for the selected batchless lot. Allow switching to a complete lot. Keep “Tutup” when the draft persists and “Batal” otherwise.
- id: F10
  severity: low
  rule: AC56, FU07
  path: docs/modules/qc/final-decision/README.md:282
  evidence: AC56 requires “Selesai” beside the batch. ui.md:121 requires the page badge. A completed lot uses IncomingLotStatus (incoming-lot-work.tsx:71), which renders RELEASE or ISSUE for those outcomes (incoming-lot-status.tsx:10-16 and qc-labels.ts:48-52).
  fix: Use the actual outcome labels in AC56 and the wireframe, or explicitly define a separate edit-dialog label.
- id: F11
  severity: low
  rule: module-documentation §4, L180
  path: docs/modules/qc/final-decision/ui.md:10
  evidence: The changed Mermaid label contains “QC staff; warehouse”. The module documentation rule prohibits semicolons in diagram text.
  fix: Replace the separator with a comma.
- id: F12
  severity: low
  rule: discovery §2, §5
  path: docs/modules/qc/final-decision/README.md:99-105
  evidence: The added [Odoo 19 Lot numbers guide](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/product_management/product_tracking/lots.html) describes Internal Reference as an alternative warehouse number. It does not establish the claimed optional supplier-batch attribute on a required internal lot.
  fix: Separate the Odoo comparison from the other products. Cite its editable lot and alternate internal reference only, or supply a source for the stronger claim.

Coverage: DESIGN round 2 at daca00714, delta from c684b9fe9 and all 2026-12-19 sections in README.md, ui.md, api.md, data.md and flow.md. Checked problem, W7–W9, actors, BR41–47, AC51–59, AB16–22, SOP, coverage, clarifications, Ready, open questions, screens, requests, errors, I12–16 and migration 7 replacing 7–8. All new ACs name screens. All planned endpoints have consumers. The permission matrix has no empty cells. Checked AGENTS.md, CLAUDE.md, product context, discovery, module-documentation, DESIGN, testing policy, both rule catalogs and all six review, security and auth checklists. Traced incoming.route.ts, incoming.decision.route.ts, incoming.final-decision.service.ts, incoming.decision.service.ts, incoming-lock.shared.ts, incoming-receive-correction.shared.ts, qc.shared.ts, incoming.schema.ts, QCLot, QCAuditEventType and QCAuditEvent. Checked incoming-detail.tsx, incoming-receive-dialog.tsx, receive-item.tsx, incoming-lot-work.tsx, incoming-count-history.tsx, guards, permission dependencies, correction, replay, recovery, history and print consumers.
Round-one dispositions checked individually. F1 fixes concurrent lookup but leaves hash binding implicit. F2 resolves event cardinality and no-op behavior. F3 resolves corrected and partial lots. F4 resolves swaps but leaves error discrimination open. F5 preserves both versions. F6 preserves history and enum compatibility. F7 handles the decision refusal. F8 remains open for the timeline only. F9 documents the deviation and focus behavior. F10 fixes the test setups with the badge mismatch above. F11 bounds and validates text and body. F12 moves logging to the handler. F13 prevents clearing and defines NULL handling. F14 adds detail consumers and read scope. F15 adds references with the helper and source gaps above. F16 fixes the edit footer, with a separate regression in the final-decision wireframe.
Limitations: Static review only. No plan review, tests, gates, database access or file changes. The worktree lacked a CodeGraph index, so I used read-only source searches. I used the local origin/main team record because team:whoami fetches remote refs. I could not verify the production snapshot, the full paid standards or actual database query counts.
## Dispositions (author, 2026-12-19)

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted | Scope `QC_INCOMING_SUPPLIER_BATCH` per account; the hash covers the path slug and the lines with expected values (`flow.md` step 1, `api.md`, SOP row, AB21) |
| F2 | accepted | Requested lots by slug inside the Incoming, then every lot of their items, locked by id with `lockLots`; openness and expected values only on the requested lines (`flow.md` steps 3–4) |
| F3 | accepted | New codes `QC_SUPPLIER_BATCH_DUPLICATE` and `QC_SUPPLIER_BATCH_UNCHANGED`; the four post-replay codes are sure refusals on the web (`api.md`, `ui.md` Simpan row, SOP row, plan N9) |
| F4 | accepted in part | The raw write maps the batch index for P2002 and P2010/23505 (`flow.md` step 7, plan N7). After that mapping, an application error is never a replay, so only the audit key makes one in this command. Narrowing `isConcurrentUniqueViolation` for every QC command is outside this change: it predates it and changes the other writes |
| F5 | accepted | Trigger `qc_lots_closed_batch_guard` backs I15 (`data.md`, SOP row, plan T4 migration test) |
| F6 | accepted | `data.md` change table: the same unique index without `WHERE` |
| F7 | accepted | `batch_changes[].slug`; order by `changed_at` then `id`; rows keyed by slug |
| F8 | accepted | The timeline leaves out events with `source_type` `QC_SUPPLIER_BATCH`; stored answers do not grow with batch changes (`flow.md` step 6, `api.md`, plan N10) |
| F9 | accepted | The gate covers "Simpan & Lanjut" and "Simpan", Enter, and the lot select; Keputusan Akhir keeps "Tutup" (BR21) |
| F10 | accepted | AC56 and the wireframe use the real badge ("RELEASE"); the Elements row names the `IncomingLotStatus` labels |
| F11 | accepted | Comma in the Mermaid label |
| F12 | accepted | Odoo is a separate Practice line: lot record with an optional "Internal Reference" |
