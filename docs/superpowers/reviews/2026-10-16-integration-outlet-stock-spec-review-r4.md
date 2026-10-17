# Spec review r4 — integration outlet stock

- Reviewed commit: `4dc19bb4`
- Reviewer CLI: `codex exec -s read-only` (codex-cli 0.162.1)
- Model: `gpt-6-luna`
- Author: Claude Code (coordinator)

## Reviewer reply (verbatim)

Verdict: REVISE  
Ringkasan: **[Certain]** Arti `updated_at` dan `last_updated_at` belum selaras dengan perubahan stok yang dijanjikan. Baris stok terpilih mengikuti bulan, tetapi timestamp-nya mengikuti waktu tulis baris; koreksi pada bulan lama dapat mengubah stok hasil query tanpa memperbarui timestamp yang dikirim.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-16-integration-outlet-stock-design.md:116-117, 126, 193
  evidence: §6.2 menyebut `updated_at` sebagai waktu ERP terakhir mengubah data stok FG dan `last_updated_at` sebagai waktu perubahan stok terakhir. Namun §6.3 memilih baris berdasarkan `period_month` terbesar yang tidak melewati P, sedangkan model `FGStock` memakai `updated_at @updatedAt` (apps/api/prisma/schema.prisma:892). Skenario: baris Januari dipilih; adjust Februari membuat baris Februari; lalu koreksi Januari mengubah baris Januari, tetapi Februari tetap dipilih. Kuantitas as-of tidak berubah, sementara timestamp perubahan nyata tidak tercermin. Jika baris yang dikoreksi adalah baris terpilih, kuantitas berubah dan timestamp baris ikut berubah; kontrak juga perlu menjelaskan batas ini untuk consumer yang memakai timestamp guna menilai umur data.  
  fix: Tetapkan apakah timestamp menandai perubahan baris terpilih atau setiap perubahan yang dapat memengaruhi stok as-of. Selaraskan definisi, query `last_updated_at`, dokumentasi umur data, dan pengujian koreksi bulan lama.

Coverage: Instruksi `AGENTS.md`, `CLAUDE.md`, `docs/ai-development-flow.md`, `docs/product-context.md`; SOP backend/frontend, testing policy, `docs/DESIGN.md`; disposisi review r1–r3; spec penuh dan spec dasar Integration API; query stok outlet dan FG, jalur adjust/import, model `FGStock`, middleware sanitizer/scope/auth, kontrak shared katalog/scope, helper cursor, OpenAPI, dokumentasi integrasi, parser dan tampilan dokumentasi FE. Tidak menjalankan test atau gate.

Limitations: Implementasi endpoint belum tersedia, sehingga query baru, kontrak runtime, security gate, dan verifikasi browser belum dapat diperiksa. Checkout memuat commit yang ditargetkan, tetapi isi kode relevan dinilai dari workspace aktif.
## Disposition (coordinator, `receiving-code-review`)

- **F1 — accepted (definition fix).** The timestamps mark the selected as-of row only. This matches A11: a correction to an older month does not change the current `qty`, so it does not change the timestamps either. Spec §6.2 now defines `items[].updated_at` and `last_updated_at` as the `fg_stocks.updated_at` of the as-of rows that set the current qty. Spec §8 adds a test: a correction to an older month, when a newer month has a row, changes none of `qty`, `updated_at`, `last_updated_at`.
