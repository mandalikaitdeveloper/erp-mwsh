# Whole-branch review r1 — QC incoming

- Reviewed commit: `2ef53170` (diff `005858f9..2ef53170`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6-luna -c model_reasoning_effort=medium`
- Exit: 0
- Disposition: F1 accepted after a user decision (19 October 2026): Goods Issue takes only GOOD or HOLD; REJECT is refused. Spec and contract updated. F2 (low) accepted.

```text
Verdict: REVISE
Ringkasan: [Certain] Goods Issue menerima stok REJECT, padahal spec menetapkan stok REJECT tetap di gudang QC dan memerlukan keputusan terpisah untuk penanganan lanjut. [Certain] Dialog yang dibuka dari Incoming selalu memilih HOLD lebih dulu, termasuk saat saldo HOLD nol.

Findings:
- id: F1
  severity: medium
  path: packages/shared/src/qc/issue/issue.schema.ts:31
  evidence: `source_condition` memakai `RMStockConditionEnumSchema`, yang menerima GOOD, HOLD, dan REJECT. Form juga menawarkan ketiga kondisi di [issue-dialog.tsx:57](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/QC-Incoming/apps/web/src/features/qc/issue/components/issue-dialog.tsx:57). API memeriksa saldo kondisi yang diminta lalu memposting debit tanpa menolak REJECT di [issue.service.ts:367-381](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/QC-Incoming/apps/api/src/modules/application/qc/issue/issue.service.ts:367). Skenario: lot memiliki REJECT 5; request Goods Issue dengan `source_condition: "REJECT"` dan `qty: 1` dapat mengurangi saldo REJECT. Ini bertentangan dengan spec §8, yang menyatakan stok REJECT tetap di gudang QC dan klaim, retur, penggantian, atau pemusnahan memerlukan keputusan terpisah.
  fix: Tolak REJECT di validasi request dan service, lalu batasi pilihan kondisi UI ke GOOD dan HOLD.
- id: F2
  severity: low
  path: apps/web/src/features/qc/issue/components/issue-dialog.tsx:78
  evidence: `lotRows` menetapkan `source_condition: "HOLD"` untuk setiap lot. Untuk lot dengan HOLD 0 dan GOOD bebas 60, baris awal menampilkan HOLD 0 sebagai jumlah tersedia ([issue-dialog.tsx:206-214](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/QC-Incoming/apps/web/src/features/qc/issue/components/issue-dialog.tsx:206)). Pengguna masih dapat memilih GOOD melalui kontrol kondisi, jadi ini tidak memblokir posting; pilihan awal hanya tidak sesuai saldo yang tersedia.
  fix: Pilih kondisi dengan saldo bebas positif sebagai nilai awal; gunakan HOLD bila kedua kondisi memiliki saldo atau tidak ada saldo.

Coverage: Membaca instruksi repo, spec QC-01–QC-25, kontrak QC, plan termasuk amendment dan ledger, aturan SOP backend/frontend, testing policy, DESIGN.md, skill review/security/type-safety/RBAC, diff branch, test terkait, review track BE r4 dan FE r3, evidence keamanan, verification, cutover, UIT, perubahan timestamp UTC dan dialog Goods Issue, serta dokumentasi API dan Postman. Memeriksa permission per route, category-read, field/status/error pada Issue, query key dan invalidasi mutation, list schema shared, jalur Goods Issue dari Incoming, dan bukti migration lama.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Saya tidak memverifikasi runtime database, penerapan migration, UI browser, atau hasil network secara langsung; bukti UIT dan gate hanya dibaca dari dokumen. Tidak ada file yang diubah.```
