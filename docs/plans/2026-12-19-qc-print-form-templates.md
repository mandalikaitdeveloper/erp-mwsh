# Plan: QC prints follow the QC paper forms FRM-QC-01, FRM-QC-10, and FRM-QC-11

Date: 2026-12-19 · Branch: `feature/qc-receiving-final-decision-rh` (flow §2.0) · Tier: Fast · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md), [qc/lot-release](../modules/qc/lot-release/README.md)

## Brief

- Goal: QC uses three paper forms (FRM-QC-01 Penerimaan Barang Datang, FRM-QC-10 Serah Terima Barang QC,
  FRM-QC-11 Berita Acara). The user asked to make the ERP prints look like them (2026-12-19, "ubah tampilan aja").
- Expected result: the two Berita Acara prints follow FRM-QC-11, with the defect photos. The Penyerahan print follows
  FRM-QC-10. A new print "Penerimaan Barang Datang" follows FRM-QC-01. All three are A4 portrait.
- User decisions (2026-12-19): print FRM-QC-01 now; the third signature box of the BA is empty; keep the ERP data that
  the forms do not have (PO, Supplier, Lot, Batch, n and Ac/Re, status, watermark); print the photos in the BA; join
  "Akar Masalah" and "Kesimpulan" into one part filled from Catatan.
- Non-goals: no backend or `@erp/shared` change. The BA number format `BA-QC-XXX-YY-MM-DD-001` and a required photo stay
  for a later Standard change (open: the meaning of XXX). No company name, logo, form number, revision, or effective date
  in the print (AGENTS.md → Project: no built-in organization). Laporan Kuantitas, Laporan Kualitas, and Label QC stay.

## Design

- Renderer `apps/web/src/lib/utils/print-report.ts:308` (`PrintDocumentOptions`): add optional, additive fields only.
  `orientation` (default landscape, so the 6 callers stay), `intro` (paragraph above the table), `blocks` (titled text,
  or empty ruled lines when the text is null), `photos` (a grid of escaped `<img>` with a caption, or empty paste
  boxes), and `statement` (paragraph above the signatures). Every value stays escaped.
- BA (FRM-QC-11), `ba-hold-print.ts` and the HOLD branch of `count-report-print.ts`: title "Berita Acara Pemeriksaan
  Barang", BA number as today, intro "Pada hari …, tanggal … telah dilakukan pemeriksaan …" from `occurred_on`,
  I Data Barang (No, Nama, Kode, Jumlah ditahan), II Hasil Temuan (defect rows; count: boxes not as expected),
  III Dokumentasi, IV Tindakan Perbaikan and Tindakan Pencegahan (empty lines), "Akar Masalah dan Kesimpulan" from
  `hold.notes` (quality) or `count.note` (quantity), else empty lines. Signatures: Dibuat Oleh (Quality Control),
  Diperiksa Oleh (Kepala Unit QC), Diketahui Oleh (empty). The ERP fields stay in the identity block.
- Photos: the render reads each photo link through `incomingDecisionService.defectPhotoLink` (existing endpoint,
  `isSafeFileUrl` check) before the HTML goes to the print host. `useActionLotPrint` already takes an async render.
  The print page prints on `load`, so the images are loaded first. A count BA has no photos: two empty paste boxes.
  A failed link read stops the print with the message of `useActionLotPrint`.
- FRM-QC-10, `penyerahan-print.ts`: title "Serah Terima Barang QC", Dari "QC Incoming", Kepada = destination warehouse,
  Perihal "Release (lolos QC)", columns No, Kode Barang, Nama Produk, Ukuran (empty), Jumlah, Satuan, Keterangan
  (Lot, Batch, PO), Diterima when received, the form statement, signatures Yang Menyerahkan (QC), Yang Menerima (Divisi).
- FRM-QC-01, new `apps/web/src/features/qc/incoming/prints/arrival-print.ts`: No. Surat Jalan, Tanggal Terbit,
  Department (empty), Total Carton (sum of `packing_lines` boxes, else `total_box_count`), columns No, Jenis (empty),
  Kode, Nama, Jumlah (SJ), Keterangan (Batch), Aktual Kedatangan; signatures QC, Inventory Control Staff, FAT.
  Button "Cetak Penerimaan Barang" (outline) in the Pemeriksaan bar of the Incoming detail, after Terima Fisik,
  with the lot print keys (`useCanPrintLot`).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/features/qc/incoming/prints/ba-hold-print.ts`, `apps/web/src/features/qc/incoming/prints/count-report-print.ts`, `apps/web/src/features/qc/incoming/prints/ba-photos.ts` (new), `apps/web/src/features/qc/incoming/components/hold-ba-button.tsx`, `apps/web/src/features/qc/incoming/components/lot-documents-menu.tsx`, `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`, `apps/web/src/features/qc/penyerahan/use.penyerahan.ts`, `apps/web/src/test/lib/print-report.test.ts`, `apps/web/src/test/qc/incoming/ba-hold-print.test.ts`, `apps/web/src/test/qc/incoming/count-report-print.test.ts` | `print-report`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:logic src/test/lib/print-report.test.ts src/test/qc/incoming/ba-hold-print.test.ts src/test/qc/incoming/count-report-print.test.ts` (the new BA cases fail first); `bun run --cwd apps/web test:ui src/test/qc/incoming/lot-documents-menu.test.tsx src/test/qc/penyerahan`; `bun run --cwd apps/web typecheck` | – |
| T2 | fe | FE | ui | `apps/web/src/features/qc/penyerahan/penyerahan-print.ts`, `apps/web/src/features/qc/incoming/prints/arrival-print.ts` (new), `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-print.test.ts`, `apps/web/src/test/qc/incoming/arrival-print.test.ts` (new), `apps/web/src/test/qc/incoming/incoming-detail.test.tsx` | `print-report`, `frontend-design`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:logic src/test/qc/penyerahan/penyerahan-print.test.ts src/test/qc/incoming/arrival-print.test.ts` (new cases fail first); `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-detail.test.tsx` (the button case fails first); `bun run --cwd apps/web typecheck`; then `frontend-verify` and the Fast security check | T1 |
| T3 | docs | ARC | docs | `docs/modules/qc/final-decision/ui.md` (section Prints), `docs/modules/qc/lot-release/ui.md` (Penyerahan print row), this plan | `module-documentation` | `grep -n -e "FRM-QC" -e "Penerimaan Barang" docs/modules/qc/final-decision/ui.md docs/modules/qc/lot-release/ui.md` shows the rows; hand-off to the user (end stop) | T2 |

## Execution Context

- Plan approved: user, 2026-12-19 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:opus-5.5 | a105583ec → bc5465e6c | `bun run --cwd apps/web test:logic src/test/lib/print-report.test.ts src/test/qc/incoming/ba-hold-print.test.ts src/test/qc/incoming/count-report-print.test.ts src/test/qc/incoming/use.ba-hold-print.test.tsx` (new cases failed first: 3, 9, import error), then `test:ui src/test/qc`, `typecheck` | 0 | 951 logic, 918 UI passed. Deviation: the photo loader is the hook `apps/web/src/features/qc/incoming/use.ba-hold-print.ts`, not `prints/ba-photos.ts` (a hook does not belong in `prints/`, L191) |
| build | T2 | claude:opus-5.5 | bc5465e6c → e4483a665 | `test:logic src/test/qc/penyerahan/penyerahan-print.test.ts src/test/qc/incoming/arrival-print.test.ts` (failed first), `test:ui src/test/qc/incoming/incoming-detail.test.tsx` (button case failed first), `typecheck` | 0 | 73 logic files, 43 UI files of `src/test/qc` passed. Button in its own file `arrival-print-button.tsx` |
| fix | FD05 | claude:opus-5.5 | → ae5c1e508 | `fetchQuery` → `query` in `use.ba-hold-print.ts` | 0 | found by the `frontend-verify` 6d rule before the greps ran |
| security | T1, T2 | claude:opus-5.5 | → 1cb594640 | `bun run check:security -- --base 3a20e5205 --head HEAD` | 0 | `docs/reviews/2026-12-19-qc-print-form-templates-fe-security.md`: finding 1 (HTTP N+1 of the photo links, medium), user accepted the risk at the stop 2026-12-19; `security-quality: PASS` twice |
| docs | T3 | claude:opus-5.5 | → 3d588ece3 | only the hunks of this plan staged (L574) | 0 | `final-decision/ui.md` Prints, `lot-release/ui.md` Elements |
| verify | all | claude:opus-5.5 | 3d588ece3 | `bun run --cwd apps/web check`; `test:logic`; `test:ui`; `verify-greps.ts` | 0 | check 0 error, 3 warn (F003 `incoming-detail.tsx` 418 lines; it was 415 before this plan); logic 519 files, 5127 tests; UI 387 files, 4626 tests; greps no hit |
| self-review FE | T1, T2 | claude:opus-5.5 | 3d588ece3 | `frontend-security-review` checklist on the diff | – | see the evidence file; no other finding |
| hand-off | T3 | claude:opus-5.5 | 3d588ece3 | – | – | end stop to the user, nothing pushed |

## Record

Fast verify on `3d588ece3` (commands of `frontend-verify`):
- contract: skipped, `packages/shared` unchanged.
- check: exit 0, 0 error, 3 warn (F003 on `incoming-detail.tsx`, pre-existing over 400 lines on this branch).
- test:logic: 519 files, 5127 tests passed. A first full run during the work reported 5 failed files with 0 failed tests while
  another session committed to this branch (`3040ec717`, `011871417`); the next three runs passed.
- test:ui: 387 files, 4626 tests passed.
- build: skipped, no route, config, or dependency change. Route tree: unchanged.
- greps 6a–6i: no hit. check:security: PASS. check:audit: skipped, no dependency change.
- browser: not run (not requested). The print layout needs a visual check on paper by the user.

QA report: n/a — Fast tier, print layout only

Lessons: L574 (stage only your own hunks in a shared worktree)
