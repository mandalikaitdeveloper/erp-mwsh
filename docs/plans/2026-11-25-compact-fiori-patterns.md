# Plan: Compact Fiori dashboard guidance for ERP

Date: 2026-11-25 · Branch: `docs/compact-fiori-patterns` · Tier: Fast · Job: docs

## Brief

Give dashboard designers the relevant Fiori decisions through the existing ERP screen design skill.
Use the supplied Fiori v1.154 collection as editorial input. Keep the resulting guidance portable.

## Design

Use the ERP floorplan guide to distinguish a role dashboard from a module list with summary metrics.
Map shared topics such as action placement, forms, and message channels to their existing ERP references.
Add one optional dashboard reference for choices the existing guidance leaves open.
Select the card type from the user's question. Preserve the metric scope when navigating to the underlying records.
For example, a pending count opens the same filtered list. A failed request shows a local error. A successful empty count shows zero.
Choose chart text, units, comparison periods, and reading order that preserve meaning on a narrow screen.
Use ERP components, tokens, permissions, and design records throughout.
Coverage: Overview Page and relevant card guidance from the supplied collection, adapted to the ERP dashboard and module summaries.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | FE | skill | `.agents/skills/frontend-design/SKILL.md`, `.agents/skills/frontend-design/references/dashboard.md` | skill-creator | Validate the skill and relative links. Check a role dashboard and a Safety Stock summary against the existing floorplan rules. Hand off for DESIGN review. | – |
| T2 | docs | FE | skill | `.agents/skills/frontend-design/SKILL.md`, `.agents/skills/frontend-design/references/floorplans.md` | skill-creator | Compare all six screen types with SAP guidance, ERP rules, and purchase examples. Validate local references and skill metadata. | T1 |

## Execution Context

- Plan approved: user, 2026-11-25
- Execution mode: 1 after approval
- Transport: inline
- Main executor: Codex, current session
- Code reviewer: AGY CLI, gemini-3.8-flash-high, high (DESIGN review)
- Review cap: 2
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=solo; QA=n/a

## Record

Skill validation passed. Relative reference targets exist. The ERP board renderer generated the receiving example.
The overview example mixes counts and a work list. The Safety Stock example keeps metrics inside its module.

QA report: n/a — skill documentation only.

### Page context extension

The user requested research and implementation for the other ERP screen types.
The SAP floorplan guidance distinguishes entering a known identifier from managing an open object.
The earlier first-match decision table tested generic object handling before identifier entry.
PurchaseApprovalFilterBar demonstrates a searchable approval view. PurchaseOrderDetailSummary presents the total with its currency.
The floorplan reference now covers these decisions, queue evidence, wizard corrections, and repeated identifier entry.
