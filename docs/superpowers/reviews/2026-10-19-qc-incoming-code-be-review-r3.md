# Code review BE r3 — QC incoming

- Reviewed commit: `4084a0a1`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Disposition: F4 closed. F5 and F6 accepted.

```text
Verdict: REVISE
Ringkasan: [Certain] F4 tertutup untuk hasil mutation Incoming, Issue, dan Handover pada commit 4084a0a1. Dua masalah medium masih ada: hasil replay attachment dan otorisasi snapshot Handover setelah revisi.

Findings:
- id: F5
  severity: medium
  path: apps/api/src/modules/application/qc/attachment/attachment.service.ts:105
  evidence: Upload pertama mengembalikan `toQcAttachment(created, ownerVersion)` pada baris 153. Replay memakai `toQcAttachment(row)`, sehingga `owner_version` hilang bahkan pada retry langsung. Setelah attachment dihapus, retry upload awal juga mengembalikan `deleted_at` terkini. Replay DELETE pada baris 202 turut kehilangan `owner_version`. Kontrak §4 dan spec §13 mewajibkan retry mengembalikan hasil awal. Test attachment hanya memeriksa slug atau flag replay, tanpa kesamaan seluruh response.
  fix: Simpan response awal upload dan DELETE dalam transaksi metadata. Kembalikan snapshot tersebut setelah pemeriksaan akses terkini. Tambahkan regresi kesamaan response pada retry langsung dan retry upload setelah DELETE.

- id: F6
  severity: medium
  path: apps/api/src/modules/application/qc/handover/handover.service.ts:186
  evidence: `loadReplay` memeriksa kategori dari item Handover terkini, lalu mengembalikan `replay.result` yang berisi item historis. Skenario: actor membuat Handover dengan lot IMPORT. Pengguna berwenang merevisi dokumen menjadi lot LOCAL. Setelah actor kehilangan category-read IMPORT tetapi mempertahankan LOCAL dan handover-write, retry create awal lolos. Response tetap mengungkap referensi PO, Incoming, dan SJ IMPORT dari snapshot. `revise` mengganti item melalui `deleteMany` dan `createMany`; pemeriksaan replay tidak lagi mencakup lot awal. Ini melanggar kontrak §5 dan QC-24.
  fix: Periksa akses terkini untuk seluruh lot atau PO yang terdapat dalam snapshot replay. Pertahankan pemeriksaan dokumen terkini bila diperlukan. Tambahkan regresi penggantian lot lintas kategori, pencabutan permission, lalu retry mutation awal.

Coverage: Pemeriksaan statis mencakup service, controller, route, schema re-export, helper QC, dan test terkait. Penelusuran mencakup coverage Purchase, count/correction, keputusan, issue/loan, alokasi, approval, transfer/reversal, print-data, attachment, RBAC, audit, dan pemanggilan ledger. Perubahan PO, discrepancy, forecast, cutover receipt, guard warehouse, migration/index QC, serta kontrak shared turut diperiksa. Acuan mencakup QC-01..QC-25 sisi BE, plan Q03–Q12R/Amendment R1, evidence keamanan, laporan builder, dan disposisi ronde sebelumnya.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Temuan berasal dari penelusuran kode, tanpa reproduksi runtime baru. Migration aktual, concurrency database, S3 nyata, serta UI dan print FE tidak diverifikasi. Tidak ada file yang diubah.```
