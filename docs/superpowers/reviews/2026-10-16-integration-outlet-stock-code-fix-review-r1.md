# Code review (fix #129 + #130) r1 — integration outlet stock

- Reviewed commit: `9698a5fb` (diff `e1a67fc0..9698a5fb`)
- Reviewer CLI: `codex exec -s read-only` (codex-cli 0.163.0)
- Model: `gpt-6-luna`
- Builders: AGY (Task 13), Claude Opus (Task 14)

## Reviewer reply (verbatim)

Verdict: REVISE  
Ringkasan: [Certain] Seed baru memberi client semua scope, dan smoke test menangani path stok dengan katalog outlet kosong. Namun smoke test melewati endpoint katalog dan stok jika key milik client tanpa scope katalog, sehingga hasilnya bisa tampak sukses tanpa memeriksa path OpenAPI.

Findings:
- id: F1
  severity: medium
  path: apps/api/scripts/integration-smoke.ts:25-31
  evidence: Script mengambil outlet melalui `/catalog/outlets?take=1`; jika key tidak punya scope katalog, respons bukan 200 dan `outletCode` menjadi `undefined`. Baris 30 lalu melewati setiap path `{code}`, sementara path katalog tetap dipanggil di loop dan menghasilkan 403. Jika path katalog tidak ikut tercantum atau diubah, endpoint stok dapat terlewati tanpa membuat smoke test gagal. Script juga tidak membedakan katalog kosong dari respons gagal atau akses terlarang.
  fix: Periksa status dan bentuk respons saat mengambil katalog, lalu gagalkan smoke test untuk error selain katalog kosong. Tentukan apakah smoke test menerima key tanpa scope katalog; bila iya, pilih code outlet lewat jalur yang memiliki scope stok atau laporkan endpoint yang tidak dapat diuji sebagai kegagalan, bukan `[SKIP]`.

Coverage: Membaca instruksi repository, konteks produk, spec dan plan penuh, aturan SOP/testing/writing/design, checklist review/security/type-safety/RBAC, diff empat file, skrip smoke dan seed, OpenAPI, route terkait, README, serta komponen dokumentasi dan test yang terkait. Memeriksa perilaku seed scope, pemetaan path parameter, katalog kosong, teks dokumentasi stok, serta kesesuaian README.

Limitations: `gh issue view 129` dan `gh issue view 130` gagal karena koneksi ke GitHub tidak tersedia. Saya tidak menjalankan test atau gate sesuai instruksi. Verifikasi browser dokumentasi tidak dilakukan karena tidak ada kredensial.
## Disposition (coordinator, `receiving-code-review`)

- **F1 — accepted.** `[SKIP]` must mean only "outlet catalog returned 200 with 0 items". Any other result of the outlet lookup (non-200, or a body without `data.items`) must print a `[FAIL]` line with the HTTP status and set `failed = true`. Note: with a key that lacks the catalog scope, the catalog paths in the loop already fail with 403 and the script exits 1; the fix makes the stock path report its own failure too. Fix dispatched to the Task 14 implementer (Claude Opus).
