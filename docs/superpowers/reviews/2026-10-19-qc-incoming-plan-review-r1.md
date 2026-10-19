# Plan review r1 — QC incoming

- Reviewed commit: `8e84ad2e`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Disposition: F1–F4 accepted and fixed in Amendment R1 item 7.

```text
Verdict: REVISE
Ringkasan: [Certain] Plan belum siap dieksekusi. Ada consumer permission yang terlewat, checkpoint pipeline yang belum dipisahkan, dan bukti pengujian yang belum mencakup risiko penting.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-16-qc-incoming-plan.md:190
  evidence: Q02 menambahkan key qc:* tanpa task untuk permission-scopes.ts. File apps/web/src/features/rbac/permission/permission-scopes.ts:57 mengklasifikasikan namespace tersebut sebagai unknown. Test apps/web/src/test/rbac/permission-scopes.test.ts:46 melarang unknown untuk seluruh catalog. Pelaksanaan daftar file saat ini membuat gate frontend gagal.
  fix: Tambahkan pemilik, task, dan RED/GREEN untuk klasifikasi permission Incoming, Issue, dan Handover. Sertakan kedua file tersebut dalam ownership.

- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-qc-incoming-plan.md:666
  evidence: Q17 menunggu kedua track terintegrasi sebelum menjalankan security dan code review pada langkah 4. Orchestrated-pipeline mewajibkan security checkpoint, disposition coordinator, continuation, dan review independen per track sebelum integrasi. Plan belum menyediakan task maupun file evidence per track untuk urutan tersebut.
  fix: Pisahkan checkpoint BE dan FE sebelum integrasi. Tambahkan ownership evidence, Outcome: checkpoint, disposition, continuation, review per track, dan review whole-branch. Catat persyaratan ini jika orchestrated-pipeline dipilih.

- id: F3
  severity: medium
  path: docs/superpowers/plans/2026-10-16-qc-incoming-plan.md:324
  evidence: Q06 mengklaim cakupan QC-21, tetapi RED dan verifikasinya hanya menyebut koreksi jumlah, retry, dan dependensi. QC-21 mensyaratkan saldo periode berjalan serta berikutnya tetap nonnegative. Tidak ada fixture periode berikutnya atau assertion rollback lintas PO, lot, movement, dan audit. Test primitive stok saja tidak membuktikan integrasi QC memakainya dengan benar.
  fix: Tambahkan RED/GREEN integrasi QC untuk saldo sumber cukup pada periode posting tetapi tidak cukup pada snapshot berikutnya. Verifikasi seluruh transaksi batal. Tambahkan kasus transfer atau reversal dua sisi yang gagal.

- id: F4
  severity: medium
  path: docs/superpowers/plans/2026-10-16-qc-incoming-plan.md:213
  evidence: Q03 mengubah reader forecast open-PO, tetapi daftar file dan command verifikasi tidak mencakup test forecast. Baseline rm-forecast.read.shared.ts:75 dan :119 memiliki query agregat serta bulanan terpisah. Test formula coverage dan discrepancy tidak membuktikan kedua consumer membaca count correction.
  fix: Tambahkan ownership apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts dan command terarah. Uji receipt 100, count -2, susulan +2, reversal correction, serta legacy missing melalui reader forecast aktual.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, workflow, product context, prompt review, writing standard, kedua SOP, testing policy, dan DESIGN.md. Spec, approval r3, kontrak penuh, plan Q00–Q18 beserta Amendment R1, dan matriks QC-01–QC-25 diperiksa. Baseline diperiksa melalui Prisma, stock-ledger, document-file, receipt, derivasi status dan reader PO, discrepancy, forecast open-PO, setup/preload test, Role, permission scopes, komponen PO terkait, package scripts, hook, dan Turbo. Skill orchestrated-pipeline beserta seluruh references dan pelajaran Amendment A1 diperiksa. HEAD sesuai 8e84ad2e; perubahan terhadap 005858f9 hanya mencakup plan dan kontrak.

Limitations: Tidak menjalankan test, gate, migration, atau browser verification sesuai instruksi. CodeGraph tidak memiliki indeks pada worktree ini; pemeriksaan menggunakan source langsung. Hasil review tidak membuktikan perilaku runtime implementasi mendatang.```
