# Review PLAN r1 — item stock S7g

Reviewed SHA: `00bd5b883` · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · Author: claude:claude-opus-5-5 (docs) or claude:sonnet workers (code)

Verdict: REVISE  
Summary: **[Certain]** Urutan contract lock T4 sebelum BE dan FE, pembagian kepemilikan file, serta jalur test yang disebut sesuai. Rencana belum memastikan dua bagian perilaku kompatibilitas dan akses pada AC174/AC176 diuji.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-12-06-item-stock-s7g-outlet-sales.md:46
  evidence: T11 memverifikasi bahwa `fg_stocks`, file JSON sales lama, dan safety stock outlet tidak berubah. Verifikasi itu tidak mencakup klausa AC176 bahwa upload lama tetap menolak kuantitas `−1` (README:837).
  fix: Tambahkan pemeriksaan bahwa upload lama menolak kuantitas `−1` ke verifikasi T11 atau T10.
- id: F2
  severity: medium
  rule: -
  path: docs/plans/2026-12-06-item-stock-s7g-outlet-sales.md:45
  evidence: Verifikasi AC174 di T8 dan T10 mencakup auth, activity log, dan pemuatan data, tetapi tidak menyebut kasus outlet yang dikelola klien integrasi harus tetap dapat diposting (README:835).
  fix: Tambahkan kasus outlet yang dikelola klien integrasi ke verifikasi route atau execute, termasuk hasil postingnya.

Coverage: Membaca instruksi repo, konteks produk, plan lengkap, dokumen modul S7f/S7g, rule catalog backend/frontend, desain, kebijakan testing, konfigurasi skrip test, dan kode outlet stock terkait. Memeriksa pemetaan BR88–BR96 dan AC164–AC176, urutan task, ownership terhadap flow §6.3, endpoint dan consumer, sumber field UI, permission matrix, serta daftar constraint migration test.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Pemeriksaan ini menilai plan dan kode yang ada pada commit yang ditinjau.

Dispositions: F1 accepted (T11 old upload −1, `713ba8510`); F2 accepted (T9 integration-managed outlet, `713ba8510`).
