# Code review BE r1 — QC incoming

- Reviewed commit: `8552f157` (diff `ebf5e014..8552f157`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0 (first attempt hit the Codex usage limit, rerun 12:42 WIB)
- Disposition: F1–F3 accepted. F1 overrides the coordinator note that received = SJ.

```text
Verdict: REVISE
Ringkasan: Pemeriksaan statis pada commit 8552f157 menemukan tiga masalah medium. Masalah mencakup hasil hitung, outstanding pinjaman setelah reversal, dan pemeriksaan kategori Purchase.

Findings:
- id: F1
  severity: medium
  path: apps/api/src/modules/application/qc/incoming/incoming.service.ts:948
  evidence: Kode menetapkan `expected = lot.received_qty`, lalu memakai nilai tersebut ketika `matches_sj=true`. Skenario satu lot: PO 100, SJ 100, receive 98, kemudian centang sesuai SJ → actual tetap 98, delta nol, dan sisa supplier tetap 2. Spec §7 dan kontrak §7 menetapkan actual sama dengan SJ. Disposisi coordinator mengasumsikan received=SJ, tetapi receive tidak mewajibkan kesamaan tersebut. Test checkbox hanya memakai SJ=received=100.
  fix: Gunakan jumlah SJ sebagai acuan untuk kasus satu lot. Tetapkan acuan SJ yang eksplisit untuk beberapa batch. Tambahkan regresi SJ 100, receive 98, matches_sj=true.

- id: F2
  severity: medium
  path: apps/api/src/modules/application/qc/issue/issue.service.ts:92
  evidence: `outstandingOf` menghitung issued−returned−settled tanpa memeriksa status REVERSED. Reverse LOAN 6 mengurangi `loan_outstanding_qty` lot menjadi nol, tetapi mempertahankan issued_qty=6. Response mutation, detail, dan list kemudian masih menampilkan outstanding_qty=6. Test reversal memeriksa saldo lot dan status, tetapi tidak memeriksa outstanding response.
  fix: Hitung outstanding efektif sebagai nol untuk issue REVERSED. Pertahankan jumlah historis. Tambahkan assertion pada response reverse, detail, dan list.

- id: F3
  severity: medium
  path: apps/api/src/modules/application/qc/incoming/incoming.service.ts:551
  evidence: Create hanya memeriksa category-receive. Actor non-system dengan `qc:incoming:create` dan `purchase:po:local:receive`, tanpa category-read, dapat membuat Incoming dan menerima aggregate berisi referensi PO, supplier, serta coverage. `loadReplay` pada baris 466 juga hanya memeriksa action receive/reverse. Kontrak §5 mewajibkan category-read untuk akses QC yang mengungkap referensi PO, selain permission operasi terkait.
  fix: Periksa category-read bersama category-receive/reverse pada mutasi Incoming dan replay terkait. Tambahkan test actor yang memiliki izin operasi tetapi tidak memiliki category-read.

Coverage: Diff BE ebf5e014..8552f157: modul QC incoming/issue/handover/attachment, helper, controller, route, schema re-export, registrasi route, dan test terkait. Pemeriksaan mencakup reader coverage Purchase, PO, discrepancy, forecast, cutover receipt, guard warehouse, migration/index QC, serta test perubahan tersebut. Acceptance QC-01..QC-25 ditelusuri terhadap implementasi BE, kontrak, plan Q03–Q12R, Amendment R1, evidence keamanan, dan laporan builder. Fondasi diperiksa pada migration, constraint/FK, reset fixture, registry permission, dan kontrak shared yang relevan.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Skenario temuan diturunkan dari kode, bukan hasil eksekusi baru. Runtime migration, concurrency database, S3 nyata, dan tampilan print FE tidak diverifikasi. Tidak ada file yang diubah.```
