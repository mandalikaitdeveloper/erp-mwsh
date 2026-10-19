# Code review FE r2 — QC incoming

- Reviewed commit: `df629ea7`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6-luna -c model_reasoning_effort=medium`
- Exit: 0
- Disposition: F1–F4 closed. F5 accepted; fix every QC dialog with one shared session-scoped close pattern.

```text
Verdict: REVISE  
Ringkasan: Satu temuan medium tetap terbuka: aksi mutasi yang selesai belakangan dapat menutup dialog QC lain yang baru dibuka. Pemeriksaan dilakukan secara statis; test dan gate tidak dijalankan.

Findings:
- id: F5
  severity: medium
  path: apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx:86
  evidence: Setelah `count.mutateAsync` selesai, dialog memanggil `onOpenChange(false)`. Parent meneruskan callback yang selalu menjalankan `setDialog(null)` pada [incoming-detail.tsx:81](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/QC-Incoming-FE/apps/web/src/features/qc/incoming/components/incoming-detail.tsx:81) dan memasang beberapa dialog dengan callback yang sama pada baris 194–198. Jika pengguna menutup Hitung Kuantitas saat mutasi masih berjalan, lalu membuka dialog Keputusan Kualitas, respons hitung yang terlambat akan menutup dialog Keputusan Kualitas. Pola yang sama ada pada dialog penerimaan/keputusan, return/settlement, editor/approval/penerimaan, dan dialog alasan.
  fix: Kaitkan callback penutupan dengan jenis dialog dan sesi yang memulai mutasi. Tambahkan test yang menutup dialog saat mutasi tertunda, membuka dialog lain, lalu memastikan respons lama tidak menutup dialog baru.

Coverage: Dokumen wajib, spec QC-01–QC-25 sisi UI, kontrak QC dan §13, serta plan Q13–Q16R termasuk Amendment R1/R2. Memeriksa route, sidebar, perubahan PO, service, query, hook, form, komponen QC, attachment, print, shared schema, dan test terkait. Memeriksa transport, parsing, error handling, idempotency, invalidasi cache, permission, noValidate, UI native, escaping print, revision/status, serta lima posisi TTD.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak memverifikasi tampilan browser, keyboard, responsif, pagination cetak, atau Network nyata. Perubahan BE setelah versi pasangan pada worktree ini berada di luar cakupan review.```
