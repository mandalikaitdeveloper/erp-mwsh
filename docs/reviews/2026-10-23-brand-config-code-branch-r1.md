# CODE review r1 — brand config (branch feature/brand-config)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `93a4866f` (base `d6fe1b11`). Diff: `/tmp/brand-config/review-93a4866f.diff`.

Verdict: REVISE
Summary: [Certain] `93a4866f` memiliki satu temuan medium pada cache build dan satu temuan low pada bukti security. Escaping brand, fallback `ERP/E`, dan konsistensi FS05 sesuai plan.

Findings:
- id: F1
  severity: medium
  rule: "-"
  path: apps/web/src/lib/brand.ts:23
  evidence: Brand dibaca saat build. README mengarahkan konfigurasi melalui `.env`, tetapi `.gitignore:11` mengabaikannya dan `turbo.json:8` tidak mendaftarkan input `.env`. Skenario: build dari root dengan brand A, ubah hanya `.env` menjadi brand B, lalu ulangi `bun run build`; Turbo dapat memulihkan bundle brand A. Turborepo tidak membaca `.env` untuk hashing otomatis; file harus masuk input. [Dokumentasi resmi](https://turborepo.dev/docs/crafting-your-repository/using-environment-variables#handling-env-files).
  fix: Tambahkan input `["$TURBO_DEFAULT$", ".env*"]` pada task build web. Verifikasi perubahan brand melalui `.env` membatalkan cache dan menghasilkan brand baru pada shell serta print.

- id: F2
  severity: low
  rule: "-"
  path: docs/reviews/2026-10-23-brand-config-fe-security.md:9
  evidence: Bagian `Checked` tidak mencantumkan tiga integrity classes dan seluruh baris OWASP. `owasp.md` mewajibkan setiap security review melaporkannya. Bagian `Re-review` juga menyebut “check:security output below”, tetapi tidak menyertakan output tersebut.
  fix: Lengkapi coverage OWASP, termasuk alasan n/a. Cantumkan baris hasil `check:security` sesuai checklist evidence.

Coverage: Seluruh 31 file dalam diff dibaca lengkap, termasuk sembilan file tes, plan, ADR 0004, index ADR, FS05 allowlist, env template/typing, README, dan security evidence. AGENTS.md, CLAUDE.md, Product Identity, katalog frontend, DESIGN.md, testing policy, serta kedua checklist review diperiksa.

- T1–T5: fallback, trim, initial, objek frozen, pemakaian brand, placeholder netral, dan dokumentasi diperiksa.
- FS03: seluruh interpolasi brand pada empat builder HTML memakai escape; komponen JSX memakai escaping React. Tes memakai `Brand <Uji> & Co`.
- FS05: dua env brand merupakan nilai publik; nama konsisten pada kode, typing, template, README, dan allowlist.
- SSR/hydration: pembacaan module-level bersifat statis, tanpa browser global atau state request. Tidak ditemukan masalah baru dari kode; produksi belum dijalankan.
- Hard-coded brand: tidak ditemukan `Mandalika` atau literal branding `ERP SYSTEM` yang ditargetkan plan. Sisa deployment berada pada komentar dan storage key yang dikecualikan. `Premium ERP System` merupakan deskripsi produk.
- Tes baru memeriksa perilaku fallback/normalisasi; tes print memeriksa output dan escaping. Perubahan presentasi tidak membutuhkan tes baru menurut testing policy.

Coverage (owasp.md):
- Idempotency: n/a — tidak ada perubahan API call atau mutation.
- Race conditions: n/a — tidak ada perubahan write atau state bisnis.
- N+1: n/a — tidak ada perubahan query/API call.
- A01 Access control / API1 / API5 / API7: n/a — akses, scope, redirect, dan outbound call tidak berubah; tenant isolation n/a, S09.
- A02 Misconfiguration / API8: not found — env baru publik; transport tidak berubah. F1 merupakan cacat konfigurasi cache build.
- A03 Supply chain: n/a — dependency dan lockfile tidak berubah.
- A04 Cryptography: n/a — token, cookie, secret, dan kriptografi tidak berubah.
- A05 Injection: not found — seluruh sink brand baru memakai escaping HTML atau React.
- A06 Insecure design / API6: n/a — tidak ada perubahan business flow.
- A07 Authentication / API2: n/a — perubahan login hanya presentasi.
- A08 Data integrity: n/a — tidak ada mutation, callback, atau queue baru.
- A09 Logging and alerting: n/a — logging tidak berubah.
- A10 Exceptional conditions: not found — env kosong ditangani dengan fallback; tidak ada error rendering baru.
- API3 Object properties: n/a — payload/DTO tidak berubah.
- API4 Resource consumption: n/a — endpoint, request, dan batas resource tidak berubah.
- API9 Inventory: n/a — tidak ada endpoint baru/berubah.
- API10 Third-party APIs: n/a — konsumsi API eksternal tidak berubah.

Limitations: Tanpa git, edit, tes, gate, atau browser, sesuai instruksi. Skenario cache F1 dinilai statis, belum direproduksi. Bukti author diterima sebagai laporan; build produksi dan visual belum terbukti. `RTK.md` tidak tersedia pada root repo.

## Dispositions (author)

- F1 — accepted. Reproduced with `bunx turbo run build --filter=@erp/web --dry=json`: before the fix the task inputs held only `.env.example`. Fix in `turbo.json`: `@erp/web#build` with inputs `["$TURBO_DEFAULT$", ".env*"]` and env `["VITE_*"]`. Check: hash `ead74b6a…` → `c45e9f5a…` after a `VITE_BRAND_NAME` line in `apps/web/.env`, back to `ead74b6a…` after restore, `682d1426…` with an exported `VITE_BRAND_NAME`. `turbo.json` is outside the plan's T-files; recorded in the plan ledger as a review fix.
- F2 — accepted. Evidence file now lists the finding, the remediation, the full OWASP coverage block, and the `check:security` output line.
