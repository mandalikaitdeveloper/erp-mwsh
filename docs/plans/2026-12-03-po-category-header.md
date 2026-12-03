# Plan: Clarify the purchase order category

Date: 2026-12-03 · Branch: `refactor/po-tabs-fiori` · Tier: Fast · Job: refactor

Module: [Purchase flow](../modules/purchase/flow-simplify/ui.md)

## Brief

Purchasing staff choose a category and follow its orders through the purchase flow. The current header presents both choices as tabs.
Place all readable category choices directly above the list. Reserve the tab row for the steps from WO needs through PO completion.

## Design

- Use the existing list report. Place the category selector under the page title. Attach stage tabs to the list panel above its filters.
- Show equally sized segments for readable categories. Mark the active choice with a check and the ERP primary color. Show the category as plain text when only one is readable.
- Let the category segments share one row on narrow screens and move secondary controls below. Keep the status row independently scrollable and the creation action reachable.
- List readable categories in the existing order. Keep one selected. Apply each change through the existing category URL patch.
- Keep the seven purchase views in flow order. Keep document search and Per PO / Per Item with the list they affect.
- Keep the existing category resolution and draft permissions for Buat PO.
- Coverage: multiple grants, one grant, WO and document views, retained status and filters, shared URLs, keyboard input, and narrow screens.

```wireframe
Pesanan Pembelian (PO) | + Buat PO @primary
Kategori PO | Fragrance · [✓ Impor] · Lokal
Kebutuhan WO · Draf · Menunggu Persetujuan · [Terbuka] · Selesai · Dibatalkan · Semua
Cari nomor PO / bahan baku… | Pilih bulan | Filter | Per PO · Per Item | Kolom
Nomor · Supplier · Tanggal PO · Status · Item · Qty pesan @table
```

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | List toolbar | `components/index.tsx`, `po-list-header.tsx`, affected list components, `po-list-page.test.tsx` | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing` | Run the existing page suite before editing. Update the interaction tests. Verify the active category, allowed choices, category patch, and single-category text. | – |
| T2 | fe | FE | Verification | Purchase flow UI spec, security evidence, this plan | `frontend-security-review`, `frontend-verify` | Record the keyboard and responsive checks. Run the frontend gate, UI tests, and security check. Hand the result to the user. | T1 |

## Execution Context

- Plan approved: user, 2026-12-03 (final desktop mockup)
- Execution mode: 1
- Transport: inline
- Main executor: Codex, current session
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: solo
- Positions: SA=solo, ARC=solo, BE=n/a, FE=solo, QA=n/a

## Record

The page already scopes WO candidates and PO lists by the active category. The header receives authorized options and an existing change handler.
The category patch changes only `category`. [PO page](../../apps/web/src/features/purchase/po/components/index.tsx)

The Fiori list report supports status-specific views. The page header shows readable categories because the selected category also applies to WO candidates and manual draft creation. [SAP list report](https://www.sap.com/design-system/fiori-design-web/v1-96/page-types/floorplans/list-report-floorplan-sap-fiori-element/) · [SAP table toolbar](https://www.sap.com/design-system/fiori-design-web/v1-84/ui-elements/table-bar)

### Verification

- Baseline page suite passed 56 tests. Four updated checks failed before implementation.
- Chrome exercised the application route with local API fixtures at 1440 × 900 and 390 × 844.
- Category clicks and keyboard navigation preserved the open stage. The narrow screen showed three 44 px targets and the selected stage.
- The desktop column menu opened from the filter row. The page had no horizontal overflow at either width.
- The frontend gate passed 10 architecture tests, type checking, and 4,266 logic tests. The conventions check reported one existing warning in integration-client.
- The UI suite passed 3,288 tests across 324 files.
- Bun version, strict parity, frontend verification greps, and the security scan passed.
- QA report: n/a for this Fast change. Browser checks used sample data.

### Mobile action alignment

The user requested right alignment for Buat PO on mobile. Keep the action beside the title and allow the title to wrap.
Chrome verified the right edge and both creation menu options at 320, 390, and 1440 px. All 56 page tests passed.
