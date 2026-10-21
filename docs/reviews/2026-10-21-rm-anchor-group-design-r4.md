# DESIGN review r4 — forecast anchor groups

- Reviewed commit: `dd89f46583e60fd2701b2f0afe83a3d341d3607c`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium (user choice 2026-10-21), `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan F1–F23 tertangani pada tingkat desain, termasuk keputusan pengguna tentang BR8 dan BR10. AC1 benar: `562500 ÷ 256 = 2197,265625` lembar; `÷ 100 = 21,97265625` pack; `× 5000/14000 = 784,737723… KG`. Masih ada satu celah medium saat mengganti anchor.

Findings:

- id: F24
  severity: medium
  rule: S12
  path: docs/modules/forecast/anchor-group/flow.md:27
  evidence: Pengecualian resep hanya berlaku pada “source for the anchor RM”. README:54 mempertahankan resep, sedangkan AC6 mengizinkan anchor baru tanpa baris resep. Skenario: resep member masih memakai absorb A; konfigurasi memilih absorb B. B mendapat kebutuhan hasil konversi grup, tetapi A tetap dihitung melalui `rm-planning.source.shared.ts:44–89`. Dengan demand 100 PCS, resep A 0,01 KG/FG, yield B 100 PCS/lembar, conversion 1 KG/lembar, stok dan safety nol: muncul kebutuhan A 1 KG sekaligus B 1 KG. Desain belum mengidentifikasi baris bahan dasar lama yang digantikan.
  fix: Tetapkan identitas baris resep yang digantikan oleh grup, termasuk setelah pergantian anchor. Kecualikan baris tersebut hanya pada FG_BOM; pertahankan sumber RM_ENGINE. Tambahkan AC pergantian anchor A→B yang memastikan kebutuhan bahan dasar tidak dihitung dua kali.

- id: F25
  severity: low
  rule: H05
  path: docs/modules/forecast/anchor-group/api.md:21
  evidence: Tabel mencantumkan `/report/*` sebagai GET. Route aktual `/report/print` dan `/report/csv` menggunakan POST (`apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts:53–54`).
  fix: Pisahkan baris endpoint GET dan POST. Cantumkan path report yang tepat.

Coverage: Keenam dokumen target dibaca seluruhnya. Disposisi ronde 1–3, Codebase findings, BR1–BR13, AC1–AC11, abuse cases, SOP decisions, model, bounds, unit, stok/safety, override, fallback invalid, pagination, permission, API, dan UI diperiksa. Kode diperiksa: model Prisma yang diminta; seluruh `rm-planning.*`; kedua file recipe-bom; RM routes; seluruh recommendation-settings; kontrak produksi shared RM; permission Forecast. Referensi tambahan: sumber RM_ENGINE, writer pasangan RM, RM eligibility, Settings guard, stock allocation, dan snapshot read. Katalog backend/frontend serta `docs/DESIGN.md` diterapkan.

- Idempotency: n/a; CRUD konfigurasi tanpa posting stok, uang, atau dokumen.
- Race conditions: unique role, partial unique anchor, transaksi, lock order, backfill, dan snapshot diperiksa.
- N+1: sumber memakai batch; implementasi grup belum tersedia.
- A01 Access control / API1 / API5 / API7: tidak ditemukan gap desain; permission eksplisit, scope global, tanpa URL outbound.
- A02 Misconfiguration / API8: n/a; konfigurasi runtime tidak berubah.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: SQL sumber memakai parameter; rendering baru belum tersedia.
- A06 Insecure design / API6: ditemukan F24.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: constraint dan pelestarian resep RM_ENGINE diperiksa.
- A09 Logging and alerting: activity log direncanakan; runtime belum tersedia.
- A10 Exceptional conditions: prioritas 404/409 dan overflow 400 diperiksa.
- API3 Object properties: strict request dan hasil hitung server direncanakan.
- API4 Resource consumption: batas member, pagination, dan magnitude diperiksa.
- API9 Inventory: ditemukan F25.
- API10 Third-party APIs: n/a; tanpa integrasi eksternal baru.

Limitations: Review DESIGN pada `dd89f46583e60fd2701b2f0afe83a3d341d3607c`; HEAD cocok, working tree bersih. Tidak ada file diubah, dibuat, atau dihapus. Tes, gate, browser, dan query database tidak dijalankan. Klaim legacy/produksi tidak diverifikasi ulang. `RTK.md` tidak ditemukan; CodeGraph MCP tidak tersedia.

## Dispositions

- F24 accepted: new rule BR5b. A member FG recipe holds only the paired RM line and, optionally, lines of the group anchor RM. Any other line breaks the group: 409 on save, inactive on read (BR6a). An anchor change A→B therefore needs the recipe edit A→B first, which RM_ENGINE also uses. In FG_BOM the anchor lines of member FG are skipped (BR9). Legacy production tester recipes hold exactly KT + KA, so they pass.
- F25 accepted: report routes are POST (`rm-forecast.route.ts:53-54`); split the row.
