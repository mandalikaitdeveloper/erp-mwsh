# SSO satellite permissions — CODE review be r3

- Reviewed commit: 617954434
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Scope: delta 53ef82236..617954434 (test only)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Tes menunggu lock secara eksplisit, tetapi end-session job berjalan setelah lock dilepas. Urutan ini belum membuktikan F3 gagal pada implementasi lama.

Findings:
- id: F3
  severity: medium
  rule: T07
  path: apps/api/src/test/oidc/role-edit-exchange.race.test.ts:124
  evidence: `removeKey` berjalan saat lock dipegang, tetapi `runEndJobs` baru berjalan setelah `holder` selesai dan exchange berlanjut. Implementasi lama masih dapat lolos karena job melihat sesi yang sudah dibuat.
  fix: Jalankan `runEndJobs()` setelah `removeKey()` dan sebelum `release()`, lalu pastikan tes gagal dengan urutan lama.
- id: F4
  severity: medium
  rule: T07
  path: apps/api/src/test/oidc/role-edit-exchange.race.test.ts:117
  evidence: `lockTaken` hanya selesai dari callback transaksi. Jika transaksi gagal sebelum callback, `await lockTaken` menunggu tanpa batas meskipun `holder` sudah ditolak.
  fix: Batasi penantian `lockTaken` dan propagasikan kegagalan `holder` ke tes.

Coverage: Saya memeriksa seluruh delta pada `role-edit-exchange.race.test.ts`, termasuk polling `pg_locks`, pelepasan lock, urutan role edit dan end-session job, serta perilaku worker yang memproses job.  
Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak menguji kontra-faktual implementasi lama melalui eksekusi.
## Dispositions

- F3 (medium, reopened): accepted. The worker's counterfactual run did fail on the old order (ended_at null), so the test detects the bug today; but its correctness depends on how created_at is set [Guessing: database default vs client value]. Running the end jobs before the release removes that dependency. Fix dispatch.
- F4 (medium): accepted. Bound the lock wait and propagate the holder error.
