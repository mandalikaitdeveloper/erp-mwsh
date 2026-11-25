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
Place the configured company name, address, phone, and email beside the document title, PO number, and date.
Place the supplier and shipping blocks above the six-column product table.
Place actual payment terms and notes beside the financial summary.
Use the supplier payable for the final total. Keep third-party costs separate.
Order the signature boxes as director, COO, and purchaser. Use role labels instead of personal names.
Leave fields without a source blank. Apply the blue palette from the user-confirmed Orca preview to the PO document.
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

QA report: n/a for Fast tier. The Orca black-box results are below.

- Final renderer `1e51817f8`: 15 print tests, 10 architecture tests, 3,870 logic tests, and 2,828 UI tests passed. Type check passed.
- Conventions: 0 errors and 2 existing warnings. Parity: 0 errors and 0 warnings. The Bun pin and diff checks passed.
- Security: PASS. See the [security evidence](../reviews/2026-11-25-official-po-print-layout-fe-security.md).
- Orca QA environment: actual Vite ERP frontend with `styles.css`, a read-only account, local API, and a disposable database.
- Local PO: PASS. One A4 page contains the Rp555 supplier payable, third-party charges, and all three signatures.
- Import PO: PASS. One A4 page contains the USD 555 payable, Rp8,880,000 equivalent, and all three signatures.
- Long PO: PASS. All 62 product rows appear across three pages with repeated headers. Page four contains the totals and signatures together.
- Evidence: `LOCAL-1e51817f8.pdf`, `IMPORT-1e51817f8.pdf`, `LONG-1e51817f8.pdf`, and styled screenshots under `.design-board/qa/official-po-print-layout/`.
- Orca exported the delivered print document. The QA host intercepted the native print dialog, which remains unverified.
- Visual comparison with the company reference: FAIL. The company contact block, column widths, and signature proportions differ. The short print has no reserved product rows. The charge detail tables have no corresponding sections in the reference. Keep the branch at the end stop until the visual differences are resolved.
- Color correction: the template now uses the palette from the confirmed Orca preview. A generated A4 PDF contains both blue fills. The other visual differences remain open.
- Letterhead correction: the public deployment values supply the printed company name and contact lines. Set the values in `apps/web/.env.example` for each target deployment.
- Lessons: `L289` covers short print fixtures with both charge sections. `L038` covers executor selection.
