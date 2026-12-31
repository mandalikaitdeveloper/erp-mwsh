# DESIGN review r1 — Purchase Payment month filter

Reviewed commit: `42243c806` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: REVISE
Summary: [Certain] Dua celah desain perlu diperjelas: sinkronisasi draft rentang dan batas tahun pemilih bulan. Angka AC38–AC39 konsisten; keputusan basis tanggal dan default semua bulan tetap diterima.
Findings:

- id: F1
  severity: medium
  rule: BR29
  path: docs/modules/purchase/payment/ui.md:70
  evidence: 'Desain mempertahankan draft saat bulan dipilih, lalu Terapkan menerapkan seluruh draft. Draft saat ini mencakup due_from dan due_to (payment-filters.tsx:104). Skenario: rentang Januari aktif → buka Filter → ubah kategori → pilih November → Terapkan. Dokumen belum menentukan penghapusan rentang Januari dari draft. Rentang lama dapat dipulihkan atau membatalkan bulan baru. API bahkan mengizinkan irisan keduanya (api.md:54).'
  fix: 'Tentukan bahwa pemilihan bulan membersihkan rentang dari URL dan draft, sambil mempertahankan pilihan draft lainnya. Tambahkan AC untuk skenario tersebut.'

- id: F2
  severity: medium
  rule: DS-N04, FU04
  path: docs/modules/purchase/payment/ui.md:99
  evidence: 'API membatasi due_month dan paid_month pada tahun 2000–2100 (api.md:50), tetapi desain hanya meminta penggunaan MonthPicker. Primitive tersebut menyediakan max, tanpa min; navigasi tahun sebelumnya tidak dibatasi (month-picker.tsx:76). Pengguna dapat memilih Desember 1999, yang wajib ditolak API. Desain belum menentukan pencegahan atau penanganan pilihan tersebut.'
  fix: 'Dokumentasikan batas kedua picker dan perilaku URL di luar batas. Perluas MonthPicker dengan batas minimum yang dapat digunakan ulang; gunakan batas maksimum 2100. Tambahkan AC batas tahun.'

Coverage: [Delta design.diff; README BR25–BR29, AC37–AC43, SOP decisions, Clarifications, Ready; perbandingan BR1–BR24; ui.md; api.md; baris PRD; seluruh tujuh berkas kode yang diminta; katalog backend/frontend; docs/DESIGN.md; AGENTS.md; product-context.md.]

Limitations: [Review statis terhadap berkas yang tersedia untuk commit 42243c806. Identitas commit tidak diverifikasi melalui git. Tidak ada perubahan berkas, pengujian, gate, atau pemeriksaan browser.]

## Dispositions

- F1: accepted. A month choice discards the open filter draft and closes the panel (`ui.md`, AC44).
- F2: accepted in part. The URL parser drops a month outside 2000–2100, so no read receives it (`ui.md`, AC45). The shared
  `MonthPicker` does not get a `min`: 17 other files use or test it, and the parser already guards both the picker and a link.
