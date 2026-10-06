# Legacy recommendation table adaptation

Reference: `/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika/app/src/components/pages/recomendation-v2/`.
Read full page controls, column definitions, Total Need/horizon flow, Needs Buy
override, monthly PO details, row selection, and supported/excluded features.

| Legacy behavior | Flamboyan adaptation |
| --- | --- |
| Material with code beneath | Single Material identity cell |
| MOQ and LT edit | Read-only, per previous user exclusion |
| Safety/Net Stock/stock+PO before needs | Backend values in matching order; physical stock remains secondary |
| Monthly Sales cards | Compact period-labelled tiles |
| Monthly Needs Buy | Compact clickable tiles with override marker, horizon surface, cumulative Net Stock warning and source tooltip |
| Total Need horizon click | Existing planning horizon mutation scoped to clicked RM; saved horizon initializes dialog |
| Two-month comparison | Secondary figure inside Total Need, supplied by backend |
| Recommendation / PO / WO | Existing backend recommendation, monthly detail dialog and Work Order flow |
| PO empty month | Existing detail can open even with zero month quantity |
| Independent engine | Master retains its prior columns and controls; no engine/formula change |
| Table preferences | Recommendation uses separate table identity from master; mode switch remounts table |
| Reports | Existing allowlisted column IDs and displayed recommendation order; filtered scope retained |

Legacy rank, unit metadata, special-paper conversions and material-to-BOM links
are unavailable in the existing list contract or route support. No invented
values or dead links. Tester/Discontinue and MOQ/LT edits remain excluded.

## Verification

- Presentation helper RED: new helper import unavailable before implementation.
- Helper GREEN: override zero, cross-year periods, horizon/stock warning and missing month pass.
- Scoped logic/report tests: 15 passed across 4 files.
- Scoped UI tests: 39 passed across 4 files.
- Web check: conventions 0 errors/warnings, architecture 9 passed, TypeScript pass.
- Web production build passed; all scoped runners exited 0.
- Manual security scan included tracked changes and untracked new files: 30 files,
  0 findings, 0 evidence errors. Workflow/parity/whitespace checks passed.
- Scoped component tests cover complete supported column sequence, no engine
  diagnostics in recommendation layout, saved horizon and single-RM mutation,
  needs override click, zero PO details and recommendation export ordering.
- Unchanged backend, contracts and unrelated frontend retain earlier full-suite
  evidence; no API/database runner for this presentation follow-up.
- Browser verification: skipped — not requested. No rendered browser, mobile
  viewport or keyboard walkthrough proof claimed. Screen tokens and shared
  table border/focus primitives reviewed statically.
- Changes remain uncommitted.
