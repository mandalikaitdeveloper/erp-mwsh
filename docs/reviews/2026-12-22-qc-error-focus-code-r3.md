# CODE review of the QC error focus, round 3

- Reviewed commit: `a936dce1a` (delta `75d443b2b..a936dce1a`, the fixes of round 2)
- Reviewer: codex (Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run
- The user added this round after the cap of 2 (2026-12-22)

## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| F1 anonymous props type | high | Accepted, fixed: `AttachmentPreviewDialogProps` and `HostProps` (FT06). No behavior change |
| F2 the preview test mocks the service, not the hook | high | Accepted, fixed: the test mocks `useAttachmentDownload` (FQ03). The mutation check gives the same result as before |

Both findings of round 2 are closed by the reviewer. The two fixes above have no review yet.

## Reply

Verdict: REVISE
Summary: [Certain] Kedua temuan r2 sudah diperbaiki pada a936dce1a. Impor memakai alias, fokus menunggu pratinjau ditutup, dan penutupan Terima Fisik membatalkan permintaan yang tertunda. Delta masih melanggar dua aturan wajib frontend.
Findings:
- id: F1
  severity: high
  rule: FT06
  path: apps/web/src/features/qc/attachment/components/attachment-preview-dialog.tsx:22-28
  evidence: [Certain] Saat menambahkan onCloseAutoFocus untuk Terima Fisik, perubahan memperluas tipe props anonim. Host juga menambahkan open pada tipe anonim di apps/web/src/test/qc/incoming/incoming-receive-focus.test.tsx:35. FT06 mewajibkan tipe props bernama.
  fix: Deklarasikan AttachmentPreviewDialogProps dan HostProps di berkas masing-masing. Pertahankan tipe callback opsional dari DialogContent.
- id: F2
  severity: high
  rule: FQ03
  path: apps/web/src/test/qc/incoming/incoming-receive-focus.test.tsx:153
  evidence: [Certain] Saat pengguna membuka Packing List, tes baru menahan attachmentService.download dengan Promise yang tidak pernah selesai. Tes fokus ini menjalankan mutasi unduhan asli dan bergantung pada implementasi internal useAttachmentDownload. FQ03 menetapkan modul hook sebagai batas mock tes komponen.
  fix: Simulasikan status unduhan tertunda lewat useAttachmentDownload. Pertahankan dialog Radix asli dan pemeriksaan fokus sebelum serta sesudah Tutup.
Coverage: Delta 75d443b2b..a936dce1a, lima formulir, seluruh pemanggil pratinjau, Tutup, X, Escape, klik luar, Radix FocusScope, kedua tes, DS-O04 dan DS-M07.
Limitations: Tinjauan statis sesuai tugas. Penulis melaporkan 172 tes lulus, typecheck bersih, dan check:security PASS. Tes membuktikan hasil fokus, tetapi pelepasan saat Tutup juga lolos karena pratinjau tidak memakai DialogTrigger. Peramban tidak diuji dan test:ui lengkap menunggu CI.
