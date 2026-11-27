# Item UI and side-panel rule — DESIGN review (delta)

- Round 1 reviewed SHA: d6bcc6e25 (`git diff 59c739160..d6bcc6e25` for DESIGN.md, design.rules.json, .agents/skills, docs/modules/item, plan 1a)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `high`; dispatch `ctx_b490e80f6523`; review worktree clean
- Verdict: **REVISE** (6 medium). All accepted; fixes in 42366f650:
  - F1: FU10, floorplans.md decision table, object-and-form.md guard text, frontend-forms §7 recipe aligned with the side-panel rule and the PO guard precedent.
  - F2: ui.md summary, screen flow, RM wireframe, element mappings, confirm texts; README AC20a, AC22, AC23 screens.
  - F3: `/item/fg/builder` stays as a redirect to `/item/fg?panel=…` (T15).
  - F4: the client never claims an unproven save: a create resend answering SKU_TAKEN keeps the uncertain outcome with "Periksa Data" (list filtered by the SKU).
  - F5: explicit assertions in T13 and T17 Verification.
  - F6: BE position row for T18.

## Round 1 reply (verbatim)

Verdict: REVISE
Summary: The DS-F04 and DS-O05 changes are mostly consistent in the canonical design files, and `docs/design.rules.json` parses as valid JSON. The item design, supporting skills, and plan retain contradictions and leave the SKU_TAKEN recovery and several verification expectations underspecified.

Findings:
- id: F1
  severity: medium
  rule: DS-F04, DS-O05, FU10
  path: .agents/skills/frontend-dev-flow/references/rules.md:115
  evidence: FU10 still directs screens to choose a "dialog or page by the dialog test" while DS-F04 now requires a side panel or page. The floorplan table also still says "Object page (or a dialog)" at `.agents/skills/frontend-design/references/floorplans.md:14`. DS-O05's new side-panel guard conflicts with `frontend-design/references/object-and-form.md:154-156` and `frontend-forms/references/server-errors-and-dialogs.md:77-79,106`, which say no screen has a guard and restrict guards to long page forms.
  fix: Update the remaining rule and recipe references to the side-panel test and side-panel guard, while retaining dialog examples only for confirmations and decisions.
- id: F2
  severity: medium
  rule: BR19, AC21a, DS-F04
  path: docs/modules/item/ui.md:3
  evidence: The opening summary and flow at lines 3 and 10-15 still describe the FG Builder as a page, RM forms as dialogs, and mass edits as dialogs. Later decisions at lines 83-86 specify side panels, URL state, and a shared mass-edit panel. The detailed RM wireframe at lines 107-116 and endpoint/AC mappings at lines 119, 145-146, and 171 still say dialog or `/item/fg/builder`; README AC20a, AC22, and AC23 also cite the removed route or RM dialog.
  fix: Reconcile the older screen flow, wireframes, element mappings, and AC screen references with the new side-panel routes and labels.
- id: F3
  severity: medium
  rule: DS-F05, plan completeness
  path: docs/plans/2026-11-27-item-fg-builder.md:37
  evidence: T15 removes `/item/fg/builder`, while existing AC20a and AC22 in `docs/modules/item/README.md:142,145` and T5's earlier visual verification at plan line 34 use that path. No redirect or legacy deep-link behavior is specified, so opening a saved `/item/fg/builder?id=...` link after T15 has no defined outcome.
  fix: Specify a redirect that maps legacy builder links to `/item/fg?panel=edit&id=...`, or document and verify an intentional migration path for existing links.
- id: F4
  severity: medium
  rule: BR14, FS01, DS-M07
  path: docs/modules/item/ui.md:89
  evidence: The design says a resend receiving `SKU_TAKEN` reloads by SKU and counts as saved when values match. The API contract only defines item lookup by `:id` and list search under the `read` permission (`docs/modules/item/api.md:7-10,82`); create requires only `write` at line 9, and no SKU lookup endpoint or read-permission behavior is specified. A write-only editor can create but cannot necessarily perform the reconciliation; an existing same-value SKU also cannot be distinguished from the first attempt without a stated identity rule.
  fix: Specify an authorized reconciliation mechanism and exact match/ownership semantics, or keep the outcome uncertain when the server cannot prove the attempted create committed.
- id: F5
  severity: medium
  rule: feature-plan verification requirements
  path: docs/plans/2026-11-27-item-fg-builder.md:35
  evidence: T13's Verification is generic UI tests plus screenshots, but the decisions at `docs/modules/item/ui.md:79-82` include non-hideable SKU, header/cell alignment, exact empty states, and clear-search labeling without explicit verification criteria. T17 lists the import file button, mode labels, and row alignment as changes, but its Verification at line 39 checks outcome handling, errors, and retry only; it does not check those listed import requirements.
  fix: Add explicit assertions or visual checks for each omitted decision in T13 and T17 Verification.
- id: F6
  severity: medium
  rule: feature-plan ownership
  path: docs/plans/2026-11-27-item-fg-builder.md:20
  evidence: The Per position table lists ARC, FE, and QA only, but new task T18 at line 40 is assigned to track `be` and owner `BE`. The BE position has no holder, task range, or hand-off in the plan, so the new backend test work has no declared owner.
  fix: Add the BE position and its holder/hand-off, or assign T18 to an explicitly listed position.

Coverage: Checked the requested DESIGN and JSON rules, relevant frontend-design/frontend-forms/frontend-ui/frontend-dev-flow references, item README/API/UI/flow docs, plan tasks T13-T19, DS-M07 and guard behavior, deep-link removal, listed Known Deviations and cited file existence. `jq empty docs/design.rules.json` passed; all checked deviation paths exist.
Limitations: Did not run tests or gates, as instructed. I did not inspect runtime behavior or the external Fiori audit artifact under `/tmp`.

## Round 2 (reviewed SHA of the r1 record commit; delta `git diff d6bcc6e25..<r2 SHA>`)

- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `high`; dispatch `ctx_d8865a7f2b36`; review worktree clean
- Verdict: **REVISE** (2 medium). F1–F5 fixed.
  - F6 (still open): the Per position table was malformed (the BE row was inserted inside the FE row). **Accepted:** both rows restored to five cells.
  - F7 (DS-F04): the plan brief and T5 still said the RM form is a dialog. **Accepted:** the brief names the side panel; T5's dialog clause is marked superseded by T15 and T16.

## Round 3 (reviewed SHA 48ed00ce1, delta `git diff 2db86b09a..48ed00ce1`)

- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `high`; dispatch `ctx_0e72ab3379fc`; review worktree clean
- Verdict: **APPROVED**, no findings. F6, F7 fixed; QA batch A additions to T13, T15, T16 consistent. Loop closed at round 3 of 5.
