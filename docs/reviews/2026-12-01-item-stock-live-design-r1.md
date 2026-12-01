# DESIGN review r1 — item stock live balance

Reviewed SHA: 2c16a5c65 · Reviewer: codex:gpt-6-luna, effort high (Orca worker, run run_dae98b8b234d, dispatch ctx_f42862e2183f, detached review worktree) · Author: claude:opus-5-5 · Round: 1
Review worktree `git status --short` before and after: clean.

Verdict: REVISE
Summary: [Certain] Dokumen mencakup perubahan utama, tetapi pembacaan Ringkasan tidak menjamin konsistensi lintas tiga statement saat posting berlangsung. Beberapa kriteria acceptance juga tidak deterministik atau tidak menyebut layar.

Findings:
- id: F1
  severity: high
  rule: D12–D14 / BR7
  path: docs/modules/warehouse/item-stock-live/flow.md:45-62
  evidence: Ringkasan menjalankan opening, movement, lalu closing dalam tiga statement; flow tidak menetapkan snapshot atau isolasi transaksi untuk ketiganya. Saat posting IN 5 commit setelah query opening, query movement dapat memasukkan IN 5 dan query closing membaca live +5, sementara opening berasal sebelum posting; hasil campuran dapat melanggar rumus dan memicu 500.
  fix: Jalankan kalkulasi Ringkasan pada snapshot database yang sama, atau definisikan satu query konsisten untuk opening, mutasi, dan closing; spesifikasikan isolasi di flow.
  disposition: accepted. flow.md → Reads: every multi-statement read (Ringkasan, its reports, Kartu Stok) runs in one read-only `REPEATABLE READ` transaction, so all statements see one snapshot. Data rules 2 then holds inside the snapshot.
- id: F2
  severity: medium
  rule: BR4 / AC5
  path: docs/modules/warehouse/item-stock-live/README.md:125-126
  evidence: AC5 menyebut adjust pada 2026-12-01 10:00 dan waktu gerakan "adalah waktu posting", tetapi tidak memberi toleransi timestamp(3) atau cara mengendalikan jam database. Flow/data menyatakan created_at berasal dari clock_timestamp() DB, sehingga assertion service test tidak deterministik sebagaimana ditulis.
  fix: Nyatakan assertion dalam toleransi yang layak atau gunakan waktu database yang dibaca pada transaksi sebagai pembanding.
  disposition: accepted. AC5 now bounds `created_at` by the database time read before and after the request.
- id: F3
  severity: low
  rule: AC coverage
  path: docs/modules/warehouse/item-stock-live/README.md:128, 133-134, 138
  evidence: AC4, AC12, AC13, dan AC17 memakai Screen "-", walau instruksi design mensyaratkan setiap AC memiliki screen.
  fix: Ganti "-" dengan N/A (migration) atau N/A (API contract).
  disposition: accepted. The Screen cells name `N/A (API contract)`, `N/A (migration)`, and `N/A (old stock tests)`.

Coverage: Membaca AGENTS.md, CLAUDE.md, docs/product-context.md, enam dokumen target (README, ui, data, api, flow, ADR 0023), bagian terkait dokumen parent, katalog backend/frontend, DESIGN.md, serta sumber ledger, migration S7a, schema, route/read/service, kontrak shared, komponen stok, picker, filter item, dan sidebar yang disebut target. Memeriksa BR/AC dan contoh angka, migrasi, history read, lock order, biaya baca, kompatibilitas, idempotensi, race, N+1, data UI/API, matriks izin, SOP decisions, dan konflik delta-parent.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review menilai desain dan dokumen; perilaku implementasi masa depan belum dapat diverifikasi.

Candidate lessons: F1 — a read that combines several statements over a table that writers change needs one snapshot. Check L-index before writing.
