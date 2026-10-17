# Spec review r1 — integration outlet stock

- Reviewed commit: `3a1ee613`
- Reviewer CLI: `codex exec -s read-only` (codex-cli 0.162.1)
- Model: `gpt-6-luna`
- Author: Claude Code (coordinator)

## Reviewer reply (verbatim)

Verdict: REVISE  
Ringkasan: Spec punya kontradiksi yang mengubah hasil paging saat `fg_codes` dipakai. Batas daftar dan pesan validasi juga belum cukup jelas untuk memenuhi kontrak “setiap FG yang diminta selalu muncul”.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/specs/2026-10-16-integration-outlet-stock-design.md:130-131, 175-176
  evidence: §6.3 menyatakan bahwa setiap FG dalam `fg_codes` muncul. Namun, §7.2 menerapkan `f.slug > cursor.slug` untuk query tanpa filter maupun dengan filter. Contoh: `fg_codes=A,B`, `take=1`, dan slug A lebih besar dari slug B. Halaman pertama mengembalikan B; halaman berikutnya memakai cursor B dan mengecualikan A, sehingga hasil akhir tidak memuat semua code yang diminta.
  fix: Tetapkan satu perilaku: larang `cursor` saat `fg_codes` ada dan kembalikan seluruh hasil filter dalam satu respons, atau definisikan paging yang menjamin seluruh FG filter dapat dikembalikan tanpa terlewat. Selaraskan schema, aturan data, query, tes, dan acceptance criteria.

- id: F2
  severity: medium
  path: docs/superpowers/specs/2026-10-16-integration-outlet-stock-design.md:87, 142, 156
  evidence: `fg_codes` mengikuti batas `codes` katalog, termasuk total maksimal 1900 karakter, tetapi spec tidak membatasi panjang `code` outlet. Di repo, sanitizer global menolak query parameter di atas 2000 karakter dan menghasilkan 400. Dengan 100 code masing-masing 100 karakter, daftar koma dapat mencapai 10.099 karakter dan menghasilkan 400 sebelum validasi 422; error ini tidak tercantum untuk `fg_codes` di §6.4. Spec dasar membatasi `codes` hingga 1900 karakter untuk mencegah hasil sanitizer tersebut.
  fix: Tentukan batas panjang total `fg_codes` yang kompatibel dengan sanitizer, jelaskan pengaruh trim dan pemisah, lalu tambahkan kasus batas 1900/1901 dan 2000/2001 karakter ke kontrak serta tes.

- id: F3
  severity: medium
  path: docs/superpowers/specs/2026-10-16-integration-outlet-stock-design.md:142, 170
  evidence: Spec mewajibkan 422 untuk code FG yang tidak dikenal, tetapi contoh `details` menetapkan `path: ["fg_codes"]` dan pesan `"FG code tidak dikenal: FG-999, FG-998"`. Tidak dijelaskan apakah daftar code yang hilang mempertahankan urutan input atau mengikuti urutan query database. Builder juga menerima hasil `findMany` tanpa urutan terjamin, sehingga implementasi dapat menghasilkan pesan berbeda untuk input sama.
  fix: Tetapkan bahwa error menggemakan code yang hilang dalam urutan input, atau nyatakan urutan lain secara eksplisit. Sertakan perilaku trim, pemisahan, dan duplikasi dalam contoh kontrak error.

Coverage: `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/ai-development-flow.md`, `docs/product-context.md`, `docs/conventions/sop-design-rules.md`, `docs/conventions/frontend-sop-design-rules.md`, `docs/conventions/testing-policy.md`, `docs/DESIGN.md`, `.agents/prompt-review.md`, checklist skill backend/frontend code review, security review, type safety, dan RBAC; spec penuh; spec dasar Integration API; kode terkait router dan katalog integrasi, helper cursor/katalog, query stok outlet dan stok FG, middleware scope/auth, kontrak shared, parser dan halaman dokumentasi FE, serta dokumentasi Integration API.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. CodeGraph tidak tersedia di workspace; pemeriksaan kode dilakukan lewat file sumber langsung. Commit SHA teridentifikasi, tetapi workspace yang tersedia adalah checkout aktif; status/isi kode tidak diverifikasi sebagai snapshot commit tersebut.
## Disposition (coordinator, `receiving-code-review`)

- **F1 — rejected.** Spec §6.3 sets the order to `fg_slug` ascending, and the keyset is `fg_slug > cursor.slug` on the same column. In the scenario (slug A > slug B, `take=1`), page 1 returns B and page 2 returns A, because A > B. No item is lost. Spec §6.3 now states this rule for both modes, and §8 adds a paging test with `fg_codes=Z,A`, `take=1`.
- **F2 — partly accepted.** Spec §6.1 already limits `fg_codes` to 1900 characters in total, and §6.4 already lists 400 `INVALID_INPUT`. So the 10,099-character case cannot pass the schema. Accepted part: §8 adds the 1900 (pass) / 1901 (reject) boundary test and the trim rule.
- **F3 — accepted.** §6.4 now sets the order of the codes in the message to the input order (after trim), separated by `", "`, with all missing codes.
