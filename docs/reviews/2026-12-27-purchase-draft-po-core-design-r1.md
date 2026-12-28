# DESIGN review r1 — purchase-draft-po-core

- Reviewed commit: 73f17f6660
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high (user 2026-12-27 changed from medium; the medium run stopped unread, L557)
- Transport: cli, `codex exec -s read-only` in a detached checkout, CODEX_HOME=~/.codex
- Date: 2026-12-27/28

## Slice pu1-d1-s1

```text
Verdict: REVISE  
Summary: The design contradicts BR3 and the recorded Q5 answer for manual lines without a WO allocation. That gap leaves a required line-level source marker unspecified.

Findings:
- id: S1-F1
  severity: medium
  rule: -
  path: docs/modules/purchase/draft-po-management/ui.md:175
  evidence: README BR3 requires a “Manual” marker on “every line without allocation.” The line table in `ui.md` specifies the marker only for “a WO line with manual quantity,” omitting fully manual lines.
  fix: Specify a “Manual” marker for every line without allocation, including fully manual lines, and retain the quantity marker for manual quantity added to a WO line.

Coverage: Read AGENTS.md from the supplied instructions; checked `docs/product-context.md` vocabulary; read the slice README and ui.md, including the required Business rules, Acceptance criteria, Clarifications, and SOP decisions sections. Checked the backend and frontend rule indexes, relevant `docs/DESIGN.md` screen patterns, and cited source references available in the slice.  
Limitations: I did not inspect every cited implementation file or the other module design files; this review was limited to the requested slice and its stated evidence. No tests, gates, or Git commands were run.
```

Disposition S1-F1: Accepted. ui.md:175 limits the marker to a WO line with manual qty; README BR3 says every line without allocation. Fix ui.md.

## Slice pu1-d1-s2

```text
Verdict: APPROVED
Summary: The API, data, and flow designs are consistent with the recorded business answers and the relevant backend and frontend rules. I found no open high or medium findings.

Findings:
- None.

Coverage: Read AGENTS.md; the product-context vocabulary; README Business rules, Acceptance criteria, Clarifications, and SOP decisions; all three slice files; both backend and frontend rule catalogs; and docs/DESIGN.md. Checked the documented status transitions, gates, bulk idempotency, history shape, constraints, migrations, and cited completeness and PO-service behavior.

Limitations: I did not run tests or gates, as requested. I did not inspect every source file named in the review context; I checked source claims needed to assess the findings above.
```

## Slice pu1-d1-s3

```text
Verdict: APPROVED  
Summary: The PU1 changes are clearly marked as planned and align across the Recommendation README, UI, and API. The purchase totals endpoint has a consuming unit panel tab, and its permission and displayed fields are specified.

Findings:
- None.

Coverage: Read AGENTS.md, the product-context vocabulary, all three slice files, the README Business rules, Acceptance criteria, Clarifications, and SOP decisions, both backend and frontend rule catalogs, and the relevant DESIGN.md message and deviation rules. Checked the PU1 changes for the purchase totals tab, endpoint, screen flow, permissions, and status labels.

Limitations: The referenced `docs/modules/purchase/draft-po-management/` files are outside this slice and were not reviewed. PU1 is marked plan pending, so its planned behavior could not be verified against implemented source.
```

## Slice pu1-d1-s4

```text
Verdict: REVISE  
Summary: The PU1 changes conflict with the still-present screen and API descriptions in the reviewed files. Those descriptions leave the target list tabs and draft form behavior ambiguous.

Findings:
- id: S4-F1
  severity: medium
  rule: -
  path: docs/modules/purchase/flow-simplify/ui.md:30-52
  evidence: Lines 30–33 say PU1 removes “Kebutuhan WO” and the legacy tabs, and makes “Buat PO” manual-only. Lines 35–52 still specify the old default tab, seven-tab wireframe, two equal “Buat PO” choices, and the candidate card on `/purchase/po`. The document says this text describes the implemented state, but does not define one unambiguous PU1 screen specification.
  fix: Mark the old list description as historical and explicitly superseded, or replace its wireframe and element rows with the PU1 list behavior.
- id: S4-F2
  severity: medium
  rule: -
  path: docs/modules/purchase/flow-simplify/ui.md:77-97
  evidence: Lines 77–79 say PU1 replaces the wizard with a single object page containing five sections and three actions. Lines 81–97 still specify a four-step wizard and saving from its summary. These are incompatible descriptions of the target draft screen.
  fix: Mark the wizard specification as superseded and retain only the PU1 object-page specification, including its sections and actions.

Coverage: Read AGENTS.md, the product-context vocabulary, the backend and frontend rule catalogs, the applicable design rules, all four slice files, and the required Business rules, Acceptance criteria, Clarifications, and SOP decisions sections of `docs/modules/purchase/draft-po-management/README.md`. Checked the linked draft-po-management API requirements and the review targets’ internal consistency.

Limitations: Did not run tests or gates, inspect Git, or modify files, as instructed. I did not independently verify every cited implementation claim in the source-code paths.
```

Disposition S4-F1: Accepted. flow-simplify/ui.md:35-52 still reads as the target list. Mark it superseded by PU1 or replace it.

Disposition S4-F2: Accepted. flow-simplify/ui.md:81-97 still specifies the wizard. Mark it superseded by the PU1 object page.



## Result

Verdict r1: REVISE (medium findings only; no high). Every accepted finding goes to the doc author in one fix batch; r2 is a delta round.
