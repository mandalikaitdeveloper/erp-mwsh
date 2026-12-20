# DESIGN+PLAN review r5 — qc BA number and defect photos

- Reviewed commit: `3e1f8ca2a` (delta `a4f72cb97..3e1f8ca2a`)
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:opus-5.5)

## Reply

Verdict: REVISE

Summary: [Certain] R4-F2 dan R4-F3 sudah terselesaikan. R4-F1 masih terbuka karena SOP menyamakan restart dengan drain, sedangkan implementasi server menghentikan permintaan aktif.

Findings:
- id: R5-F1
  severity: medium
  rule: S11, D14
  path: docs/modules/qc/final-decision/README.md:440
  evidence: SOP menyatakan “after the old process has finished its requests (drain), as a restart does”. `apps/api/src/server.ts:47-70` memanggil `server.stop(true)` dan membatasi shutdown hingga lima detik. Bun 1.4.5 `serve.d.ts:1023` menyatakan bahwa `true` langsung menghentikan permintaan aktif. Restart saat unggahan berlangsung dapat memutus permintaan sebelum penyimpanan dan pembersihan foto selesai.
  fix: Hapus klaim bahwa restart otomatis melakukan drain. Wajibkan penghentian trafik baru dan konfirmasi seluruh permintaan lama selesai sebelum menghentikan proses dan mengaktifkan API baru.

- id: R5-F2
  severity: low
  rule: -
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:105-106
  evidence: N3 menugaskan T17 mencatat drain dalam laporan `branch-finish`. T17 pada baris 60 hanya mencakup dokumentasi dan Postman. T22 pada baris 65 menjalankan `branch-finish` melalui QA. `docs/team.md:130` juga menetapkan tahap tersebut kepada QA.
  fix: Tambahkan verifikasi SOP deployment pada T17. Tugaskan T22 untuk mencantumkan persyaratan drain dalam laporan akhir. Sesuaikan referensi N3.

Round 4 check:
R4-F1: not fixed  
R4-F2: disposition sound  
R4-F3: fixed

Limitations: [Certain] Tinjauan statis terbatas pada delta `a4f72cb97..3e1f8ca2a`, disposisi sebelumnya, dan referensi terkait. HEAD sesuai commit target. Konfigurasi deployment aktual dan posisi tim tidak dapat diverifikasi. `origin/main` tidak terjangkau. Tes dan gate tidak dijalankan. Tidak ada berkas yang diubah, dibuat, atau dihapus.

## Dispositions

- R5-F1: accepted. The SOP no longer says that a restart drains: `server.ts:50` calls `server.stop(true)`. The deploy choice goes to the user at the start bundle.
- R5-F2: accepted. T17 records the deploy decision in the SOP row; T22 repeats it in the `branch-finish` report.

The review cap of 5 rounds is reached. The fixes of R5-F1 and R5-F2 are not reviewed by a round 6; the user sees them in the start bundle (`.agents/prompt-review.md` rule 5).
