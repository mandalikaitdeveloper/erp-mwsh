# Plan review r1 — integration outlet stock

- Reviewed commit: `3bd629e4`
- Reviewer CLI: `codex exec -s read-only` (codex-cli 0.162.1)
- Model: `gpt-6-luna`
- Author: Claude Code (coordinator)

## Reviewer reply (verbatim)

Verdict: REVISE  
Ringkasan: Plan belum siap dieksekusi karena contoh query gagal membentuk snapshot yang konsisten, dan perintah pemeriksaan index memakai bentuk yang tidak cocok dengan skema PostgreSQL. Ada juga konflik urutan middleware dan ketidaksesuaian pada bukti verifikasi plan.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/plans/2026-10-16-integration-outlet-stock.md:984-997
  evidence: Spec §7.2 meminta `items` dan `last_updated_at` dibaca dari satu `RepeatableRead` transaction. Contoh plan memakai callback transaction, tetapi memanggil `tx.$queryRaw<ItemRow[]>(...)` dan `tx.$queryRaw<LastUpdatedRow[]>` secara berurutan. Pada PostgreSQL `RepeatableRead`, snapshot ditetapkan saat query pertama berjalan, tetapi plan mengambil `serverTime` dan mencari outlet/FG sebelum transaksi dimulai. Perubahan outlet atau FG di sela lookup dan transaksi dapat membuat metadata/daftar FG yang dipakai tidak sesuai snapshot stok.
  fix: Tentukan batas konsistensi secara eksplisit. Untuk kontrak saat ini, pindahkan lookup outlet dan resolusi FG ke transaksi yang sama dengan query stok; atau revisi spec agar snapshot hanya menjamin tabel stok dan jelaskan perilaku perubahan master data.
- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-integration-outlet-stock.md:1054-1082
  evidence: Route yang direncanakan memakai `requireScope` sebelum `validate`, tetapi router induk saat ini memasang `authenticateIntegration` lalu `integrationRateLimit` di `integration.routes.ts:21-23`. Akibatnya request dengan query/path tidak valid tetap melewati rate limiter sebelum scope dan validasi; ini bertentangan dengan Global Constraints plan baris 40 yang menyatakan auth → rate limit → scope → validasi, namun plan juga menyebut scope sebelum validasi seolah menjamin urutan keseluruhan. Klaim “client tanpa scope tidak dapat menebak code outlet dari beda 404/403” berlaku, tetapi urutan pemeriksaan harus dinyatakan akurat.
  fix: Samakan aturan urutan global dengan router aktual: auth → rate limit → scope → validasi → lookup outlet → lookup FG, dan tulis bahwa route-level middleware tidak dapat mengubah urutan middleware induk.
- id: F3
  severity: medium
  path: docs/superpowers/plans/2026-10-16-integration-outlet-stock.md:761-770
  evidence: Step 8 membangun `DB_URL` dari `.env.test` lalu menjalankan `psql "${DB_URL%%\?*}"`, tetapi URL Prisma pada konfigurasi Postgres dapat memakai parameter `?schema=...`; menghapus seluruh query string juga menghapus kredensial/opsi koneksi yang mungkin diperlukan. Lebih langsung, perintah mengasumsikan executable `psql` tersedia, tanpa langkah pemeriksaan atau fallback yang bisa diverifikasi.
  fix: Tentukan cara memperoleh target test DB yang tervalidasi sesuai `testing-policy.md`, lalu gunakan koneksi yang mempertahankan komponen URL yang diperlukan. Catat cara alternatif atau prasyarat eksplisit bila `psql` tidak tersedia.
- id: F4
  severity: medium
  path: docs/superpowers/plans/2026-10-16-integration-outlet-stock.md:675-685
  evidence: Dependency map mengizinkan FE mulai setelah Task 5, tetapi Task 5 hanya membuat OpenAPI dan menguji FE test sebagai RED yang diharapkan. Test parser Task 9 mengimpor `integrationApiDoc` dari file `docs/integration/openapi.v1.json`; kontrak shared pada Task 4 memang sudah ada, namun FE test Task 9 mengharapkan endpoint stok baru sebelum Task 5 mengenerate JSON. Rangkaian berurutan menyelesaikan ini, tetapi Task 5 Step 5 sengaja menjalankan FE test dan menerima kegagalan, sedangkan kebijakan bounded verification meminta hasil gagal tidak dicampur dengan bukti lulus tanpa ledger yang jelas.
  fix: Catat FE RED sebagai eksperimen TDD yang disengaja di ledger dengan scope dan hasil, atau pindahkan pemeriksaan RED itu ke awal Task 9 setelah contract commit supaya evidence tidak tampak sebagai kegagalan Task 5.
- id: F5
  severity: low
  path: docs/superpowers/plans/2026-10-16-integration-outlet-stock.md:476-525
  evidence: Potongan test OpenAPI baru memakai cast `as DataNode`, `as { additionalProperties?: boolean; ... }`, dan cast serupa untuk schema outlet. Aturan type safety melarang double assertion `as unknown as`, bukan cast tunggal; namun plan menyebut task menerapkan backend type safety dan checker convention. Cast tersebut membuat akses test tetap mungkin compile, tetapi tidak membuktikan bentuk tipe generator secara statis.
  fix: Gunakan narrowing/assertion bertipe yang sudah dipakai test OpenAPI sekitar kode ini, atau nyatakan bahwa cast tersebut hanya untuk inspeksi struktur hasil JSON generator dan pertahankan runtime assertions.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, docs/ai-development-flow.md, docs/product-context.md, spec penuh dan plan penuh; SOP backend/frontend, testing-policy, DESIGN.md, prompt-review; router/middleware integrasi, validator/sanitizer, kontrak shared katalog/scope, service stok outlet, writer adjust stok, Prisma model/index, OpenAPI generator/parser, fixture test integrasi, dan struktur file target.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak memeriksa perilaku runtime PostgreSQL atau browser; review hanya menilai contoh implementasi dan langkah verifikasi di plan.
## Disposition (coordinator, `receiving-code-review`)

- **F1 — accepted.** Task 6 Step 4 now runs the outlet lookup, the FG code resolution, the items query, and the `last_updated_at` query in one `RepeatableRead` interactive transaction. `resolveFgIds` takes `tx`. Global Constraints updated.
- **F2 — accepted (text).** Global Constraints and the route comment now state that auth and rate limit run in the parent router and that a route cannot change that order. Invalid requests still count toward the rate limit.
- **F3 — accepted.** Task 6 Step 8 replaces `psql` with a Bun script through Prisma. The command takes the explicit test `DATABASE_URL` from the Test slots table and prints `current_database()` first; a different target stops the step.
- **F4 — accepted.** Task 5 no longer runs the FE test. Task 9 Step 2 records the FE RED after the contract commit.
- **F5 — rejected.** The existing `apps/api/src/test/integration/openapi.test.ts:26`, `:38`, and `:61` already use single `as { ... }` casts on generator output, and the runtime assertions stay. This matches the surrounding test code and is not a double assertion.
