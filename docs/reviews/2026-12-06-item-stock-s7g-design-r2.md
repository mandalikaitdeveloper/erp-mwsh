# Review DESIGN r2 — item stock S7g

Reviewed SHA: `713ba8510` (delta `00bd5b883..713ba8510`) · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · Author: claude:claude-opus-5-5 (docs) or claude:sonnet workers (code)

Verdict: REVISE  
Summary: [Certain] Kedua temuan r1 sudah diperbaiki: file berisi hanya QTY 0 kini ditolak, dan CHECK membatasi seluruh metadata pembatalan. [Certain] Perbaikan menambahkan A43 setelah Ready S7g, tetapi catatan Ready tetap hanya menerima A38–A42.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/warehouse/item-stock/README.md:1337
  evidence: A43 menetapkan perilaku bisnis baru: execute menolak file yang semua QTY-nya 0. Namun Ready S7g di baris 1507 menyatakan pengguna menerima A38–A42 saja, dan menghitung lima asumsi. A43 ditambahkan setelah review r1, tanpa mencatat persetujuan atau memperbarui keputusan Ready.
  fix: Minta persetujuan pengguna atas A43 dan catat hasilnya di Ready S7g, atau tandai A43 sebagai keputusan terbuka sebelum desain dianggap Ready.

Coverage: Memeriksa delta dokumen S7g, dua temuan r1, contoh AC164–AC176, alur execute dan cancel, CHECK status, guard indeks unik BR92, batas transaksi 10.000 baris, serta bagian BR81 dan Follow-up 8.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. S7g masih berupa desain; implementasi dan migrasi S7g tidak tersedia untuk diverifikasi.

Dispositions: F1 accepted: the user approved A43 at the start bundle (plan ledger, `7df970d8f`).
