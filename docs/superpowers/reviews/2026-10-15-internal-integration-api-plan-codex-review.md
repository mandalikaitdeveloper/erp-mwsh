# Internal Integration API — Codex plan review & arbitration

Reviewer: Codex (cross-agent, read-only). Target: spec + plan @ `c2ba7984`. Verdict: **REVISE**.

Arbitration via `receiving-code-review` (Claude, 2026-10-15). Every finding was verified against code before acting.

| # | Severity | Finding (ringkas) | Verifikasi | Keputusan |
|---|---|---|---|---|
| F1 | high | Key palsu berformat valid melewati global limiter dan ditolak 401 sebelum limiter per client → tidak terbatas | Benar — `isIntegrationKeyRequest` + urutan auth → limiter | Bucket kegagalan auth per IP (`INTEGRATION_AUTH_FAIL_LIMIT`=30 / 300 s) diperiksa sebelum lookup; test 429 |
| F2 | high | Race: request A menulis ulang snapshot aktif setelah admin revoke + DEL | Benar — read DB → DEL → write cache | Generation counter global `integration:auth-gen` (pilihan user); test snapshot generasi lama → 401 |
| F3 | high | Commit terlambat dengan `updated_at` lebih awal hilang dari incremental | Benar — `@updatedAt` diisi saat statement; transaksi FG s.d. 120 s (`fg.service.ts:655`) | Replay window 5 menit + upsert idempoten (pilihan user); invarian timeout < 5 menit; test commit terlambat |
| F4 | medium | Purge trash menghapus tombstone | Benar — `fg.service.ts:512` `DELETE FROM finish_goods`, `outlet.service.ts:249` `deleteMany` | Rekonsiliasi via full sync ≤ 24 jam (dokumentasi + test). User semula menyatakan tidak ada fitur hapus; bukti code dipertahankan |
| F5 | medium | Error form non-validasi tidak tampil; `expires_at` tidak dipetakan | Benar — `handleApiFormError` mengembalikan `false` untuk 409/400 tanpa details/5xx | Error `root` via `formErrorMessage`; `mapApiKeyErrorPath`; test helper + verifikasi browser |

Tambahan dari dokumen kebutuhan Ecommerce (diberikan user saat arbitrase): scope tetap fondasi + katalog; filter `codes`/`search` ditambahkan; stok, reservasi, movement, adjustment, allowlist, dan harga jual dicatat sebagai di luar spec.

Status: semua temuan ditangani di spec §18 dan plan; menunggu persetujuan user atas revisi.
