# CODE review fe r2 — item S3b-1 RM Recommendation

- Reviewed commit: 66871abeb (delta 7b9ce02d9..66871abeb)
- Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only`; 3 slices of at most 8 files

## Slice 1

Verdict: APPROVED
Summary: [Certain] Delta slice 1 memperbaiki label cakupan horizon menjadi “item” dan mempertahankan `sku` serta `name` pada cetak rekomendasi grup. Tidak ditemukan temuan high atau medium yang terbuka.

Findings:
- Tidak ada.

Coverage: Delta slice 1; label dan validasi dialog horizon; pemilihan kolom cetak rekomendasi grup; pemetaan nama dan SKU pada laporan; assertion tes yang berubah. Dibandingkan dengan disposisi round 1 S1 F1, S2 F1, S6 F1, dan S9 F1 yang relevan pada slice ini.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Slice ini tidak memuat perubahan service, hook, kontrak approve/koreksi, idempotency, permission gating, atau invalidasi cache, sehingga bagian tersebut tidak dinilai.

## Slice 2

Verdict: REVISE  
Summary: [Certain] Panel dan service baru memakai endpoint item, mengirim versi yang diharapkan, dan membatasi aksi dengan izin kategori. Tombol “Simpan koreksi” tidak dinonaktifkan selama penghapusan berjalan, sehingga dua mutasi koreksi dapat dikirim bersamaan.

Findings:
- id: F1
  severity: medium
  rule: FS10
  path: apps/web/src/features/forecast/rm/components/recommendation-work-order-panel.tsx:151
  evidence: Tombol simpan hanya dinonaktifkan saat `busy`, tetapi status pending untuk `deleteCorrection` tidak mencakup mutasi simpan lain yang sudah dimulai. Saat simpan berjalan, tombol “Hapus koreksi” tetap aktif; kedua aksi dapat berlomba memakai `expectedVersion` yang sama, dan versi yang menang dapat menentukan hasil akhir.
  fix: Nonaktifkan semua aksi tulis saat salah satu mutasi berjalan, termasuk tombol buka konfirmasi hapus, lalu pertahankan guard saat konfirmasi.

Coverage: [Certain] Saya meninjau panel, dialog, service, hook invalidasi cache, dan tes komponen/service pada delta yang tersedia. Saya juga memeriksa kategori izin, versi untuk approve/koreksi, teks Indonesia, dan pola UI terhadap aturan frontend serta `docs/DESIGN.md`.  
Limitations: [Certain] File temuan ronde pertama dan diff penuh di luar cuplikan yang tersedia tidak dapat saya baca; file temuan ronde pertama tidak ditemukan pada kedua path yang dicoba. Saya tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Slice 3

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan tingkat tinggi atau sedang pada delta slice ini. Temuan round 1 yang tercakup sudah diperbaiki.

Findings:
- Tidak ada.

Coverage: Diff slice 3; hook Work Order dan tesnya; dialog Forecast Run dan tesnya; perubahan tes konflik catatan serta tes layanan catatan. Memeriksa invalidasi cache, tipe mutasi, pemanggilan layanan, versi request, teks UI, dan temuan round 1 yang masuk slice.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Implementasi layanan Work Order berada di luar daftar delta slice ini, sehingga tidak ditinjau.

## Dispositions

- Slice 2 F1 (medium): rejected with evidence. `recommendation-work-order-panel.tsx:63` sets `busy = approve.isPending || saveCorrection.isPending || deleteCorrection.isPending`; the "Hapus koreksi" button at `:150` has `disabled={busy}`, and the save button at `:154` has `disabled={!validQty || busy}`. The delete confirmation is a modal `Dialog` (`:158`), so no other write control is reachable while it is open. No race path exists.

Result: no high or medium finding open → APPROVED (review-loop.md step 3).
