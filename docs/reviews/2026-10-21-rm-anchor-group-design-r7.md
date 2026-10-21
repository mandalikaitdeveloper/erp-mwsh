# DESIGN review r7 — forecast anchor groups

- Reviewed commit: `96eba116bcf9d8feac4060cff1903df3dc0332cd`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only` (a first attempt failed on a usage limit, no verdict; retried after the user switched account)
- Author: claude:claude-opus-5-5

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Desain `96eba116bcf9d8feac4060cff1903df3dc0332cd` menutup F6/F26/F27; tidak ada temuan baru. Penghapusan OUTLET_USAGE dan jalur FG untuk grup dalam RM_ENGINE konsisten antardokumen. AC1 benar: `2197,265625` lembar → `21,97265625` pack → `784,737723… KG`.

Findings:

- Tidak ada.

Coverage: Keenam dokumen target dibaca penuh, beserta review r1–r6 dan disposisinya. Diperiksa: Codebase findings, scope, BR1–BR13, AC1–AC11 termasuk AC6a/AC6b, abuse cases, SOP decisions, model, precision, unit, stok/PO/safety, override satu arah, fallback invalid, pergantian anchor, pagination, permission, API, dan UI.

F6 tertutup melalui eligibility anchor kedua mode (`flow.md:55–58`, AC6). F26 memakai total outstanding Open PO yang sama dengan recommendation member (`flow.md:30–33`, AC6a). F27 menetapkan detail grup tanpa RM run, dengan histori tetap (`flow.md:45–49`, `api.md:22`, AC6b).

Kode diperiksa: model Prisma yang diminta; seluruh `rm-planning.*.ts`; kedua file recipe-bom; RM list/detail/routes; recommendation-settings; shared planning/forecast/settings schemas; permission Forecast. Referensi tambahan: writer pasangan RM, eligibility RM, sumber histori/run engine, stock allocation, snapshot, Settings guard, dan sidebar. Katalog backend/frontend serta `docs/DESIGN.md` diterapkan.

- Idempotency: n/a; CRUD konfigurasi tidak memposting stok, uang, atau dokumen.
- Race conditions: tidak ditemukan gap baru; transaksi, lock order, unique role, partial unique anchor, backfill, dan snapshot diperiksa.
- N+1: primitive memakai batch; validity grup juga dirancang batch. Implementasi baru belum tersedia.
- A01 Access control / API1 / API5 / API7: tidak ditemukan gap desain; permission eksplisit, scope global, tanpa URL outbound.
- A02 Misconfiguration / API8: n/a; konfigurasi runtime tidak berubah.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: SQL sumber terparameterisasi; rendering baru belum tersedia.
- A06 Insecure design / API6: tidak ditemukan gap baru pada demand, stok, safety, override, dan kedua mode.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: constraint, fallback invalid, dan pelestarian sumber histori engine diperiksa.
- A09 Logging and alerting: activity log ditetapkan; alerting tidak berubah.
- A10 Exceptional conditions: fallback invalid, prioritas 404/409, validasi 422, dan overflow 400 diperiksa.
- API3 Object properties: strict request dan hasil hitung server ditetapkan.
- API4 Resource consumption: batas member, pagination, magnitude, dan batch diperiksa.
- API9 Inventory: endpoint terdampak, metode report, dan detail tercatat.
- API10 Third-party APIs: n/a; tanpa integrasi eksternal baru.

Limitations: Persetujuan DESIGN saja. Tes, gate, browser, dan query database tidak dijalankan. Klaim legacy/produksi tidak diverifikasi ulang. `RTK.md` tidak ditemukan; CodeGraph MCP tidak tersedia. HEAD cocok dengan commit target; working tree bersih sebelum dan sesudah review. Tidak ada file diubah, dibuat, atau dihapus.