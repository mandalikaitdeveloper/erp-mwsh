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

## Ronde 2 (target `6bbb5a74`) — verdict REVISE

Codex menyatakan F2, F5 selesai dan F3 tertangani dalam batas terdokumentasi. Empat temuan baru, semuanya diverifikasi benar:

| # | Severity | Finding | Keputusan (disetujui user) |
|---|---|---|---|
| R2-F1 | high | Bucket kegagalan per IP memblokir key sah yang berbagi IP/proxy | Bucket dihapus. Registry key Redis per generasi; limiter global dilewati (sebelum block check) hanya untuk key terverifikasi milik client ACTIVE. Test: key palsu mengisi bucket IP → key sah dari IP sama tetap 200 |
| R2-F2 | high | Full sync offset + rekonsiliasi dapat menghapus record aktif | Full sync keyset by slug, `page`/`total` dihapus; rekonsiliasi hanya setelah run lengkap tanpa filter. Test: delete di antara halaman |
| R2-F3 | medium | Key client suspended tidak terbatas | Tidak dilewati limiter global → dihitung per IP. Test: key suspended → 429 saat IP terblokir |
| R2-F4 | medium | `INCR`+`EXPIRE` non-atomik → blokir permanen | Bucket dihapus; limiter global memakai Lua atomik + `SET EX`. Test: block key ber-TTL |

Tambahan dari revisi: `createKey` kini juga menaikkan generasi (tanpa itu key baru baru berlaku setelah TTL registry).

Status: ditangani di spec §6.1–§6.3, §7.1–§7.5, §19 dan plan Task 4–9; menunggu persetujuan user.

## Ronde 3 (target `1c9de288`) — verdict REVISE (batas tiga ronde tercapai)

Empat temuan R2 dinyatakan selesai. Satu temuan baru, diverifikasi benar:

| # | Severity | Finding | Keputusan (disetujui user) |
|---|---|---|---|
| R3-F1 | high | Watermark `max(updated_at) − 5 menit` setelah full sync panjang melewatkan record yang dibuat sebelum cursor; klaim spec §7.5 salah | `server_time` di setiap halaman; watermark = `server_time` halaman pertama run − 5 menit; aturan run kosong/gagal (spec §7.6). Test: full sync > 5 menit dengan insert sebelum cursor + update halaman akhir |

Status: ditangani; tidak ada ronde review lanjutan (batas `.agents/prompt-review.md`). Temuan baru selanjutnya ditangani di review implementasi.
