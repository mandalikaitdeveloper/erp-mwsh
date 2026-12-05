# Item stock S7e — DESIGN review r1

Reviewed commit: ed3a79957
Reviewer: Codex CLI via Orca (dispatch ctx_920d41b9a6ac), model gpt-6-luna, effort high
Author: Claude Code (claude-opus-5-5)

```text
Verdict: REVISE
Summary: Saya meninjau S7e README, UI, data, API, flow, ADR 0027, amendment ADR 0025, dan rule catalogs yang relevan. Ditemukan satu ketidakselarasan pada strategi perubahan dokumen dan satu klaim codebase yang tidak cocok dengan implementasi ledger saat ini.

Findings:
- id: F1
  severity: medium
  rule: D12 / SOP decision 50
  path: docs/modules/warehouse/item-stock/api.md:518
  evidence: PUT disposal, cancel, and approve require , but POST receipt and condition document attachment endpoints omit it; SOP decision 50 says expected_version applies to every later write, and data.md:489 makes attachment records part of documents. Concurrent attachment upload and receipt reversal can therefore proceed without the stated document-version guard.
  fix: State explicitly whether attachments are exempt from version control; otherwise require expected_version on upload and define how it advances the document version.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/warehouse/item-stock/flow.md:645
  evidence: Flow says  and  refuse reservation changes only on HOLD; current  throws unless stock_condition is GOOD. The design proposes changing this, but its Codebase findings/SOP trace should distinguish current behavior from proposed behavior; ADR 0027 says apply REJECT/RETURN reservations while HOLD stays excluded.
  fix: Label both as proposed changes and trace the corresponding Codebase finding to the current GOOD-only guard plus the intended HOLD-only replacement.

Coverage: Checked AGENTS.md, docs/product-context.md, backend and frontend rule catalogs, S7e portions of README.md and ui.md, S7e sections of data.md, api.md, and flow.md, ADR 0027, ADR 0025 amendment, SOP rows 48–53, and targeted ledger/schema evidence. Reviewed S7e rule coverage, UI permissions and AC linkage, document lifecycle, reservations, migration strategy, and claimed ledger behavior.
Limitations: Did not inspect every source file or every claimed Codebase finding; source review was targeted to ledger and schema claims. Did not run tests, as instructed.
```

## Dispositions

- F1: accepted as a clarification. S7b keeps uploads outside the version (`reject.service.ts:397`). `api.md` → S7e Request rules now states it, and adds a row lock on every upload; a disposal upload needs `WAITING_APPROVAL` under that lock, and approve takes the same lock (`flow.md` → Disposal lifecycle). SOP decision 50 updated.
- F2: accepted. `flow.md` → S7e Ledger changes item 1 is labeled as a planned change, and README → Codebase findings → S7e has the current GOOD-only guard with path:line.

Candidate lessons: none new (both are wording gaps between current and planned behavior; L360 covers quoting the current rule).
