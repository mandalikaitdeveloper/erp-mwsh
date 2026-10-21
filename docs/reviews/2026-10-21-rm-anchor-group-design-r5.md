# DESIGN review r5 — forecast anchor groups

- Reviewed commit: `3487c841ff3e98cdfecc5c1d6ba2d4914d4f7668`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium (user choice 2026-10-21), `codex exec -s read-only`
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Desain pada `3487c841ff3e98cdfecc5c1d6ba2d4914d4f7668` menutup F24–F25; tidak ada temuan high/medium terbuka. BR5b mencegah kebutuhan anchor lama dan baru dihitung bersamaan. AC1 benar: `562500 ÷ 256 = 2197,265625` lembar, `21,97265625` pack, `784,737723… KG`.

Findings:
- Tidak ada.

Coverage: Keenam dokumen target dibaca seluruhnya, beserta review ronde 1–4 dan disposisinya. Diperiksa: Codebase findings, scope, BR1–BR13 termasuk BR5b/BR6a, AC1–AC11, abuse cases, SOP decisions, model, precision, unit, stok/PO/safety, override satu arah, fallback invalid, pergantian anchor, pagination, API, permission, dan UI.

Kode diperiksa: model Prisma yang diminta; seluruh `rm-planning.*.ts`; kedua file recipe-bom; RM routes; seluruh recommendation-settings; kontrak produksi shared RM; permission Forecast. Referensi tambahan mencakup writer pasangan RM, eligibility RM, sumber RM_ENGINE, stock allocation, snapshot, Settings guard, dan sidebar. Katalog backend/frontend, checklist review/security/auth, serta `docs/DESIGN.md` diterapkan.

- Idempotency: n/a; CRUD konfigurasi tanpa posting stok, uang, atau dokumen.
- Race conditions: unique role, partial unique anchor, transaksi, urutan lock, backfill, dan snapshot diperiksa.
- N+1: primitive memakai batch; desain validity juga menetapkan batch.
- A01 Access control / API1 / API5 / API7: tidak ditemukan gap desain; permission eksplisit, scope global, tanpa URL outbound.
- A02 Misconfiguration / API8: n/a; konfigurasi runtime tidak berubah.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: SQL sumber terparameterisasi; rendering baru belum tersedia.
- A06 Insecure design / API6: tidak ditemukan celah baru pada skenario demand, stok, safety, dan override.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: constraint, fallback invalid, dan pelestarian resep RM_ENGINE diperiksa.
- A09 Logging and alerting: activity log direncanakan; alerting tidak berubah.
- A10 Exceptional conditions: prioritas 404/409, validasi 422, dan overflow 400 diperiksa.
- API3 Object properties: strict request dan hasil hitung server ditetapkan.
- API4 Resource consumption: batas member, pagination, magnitude, dan batch diperiksa.
- API9 Inventory: endpoint dan metode report sesuai route aktual.
- API10 Third-party APIs: n/a; tanpa integrasi eksternal baru.

Limitations: Persetujuan DESIGN saja, bukan implementasi. HEAD cocok dengan commit target; working tree bersih. Tidak ada file diubah, dibuat, atau dihapus. Tes, gate, browser, dan query database tidak dijalankan. Klaim legacy/produksi tidak diverifikasi ulang. `RTK.md` tidak ditemukan; CodeGraph MCP tidak tersedia.
