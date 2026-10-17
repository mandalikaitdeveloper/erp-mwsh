# Code review r5 — stock condition, track FE

- Reviewed commit: `7caee011`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0. Round 5 of 5 (cap reached).

```text
Verdict: REVISE
Ringkasan: [Certain] F15 tertutup sesuai disposition parsial; F16 tertutup untuk retry pembalikan identik. Dua temuan baru memerlukan perbaikan pada commit 7caee011.

Findings:
- id: F17
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx:138
  evidence: `fd.append("title", attachment.name)` memakai nama file tanpa membatasi panjangnya. File PDF dengan nama 121 karakter lolos pemeriksaan FE, tetapi upload ditolak karena `RequestDocumentAttachmentSchema` membatasi title menjadi 120 karakter. Kontrak §10 mengizinkan original_name hingga 255 karakter. Reject sudah tersimpan ketika lampiran gagal, lalu dialog ditutup.
  fix: Sediakan judul lampiran yang tervalidasi atau batasi judul turunan menjadi 120 karakter. Pertahankan nama file asli. Tambahkan test payload untuk nama file panjang.

- id: F18
  severity: medium
  path: apps/web/src/features/inventory/rm/stock/components/adjust-dialog.tsx:95
  evidence: Pesan menyatakan, “Koreksi bulan lalu tidak otomatis memperbarui bulan-bulan sesudahnya”. Pesan identik terdapat pada dialog FG:88. Spec §7.1 mewajibkan propagasi delta untuk adjustment. Backend aktual memakai `postStockEntries`, yang menambahkan delta pada snapshot berikutnya. Petunjuk ini dapat mendorong koreksi manual kedua dan menggandakan perubahan.
  fix: Sesuaikan pesan kedua dialog dengan propagasi adjustment. Pertahankan penjelasan tanpa propagasi hanya pada import opname.

Coverage: Membuka seluruh 49 file dalam diff, termasuk 14 file test dan evidence keamanan. Memeriksa spec penuh terbaru, kontrak §2/§3/§5/§6/§12/§13, S07/S08/S08R, Amendment A1, ledger FE 53–56, enam laporan builder, serta review r1–r4. Menerapkan kelima checklist skill. Memeriksa transport, schema shared, invalidasi cache, permission, native UI, serta bagian FE ST-12/ST-14/ST-15 secara statis. Header RM memakai BARCODE; FG memakai CODE. Bridge FE telah diganti dengan key dari hook.

Limitations: Tidak ada file yang diubah. Tidak ada test atau gate yang dijalankan. Browser, responsive, keyboard, dan permission runtime belum diverifikasi; builder menundanya ke S09. Hasil test builder tidak diverifikasi ulang. Pemeriksaan backend terbatas pada dependensi yang mendukung review FE.
```

## Disposition (coordinator)

- F17 (medium) — Accepted. Verified: `reject-dialog.tsx:138` sends the file name as `title`; the shared schema limits `title` to 120 characters.
- F18 (medium) — Accepted. Verified: both adjust dialogs keep the baseline note "Koreksi bulan lalu tidak otomatis memperbarui bulan-bulan sesudahnya", but adjust now posts through `postStockEntries`, which carries the delta to later months.
- Cap reached with two medium findings open. User decision (2026-10-17): fix with Claude Haiku 4.5 instead of AGY and run one extra Codex round (r6).
- Fix `81a3b1b7` changed the code but added no tests although its report claimed RED → GREEN; a follow-up dispatch adds the tests before r6.
