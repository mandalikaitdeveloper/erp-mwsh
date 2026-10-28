# Design review r13 — wo-single-approval

Reviewed commit: 3b1bdeab · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Dua temuan medium terbuka: kode status transisi PO bertentangan dengan D12, dan cakupan tes route belum lengkap. Temuan r1–r12 yang diterima sudah tertutup; temuan yang ditolak tidak dibuka kembali.

Findings:
- id: F1
  severity: medium
  rule: D12
  path: docs/modules/purchase/wo-single-approval/api.md:41
  evidence: Kontrak mempertahankan 422 `VALIDATION_ERROR` untuk status PO yang salah. D12 mewajibkan 409 untuk transisi dari status yang salah; dokumen juga menyatakan error lama tetap berlaku.
  fix: Tetapkan 409 dengan kode stabil untuk status yang salah. Perbarui kontrak dan acceptance criteria submit serta approve.

- id: F2
  severity: medium
  rule: T02
  path: docs/modules/purchase/wo-single-approval/api.md:6-15; docs/modules/purchase/wo-single-approval/README.md:100-107
  evidence: Tiga endpoint bulk baru dan `GET /po/settings` tercantum. AC1 hanya menyebut route test untuk bulk kategori local; AC lain hanya menyebut service test. Tidak ada kriteria route test 401/403 per endpoint, atau tes route settings. T02 mewajibkan route test tiap endpoint, termasuk 401 dan 403 untuk route berizin.
  fix: Tambahkan kriteria tes route untuk setiap path baru, termasuk respons 401/403 dan akses settings dengan/tanpa permission baca.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen modul dan keputusan pengguna; hierarki approval purchase; legacy `business-flow.md` §§2, 4, 5, 6; backend dan frontend rule catalogs; review r1–r12 beserta disposisinya; klaim Codebase findings pada Prisma schema, RM Work Order helper, seluruh file candidates, approval service, PO service, amend route, shared PO schema, dan permission registry. HEAD cocok dengan `3b1bdeab`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. CodeGraph tidak tersedia; klaim kode diperiksa langsung. Implementasi tidak ditinjau; tahap ini hanya DESIGN.

## Dispositions

- F1 accepted (D12): submit and approve return 409 `PURCHASE_ORDER_INVALID_STATUS` on a wrong status (today 422, `approval.service.ts:27,180`). The route tests that pin 422 change with it. The web app does not branch on 422 for this case (no `status === 422` in `apps/web/src/features/purchase`). Preview and correction stay at 422: outside this change.
- F2 accepted (T02): AC20 lists route tests per new or changed path, with 401, 403, and success.
