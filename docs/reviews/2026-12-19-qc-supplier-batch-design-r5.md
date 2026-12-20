# DESIGN review r5 — QC supplier batch

- Reviewed SHA: 24911261e
- Reviewer: codex (Orca worker), model gpt-6.3-astra, effort high
- Author: Claude Code (claude:opus-5.5)
- Orca dispatch: ctx_bfdbb916f736, run run_eb8cca34a0fd

## Reply

Verdict: APPROVED
Summary: [Certain] No high or medium finding remains in the December 19 design at 24911261e. Round 4 fixes cover the reported cases. Two low-severity gaps remain for Unicode whitespace and older direct receipts.

Findings:
- id: F1
  severity: low
  rule: D13, I13, I17, BR43
  path: docs/modules/qc/final-decision/data.md:40,44,78-80
  evidence: The new pattern rejects ordinary spaces, tabs and line breaks. In a UTF-8 database with C collation, a stored single U+00A0 passes both the precheck and I17. The null check in ui.md:60 then sees a batch. The shared trim at packages/shared/src/qc/incoming/incoming.schema.ts:226 removes U+00A0. This affects legacy or direct database values. No affected production row was reported. See [PostgreSQL character classes](https://www.postgresql.org/docs/current/functions-matching.html#POSIX-BRACKET-EXPRESSIONS), [ECMAScript whitespace](https://tc39.es/ecma262/multipage/ecmascript-language-lexical-grammar.html#sec-white-space) and [TrimString](https://tc39.es/ecma262/multipage/text-processing.html#sec-trimstring).
  fix: Define the same explicit boundary whitespace set for the shared field, I13, I17 and migration precheck. Include U+00A0 alone, at either edge and inside a batch in the boundary cases.
- id: F2
  severity: low
  rule: BR41, BR44, AC58
  path: docs/modules/qc/final-decision/ui.md:105-106,118-119
  evidence: The new dialog says “Masuk ke Gudang QC” for the entire item. A legacy lot with stock_place DESTINATION and positive hold_qty qualifies for editing. It went directly to the destination warehouse. Both flows can share an Incoming (docs/modules/qc/lot-release/README.md:113,116,173,203). The detail already distinguishes them in apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx:16-31. That direct lot also creates no Penyerahan on final save (apps/api/src/modules/application/qc/incoming/incoming.final-decision.service.ts:65-68,112,128-131).
  fix: Show the warehouse per lot using stock_place and the existing detail labels. Omit the warehouse claim for an absent item. Specify a QC_WAREHOUSE lot with positive Total Good and a destination for AC58 in README.md:292.

Coverage: DESIGN round 5, 5bb4f75e9..24911261e, rounds 1–4 and dispositions. Checked all December 19 sections of README.md, ui.md, api.md, data.md and flow.md. This included the problem, findings, W7–W9, actors, BR41–47, AC51–59, AB16–22, SOP, coverage, clarifications, Ready, open questions, I12–17 and migration 7. Every planned endpoint has a consumer. Every new AC names a screen. The permission matrix has no empty cell. The detail supplies the screen fields, including the warehouse distinction in F2.
Round 4 F1 fixes the specified ASCII whitespace cases in both constraints and the migration check. F2 uses 400 QC_SUPPLIER_BATCH_DUPLICATE at lots[i].supplier_batch on both paths. F3 derives Incoming from lot_id and documents the actor snapshot and determinants. F4 preserves a supplied receipt batch and limits temporary clearing to the transaction. F5 cites both quantity writes, the replay lookup and RawMaterial, and aligns the attribution to Dynamics AX 2012.
Checked AGENTS.md, CLAUDE.md, product context, discovery §5, module-documentation, both rule catalogs and applicable references, DESIGN, testing policy and all six requested review, security and auth checklists. Traced incoming.route.ts, incoming.decision.route.ts, both decision services, incoming-lock, incoming-receive-correction, qc.shared.ts, incoming.schema.ts, QCLot, QCAuditEventType and QCAuditEvent. Checked incoming-detail, incoming-receive-dialog, receive-item, incoming-lot-work, incoming-count-history, lot status, final and hold controls, permission dependencies, receipt, correction, detail projection, stored replay, Penyerahan and print readers.
S11 and FS12 cover operation and actor scope, path and line hash, replay under lock, one keyed result, and confirmed refusals. D12–D14 cover Incoming then sibling locks by id, expected values, closed lots, swaps, correction and decision serialization. D09 and FD06 specify one nested read for the latest 20 changes per lot, stable ordering, timeline exclusion and no per-lot calls.
Limitations: Static design review only. No plan review, edits, Git fetch, tests, gates, database reads or browser runs. Migration 8 is absent at this SHA. The worktree has no CodeGraph index, so I used source searches. I could not verify the production snapshot, deployed collation, actual query counts, restricted standards or the Microsoft archive. I cross-checked the [Oracle guide](https://docs.oracle.com/cd/E26401_01/doc.122/e48820/T291651T427993.htm) and [SAP KBA 3336822](https://userapps.support.sap.com/sap/support/knowledge/en/3336822).
## Dispositions (author, 2026-12-19)

Verdict APPROVED. Both low findings are fixed in the next commit; the PLAN review reads that commit.

| Finding | Disposition | Change |
|---|---|---|
| F1 | accepted | I17 names the whitespace set of JavaScript `trim` (ECMAScript WhiteSpace and LineTerminator, U+00A0 included) in the CHECK pattern; I13 and the migration count use it; plan T4 tests U+00A0 alone, at an edge, and inside |
| F2 | accepted | The dialog shows the place per lot from `stock_place` with the detail labels; an absent item shows no warehouse; AC58 starts from a QC-warehouse lot with a destination and a Total Good above 0 |
