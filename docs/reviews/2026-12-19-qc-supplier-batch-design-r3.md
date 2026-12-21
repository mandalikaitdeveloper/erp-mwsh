# DESIGN review r3 — QC supplier batch

- Reviewed SHA: df9146d59
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_a3aaafa49c9f, run run_eb8cca34a0fd

## Reply

Verdict: REVISE
Summary: [Certain] The revised design resolves the main locking, retry, history projection and decision gate issues. I accept the raw batch mapping and keeping other QC commands unchanged, but I do not accept closure of round 2 F4. This PATCH still routes unrelated unique failures through replay recovery.

Findings:
- id: F1
  severity: medium
  rule: E02, E03, D13, S11
  path: docs/modules/qc/final-decision/flow.md:95-103
  evidence: Step 7 assumes the audit key is the only remaining unique constraint. The new history slug is unique (data.md:20), as is the audit slug (apps/api/prisma/schema.prisma:3996). A duplicate history slug raises P2002 outside the raw update. qc/internal/qc.shared.ts:55 accepts it. incoming/internal/incoming-lock.shared.ts:130-137 looks for a replay and returns STOCK_POSTING_CONFLICT when no keyed event exists. No stock posting occurred.
  fix: Restrict recovery for this PATCH to the audit scope and key constraint. Propagate unrelated failures. Keep the current default for other callers. Cover a history slug conflict and a genuine audit key race separately.
- id: F2
  severity: medium
  rule: E03, H05
  path: docs/modules/qc/final-decision/api.md:98-100,113
  evidence: Flow step 7 maps a database duplicate to QC_SUPPLIER_BATCH_DUPLICATE, which the API fixes at 422. The backend catalog specifies 400 for P2002 (rules/architecture.md:216 and rules/api.md:111). The locked sibling check also reads persisted data after schema validation.
  fix: Use 400 for this PATCH duplicate code on both paths. Preserve the field details and post-replay classification. Align AB18 and flow step 5. Keep ordinary request validation at 422.
- id: F3
  severity: medium
  rule: D13, I13, I16
  path: docs/modules/qc/final-decision/data.md:39-43
  evidence: I13 checks only the history table. The live column is nullable VARCHAR(100) (apps/api/prisma/schema.prisma:3401). A direct write of one space on an open lot passes I12 and I15. The null-based screen gate then sees a batch (ui.md:60). A subsequent correction must copy that invalid old value into history, which I13 rejects. The catalog requires a minimum-length check for client text (rules/data.md:294).
  fix: Add a named CHECK on qc_lots.supplier_batch allowing NULL or a nonempty trimmed value. Preserve NULL for receipts and the swap step. Check legacy rows before applying the constraint.
- id: F4
  severity: low
  rule: discovery §1, §5
  path: docs/modules/qc/final-decision/README.md:80-82
  evidence: The reuse list still recommends lockIncomingLots. Flow step 3 correctly rejects that helper because it requires expected_lot_version. The cited lines 66-120 omit both helper definitions.
  fix: Name lockLots at qc/internal/qc.shared.ts:307-320 for PATCH and lockIncoming at incoming/internal/incoming-lock.shared.ts:36-43. Reserve lockIncomingLots for the versioned decision paths.
- id: F5
  severity: low
  rule: discovery §2, §5
  path: docs/modules/qc/final-decision/README.md:99-104
  evidence: The revised comparison still names Dynamics 365. Its Microsoft link targets previous-versions/dynamicsax-2012, which BR45 identifies as AX 2012. The [Oracle Inventory guide](https://docs.oracle.com/cd/E26401_01/doc.122/e48820/T291651T427993.htm) limits the receipt requirement to items under lot control.
  fix: Qualify the comparison by lot-control settings. Attribute the reset example to AX 2012 or cite Dynamics 365 guidance that supports the claim.

Coverage: DESIGN round 3 at df9146d59. Checked the daca00714..df9146d59 delta, both earlier review records and the complete December 19 sections of README.md, ui.md, api.md, data.md and flow.md. Covered problem, W7–W9, actors, BR41–47, AC51–59, AB16–22, SOP, coverage, clarifications, Ready, open questions, I12–16 and migration 7. All planned endpoints have consumers, all new ACs name screens, screen fields have sources and the matrix has no empty cells.
Round 2 results: F1 scope and hash fixed. F2 sibling locking fixed in flow, with the stale reuse note above. F3 dedicated refusal codes fixed. F4 remains open for the PATCH-specific reason in F1. F5 closed-row trigger and F6 ordinary unique index fixed. F7 stable slug and tie-break fixed. F8 timeline exclusion fixes repeated copies. The 20-row nested read and bulk writes prescribe no per-lot query or API call. F9 multi-lot actions, Enter and retained-draft close fixed. F10 status labels and F11 Mermaid separator fixed. F12 matches the [Odoo 19 lot guide](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/product_management/product_tracking/lots.html). The separate comparison issue is F5.
Checked AGENTS.md, CLAUDE.md, product context, discovery, module-documentation, DESIGN, testing policy, both catalogs and the six backend and frontend review, security and auth checklists. Traced incoming.route.ts, incoming.decision.route.ts, both decision services, incoming-lock, incoming-receive-correction, qc.shared.ts, incoming.schema.ts, QCLot, QCAuditEventType and QCAuditEvent. Checked incoming-detail, incoming-receive-dialog, receive-item, incoming-lot-work, incoming-count-history, status labels, final and hold controls, permission dependencies, replay parsing, recovery, Penyerahan and print readers.
Limitations: Static review only. No plan review, tests, gates or database access. Migration 8 is absent from this revision. I could not verify production data, measured query counts or restricted standards. The worktree lacked a CodeGraph index. I used source reads and searches. I ran the repository team identity command before discovering that it invokes git fetch origin main (scripts/team-config.ts:152). That may have updated Git metadata. I made no working-tree edits.
## Dispositions (author, 2026-12-19)

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted (closes r2 F4) | This command settles with a replay predicate for the audit key only; other unique violations propagate; other QC commands keep their rule (`flow.md` step 7, SOP row, plan N7) |
| F2 | accepted | `QC_SUPPLIER_BATCH_DUPLICATE` is 400 on both paths; `QC_SUPPLIER_BATCH_UNCHANGED` is 400 too, as a rule on stored data (rules/api.md); field details kept; AB18 aligned |
| F3 | accepted | I17: CHECK `qc_lots_supplier_batch_check` (NULL or trimmed, 1 to 100); the migration counts breaking rows first |
| F4 | accepted | Reuse list names `lockIncoming` and `lockLots` with lines; `lockIncomingLots` stays for the versioned paths |
| F5 | accepted | Practice line qualified by lot control; "Dynamics AX 2012" for the reset example |
