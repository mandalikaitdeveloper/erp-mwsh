# CODE review r4 — PO cancel allocation unit (D9), track fe

- Reviewed commit: ca12e6c227 (delta 084c8bcc69..ca12e6c227, apps only, branch bugfix/po-cancel-allocation-unit-fe)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_e99b5f4fd5ff
- Verdict: REVISE (1 medium, on the new "Coba lagi" path). Round 3: 2 of 2 fixed
- Round: 4
- Review checkout: detached scratch checkout at ca12e6c227; `git status --short` empty before and after

## Slice R4

Verdict: REVISE  
Summary: [Certain] Kedua temuan ronde 3 sudah diperbaiki. Satu temuan medium muncul pada jalur baru “Coba lagi”. GET berhasil, tetapi dialog tetap memakai kuantitas dan batas pembatalan dari data lama.

Findings:

- id: R4-F1
  severity: medium
  rule: BR13
  path: apps/web/src/features/purchase/po/components/po-detail-page.tsx:104
  evidence: “Coba lagi” menjalankan `refetch()` dan pesan hilang saat GET berhasil. Dialog tetap memakai `view` dari saat dibuka (`cancel-dialog.tsx:76,224`) dan `expected_version` dari nilai awal form (`cancel-dialog.tsx:48–49,86`). Jika GET ulang mengembalikan versi 8 dengan sisa dan batas 4 kg, dialog yang dibuka pada versi 7 dengan 10 kg masih menawarkan pembatalan 10 kg. Pengiriman memakai versi 7 dan mendapat 409, meski GET sudah memuat versi 8.
  fix: Setelah GET ulang berhasil, perbarui data dialog dan validasi kembali isian terhadap batas terbaru sebelum mengizinkan simpan. Gunakan skenario 10 kg menjadi 4 kg untuk menguji batas dan versi payload.

Round 1 status:

- R3-F1 — fixed. `cancel-dialog.tsx:207–214` menampilkan “Gagal memuat PO.” dan “Coba lagi” saat dialog terbuka tanpa pesan konflik atau status penyimpanan tidak pasti. R4-F1 mencatat perilaku setelah GET ulang berhasil.
- R3-F2 — fixed. `po-detail-page.test.tsx:484–490` menunggu query berstatus `error` dan tombol aktif, lalu memastikan dialog yang sama dan baris 10 kg tetap tampil sebelum menekan “Muat Ulang Data”.

Coverage: Seluruh delta ronde 4 untuk `ca12e6c227`, kedua disposisi ronde 3, dan aliran data dari GET ulang ke dialog.

Limitations: Review statis memakai diff yang disediakan. Identitas commit tidak diverifikasi lewat Git. Tes, gate, dan browser tidak dijalankan. Tidak ada file yang diubah.

## Dispositions (orchestrator, ARC)

- R4-F1 (medium): accepted. No data is at risk (the server refuses version 7 with 409, and the 409 path then applies the newest detail), but the dialog must not offer a stale bound after a successful "Coba lagi". When the retry GET succeeds, apply its detail to the dialog through the same path as the 409 recovery: the newest view, `expected_version`, and the bounds; validate the inputs again before save. Test 10 kg at version 7 becoming 4 kg at version 8: the bound shows 4 kg and the payload carries version 8.
