# Code review BE r2 — QC incoming

- Reviewed commit: `55e31216`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Disposition: F1–F3 closed. F4 accepted; fix stores the mutation result in the QCAuditEvent payload of the idempotent event and replays it after the current permission and category checks.

```text
Verdict: REVISE
Ringkasan: F1–F3 tertutup pada commit 55e31216, termasuk penolakan matches_sj untuk beberapa lot. Pemeriksaan statis menemukan satu masalah medium baru pada hasil replay idempotent.

Findings:
- id: F4
  severity: medium
  path: apps/api/src/modules/application/qc/incoming/incoming.service.ts:463
  evidence: loadReplay memuat ulang aggregate terkini melalui loadIncomingRows, lalu mengembalikannya dengan replayed=true. Skenario: create menghasilkan AWAITING_RECEIPT versi 1; cancel menghasilkan CANCELLED versi 2; retry payload create awal mengembalikan CANCELLED versi 2. Kontrak §4 meminta “Replay mengembalikan hasil awal”. Pola yang sama terdapat pada issue.service.ts:182 dan handover.service.ts:169. Test replay hanya melakukan retry sebelum perubahan berikutnya.
  fix: Simpan hasil mutation bersama scope/key/hash dalam transaksi yang sama. Gunakan hasil tersebut untuk respons pertama dan replay, dengan pemeriksaan permission terkini. Tambahkan regresi retry setelah update, correction, atau reversal.

Coverage: Diff BE ebf5e014..55e31216 dan perbaikan cdde9017..55e31216. Pemeriksaan mencakup service, controller, route, schema re-export, helper QC, serta test terkait. Penelusuran mencakup QC-01..QC-25 pada sisi BE: coverage Purchase, count, keputusan, issue/loan, alokasi, approval, transfer/reversal, print-data, attachment, RBAC, audit, dan ledger. Fondasi diperiksa pada migration QC, constraint/FK, index, reset fixture, serta kontrak shared yang relevan. Spec, kontrak, plan, evidence keamanan, laporan builder, dan disposisi r1 turut diperiksa.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Temuan berasal dari penelusuran kode. Runtime migration, concurrency database, S3 nyata, serta UI dan print FE tidak diverifikasi. Tidak ada file yang diubah.```
