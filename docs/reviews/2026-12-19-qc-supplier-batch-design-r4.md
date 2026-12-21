# DESIGN review r4 — QC supplier batch

- Reviewed SHA: 5bb4f75e9
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_0297a2233aef, run run_eb8cca34a0fd

## Reply

Verdict: REVISE
Summary: [Certain] The PATCH now limits replay recovery to the audit key and uses the correct lot locks. I17 still accepts a blank batch, and step 5 still gives two statuses for a duplicate. The history model also lacks a check that its Incoming matches its lot.

Findings:
- id: F1
  severity: medium
  rule: D13, I17, BR43, L131
  path: docs/modules/qc/final-decision/data.md:44,72-74
  evidence: A stored single tab passes both equality with btrim(supplier_batch) and length >= 1. The migration misses it and the null check in ui.md:60 treats it as a batch. The shared trim at packages/shared/src/qc/incoming/incoming.schema.ts:226 rejects that value. See .agents/skills/backend-database/references/schema-design.md:64 and [PostgreSQL string functions](https://www.postgresql.org/docs/current/functions-string.html).
  fix: Reject whitespace-only values and leading or trailing whitespace consistently in I17, I13 and the migration precheck. Cover tabs and newlines alongside spaces, NULL and valid internal spaces.
- id: F2
  severity: low
  rule: E03, H05, AB18
  path: docs/modules/qc/final-decision/flow.md:93-94
  evidence: Step 5 says “A repeat answers 422” followed by “QC_SUPPLIER_BATCH_DUPLICATE (400)”. Both api.md:98-99,113 and README.md:315,336 specify 400 for the locked check and the index violation.
  fix: Remove the leftover 422. Specify 400 QC_SUPPLIER_BATCH_DUPLICATE at lots[i].supplier_batch for both paths.
- id: F3
  severity: medium
  rule: D13, S17, module-documentation checklist
  path: docs/modules/qc/final-decision/data.md:20,39-44,72-77
  evidence: The new immutable history row stores lot_id and incoming_id. Only lot_id has a declared foreign key. A valid lot of Incoming A paired with Incoming B passes the specified constraints. I14 then freezes that inconsistent attribution. The required Normalization table is absent (.agents/skills/module-documentation/SKILL.md:161). QCLot already has a unique pair at apps/api/prisma/schema.prisma:3436.
  fix: Derive the Incoming through the lot, or justify storing both IDs and reference qc_lots(id, incoming_id) with a composite foreign key. Document the determinants and actor snapshot in Normalization. If retaining both IDs, verify rejection of a mismatched pair.
- id: F4
  severity: low
  rule: BR42, I17
  path: docs/modules/qc/final-decision/data.md:44
  evidence: “The receipt and the clear step of a swap write NULL” also describes a receipt supplied with B-2412. The current receipt stores B-2412 (apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:297). BR42 preserves optional entry at receipt.
  fix: State that receipt stores the supplied trimmed batch and writes NULL only when omitted. The swap clears changed lots temporarily within the transaction.
- id: F5
  severity: low
  rule: discovery §1, §2, §5
  path: docs/modules/qc/final-decision/README.md:76-82,100,414-415
  evidence: The cited final-decision-calculation.ts:23 reads the open quantity. It does not show either decision write. incoming-lock.shared.ts:96-137 does not show the under-lock lookup at line 78. The RM flag claim lacks a code reference. The practice paragraph now cites AX 2012, but the clarification still credits D365 without a corresponding source.
  fix: Cite incoming.decision.service.ts:210-214, incoming.final-decision.service.ts:119-125 and internal/incoming-decision-posting.shared.ts:57-66 for quantity changes. Cite incoming-lock.shared.ts:78 and schema.prisma:969-1020. Align the clarification source with AX 2012 or give a D365 source.

Coverage: DESIGN round 4 at 5bb4f75e9. Reviewed df9146d59..5bb4f75e9, the three prior reviews and dispositions, and the December 19 sections of README.md, ui.md, api.md, data.md and flow.md. Checked problem, findings, W7–W9, actors, BR41–47, AC51–59, AB16–22, SOP, coverage, clarifications, Ready, open questions, screens, errors, I12–17 and migration 7. Every new AC names a screen. Every planned endpoint has a consumer. Screen data has sources and the permission matrix has no empty cells.
Round 3 F1 is resolved by step 7. F2 resolves the API, AB18 and SOP but leaves the conflict in F2 above. F3 handles plain spaces and legacy preflight but misses F1 above. F4 identifies lockIncoming and lockLots correctly. F5 qualifies lot control and identifies AX 2012 in the practice paragraph. The remaining source references are in F5 above.
Checked AGENTS.md, CLAUDE.md, product context, discovery, module-documentation, DESIGN, testing policy, both rule catalogs, applicable references and all six code, security and auth checklists. Traced incoming.route.ts, incoming.decision.route.ts, both decision services, incoming-lock, incoming-receive-correction, qc.shared.ts, incoming.schema.ts, QCLot, QCAuditEventType and QCAuditEvent. Checked incoming-detail, incoming-receive-dialog, receive-item, incoming-lot-work, incoming-count-history, permission dependencies, receipt, correction, replay, recovery, detail projection, Penyerahan and prints.
S11 covers operation and actor scope, path and line hash, second lookup under lock, and one keyed result. D12–D14 cover ordered sibling locks, expected values, closed lots, swaps and decision serialization. D09 and FD06 specify one nested read for the newest 20 changes per lot, stable ordering, timeline exclusion and no per-lot calls.
Limitations: Static review only. No plan review, edits, tests, gates, database reads or Git fetch. Migration 8 is absent at this SHA. The worktree lacks a CodeGraph index, so I used source searches. I could not verify the production snapshot, measured query counts, restricted standards or the Microsoft archive directly. I cross-checked [Oracle lot control](https://docs.oracle.com/cd/E26401_01/doc.122/e48820/T291651T427993.htm), [SAP batch maintenance](https://userapps.support.sap.com/sap/support/knowledge/en/3336822) and a [secondary AX 2012 account](https://timsaxblog.wordpress.com/2015/07/27/vendor-batch-registration-in-ax-2012/).
## Dispositions (author, 2026-12-19)

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted | I17 uses the pattern `^[^[:space:]](.*[^[:space:]])?$`: no leading or trailing space, tab, or line break; inside whitespace valid. I13 and the migration count use the same pattern; plan T4 tests the cases |
| F2 | accepted | `flow.md` step 5: 400 `QC_SUPPLIER_BATCH_DUPLICATE` at `lots[i].supplier_batch`, the same answer as the raw write |
| F3 | accepted | `qc_lot_batch_changes` drops `incoming_id`; the Incoming comes through the lot. `## Normalization` names the determinants and the actor snapshot |
| F4 | accepted | I17: the receipt stores the trimmed batch or NULL; the swap clears for a moment inside its transaction |
| F5 | accepted | Citations for the quantity writes, the lookup under the lock, and the RM model; the clarification names Dynamics AX 2012 |
