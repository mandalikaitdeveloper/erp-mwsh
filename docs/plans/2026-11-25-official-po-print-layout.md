# Plan: Adopt the official Purchase Order print layout

Date: 2026-11-25 · Branch: `feature/official-po-print-layout` · Tier: Fast · Job: feature
Modules: [Purchase](../modules/purchase/README.md)

## Brief

- Goal: Match the layout of the supplied company Purchase Order form.
- Expected result: The existing `Cetak PDF` action opens the revised document in the print host.
- Scope: Purchase Order document layout, print data mapping, and renderer tests.

## Design

Findings: [PO Detail](../../apps/web/src/features/purchase/po/components/po-detail.tsx) calls the [renderer](../../apps/web/src/features/purchase/po/components/po-print.ts). The [PO response](../../packages/shared/src/purchase/po/po.schema.ts) lacks vendor quote, production, supplier contact, and shipment fields.
Keep the current `Cetak PDF` action and print host. Use `Untitled spreadsheet - POI.pdf` as the A4 portrait reference.
Place the deployment name beside the document title, PO number, and date.
Place the supplier and shipping blocks above the six-column product table.
Place actual payment terms and notes beside the financial summary.
Use the supplier payable for the final total. Keep third-party costs separate.
Order the signature boxes as director, COO, and purchaser. Use role labels instead of personal names.
Leave fields without a source blank. Use grayscale under `DS-P01`.
Coverage: Clear. The user confirmed the existing action and the layout reference. The PO response defines the available values.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | Renderer and tests | `apps/web/src/features/purchase/po/components/po-print.ts`, `apps/web/src/test/purchase/po/components/po-print.test.ts` | `print-report`, `frontend-testing` | `bun run --cwd apps/web test:logic src/test/purchase/po/components/po-print.test.ts` | – |
| T2 | fe | FE | Verification | Rendered document and security evidence | `pdf`, `frontend-security-review`, `frontend-verify` | Check one-page and multi-page A4 output. Run the web gate, UI suite, diff checks, and security scan. | T1 |

## Execution Context

- Plan approved: user, 2026-11-25 (Plan stop, flow §5)
- Execution mode: 1
- Transport: inline
- Main executor: Codex in this session, selected by the user on 2026-11-25
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=solo; BE=n/a; FE=solo; QA=n/a

## Record

QA report: n/a. Renderer tests and local A4 output cover this change.

- Renderer: 15 tests passed. Gate: conventions, architecture, type check, and logic passed. UI: 2,828 tests passed.
- A4 output: one-page sample fits with signatures. The 62-row sample repeats headings and keeps the closing summary together.
- Orca browser QA: verify short local and import POs with supplier and third-party charges. Check that the signatures fit on the same page.
- Orca retest: pending after commit `327648acd`. The first run verified the print host handoff with synthetic data and found a signature-only second page.
- Lessons: `L289` covers short print fixtures with both charge sections. `L038` covers executor selection.
