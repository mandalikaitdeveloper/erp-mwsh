# Item master — PLAN review r7 (plan change after approval)

- Reviewed commit: `ff5cd64f2` (diff `fb4139521..ff5cd64f2`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Empat finding medium dan tiga low terbuka. Ownership sudah jelas; graf 30 task tanpa siklus, T20 menunggu T26/T27, dan seluruh task FE mengikuti T20.

Findings:
- id: F1
  severity: medium
  rule: IM10, AC19
  path: docs/plans/2026-11-15-item-master.md:112
  evidence: N7 menetapkan `STOCK_HOLD_NOT_ALLOWED` untuk semua item tanpa RM role. Ini bertentangan dengan perubahan baris 15 dan README:84, yang mengizinkan HOLD FG-only dalam gudang QC.
  fix: Batasi penolakan tersebut di luar gudang QC. Tambahkan Verification T2 untuk HOLD FG-only di QC diterima, sedangkan di luar QC ditolak.

- id: F2
  severity: medium
  rule: IM2, IM27, AB18, L007, T11
  path: docs/plans/2026-11-15-item-master.md:145
  evidence: Coverage menambahkan `AB18 | T6`, tetapi Verification T6:37 tetap hanya menyebut AB6, AB8, AB10, header, dan sheet jobs. Belum ada assertion import SKU general ditolak tanpa menambahkan role, sebagaimana README:163.
  fix: Tambahkan Verification test-first T6 untuk import FG dan RM memakai SKU general. Tegaskan row error dan kedua role tetap tidak terbentuk.

- id: F3
  severity: medium
  rule: AC19, N1, N9, feature-plan Depends
  path: docs/plans/2026-11-15-item-master.md:47
  evidence: Verification T16 kini mencakup “AC19 ... through QC”, tetapi implementasi QC baru dipindahkan T17, yang bergantung pada T16. AC19 mencakup receipt HOLD, keputusan GOOD, dan handover FG. Handover sekarang masih membaca `rawMaterial` dan `paired_fg_id` (`apps/api/src/modules/application/qc/handover/handover.service.ts:291–295`).
  fix: Verifikasi penyimpanan PO FG-only pada T16. Jadwalkan seluruh rantai AC19 pada T17, termasuk file tes terkait dalam N9. Jangan menambahkan dependensi T16→T17 karena menghasilkan siklus.

- id: F4
  severity: medium
  rule: IM26, FQ01, FQ07, L007
  path: docs/plans/2026-11-15-item-master.md:58
  evidence: T28 menambahkan dialog supplier FG-only, tetapi filter Verification hanya mencakup `src/test/purchase/general-item` dan `src/test/rbac`. Tidak ada assertion logic supplier FG yang disebut. Verifikasi inventory T21/T22 mendahului perubahan T28.
  fix: Tambahkan tes service/hook supplier FG pada T28 dan jalankan melalui `test:logic`. Verifikasi endpoint FG, payload, invalidation, serta penanganan error.

- id: F5
  severity: low
  rule: D02, D09, T09
  path: docs/plans/2026-11-15-item-master.md:52
  evidence: T26 menambahkan list general dan pembacaan supplier. N6:69 hanya mewajibkan review batch-read dan EXPLAIN untuk daftar task lama, tanpa T26.
  fix: Masukkan T26 dalam N6. Catat review N+1, query plan, dan keterbatasan helper.

- id: F6
  severity: low
  rule: feature-plan ownership rules, L135
  path: docs/plans/2026-11-15-item-master.md:59
  evidence: T29 menjadi task FE terakhir tanpa `check-parity --strict`. Pemeriksaan tersebut masih berada pada T24, yang tidak bergantung pada T28 pembuat feature folder baru. Skill feature-plan:129 mewajibkannya pada task FE terakhir.
  fix: Tambahkan `bun scripts/check-parity.ts --strict` pada Verification T29.

- id: F7
  severity: low
  rule: IM24, scope consistency
  path: docs/plans/2026-11-15-item-master.md:13
  evidence: Non-goals masih mencantumkan “non-production purchases”. Perubahan baris 15 memasukkan general items; ADR 0007:55 secara eksplisit memasukkan mesin, perkakas, dan perlengkapan kantor.
  fix: Hapus pengecualian pembelian nonproduksi. Pertahankan Purchase Request sebagai non-goal.

Coverage: Diff tersimpan seluruhnya; hunk cocok dengan plan lokal. Dibandingkan IM2, IM15, IM24–IM27, AC18–AC24, AB16–AB18, flow receipt, API general/supplier, UI Barang Umum, dan konteks review r1–r6. Semua task baru memiliki REQUIRED SKILL dan Verification. Owner baru tunggal: backend/shared=`be`; permission-scopes, sidebar, route, dan fitur FE=`fe`; seed permission=T20 milik `be`. Script API dan glob Vitest sesuai direktori serta jenis tes yang direncanakan.

Limitations: Review statis, fix-only. Tanpa git, perubahan file, tes, gate, browser, atau database. Identitas commit mengikuti diff yang diberikan; SHA filesystem tidak diverifikasi. RTK.md tidak tersedia. Memori lama hanya petunjuk; keputusan diperiksa melalui dokumen lokal.


## Dispositions (author)

| ID | Sev | Fix |
|---|---|---|
| F1 | medium | N7 `STOCK_HOLD_NOT_ALLOWED` limited to outside a QC warehouse; T2 verifies both cases |
| F2 | medium | T6 verifies AB18 (row error, no role row) |
| F3 | medium | T16 verifies the FG-only PO line save; T17 owns the full AC19 QC chain; coverage row updated; no new dependency |
| F4 | medium | T28 verifies the FG-only supplier service and hook through `test:logic src/test/inventory/fg/supplier` and owns that folder |
| F5 | low | N6 covers T26 |
| F6 | low | T29 runs `bun scripts/check-parity.ts --strict` |
| F7 | low | Non-goals keep only the Purchase Request module |
