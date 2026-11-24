# CODE review be r2 — data-retention

Reviewed commit: 4f2315b8e (delta 4b6c80b60..4f2315b8e, bugfix/data-retention-be) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE  
Summary: **[Certain]** Saya menerima penolakan a-F1: `logActivityFor` memang fail-safe, dan retry setelah penghapusan tidak dapat mencatat jumlah yang sudah terhapus. Satu temuan medium masih terbuka: batas maksimum pada validasi payload job belum diuji langsung.

Findings:
- id: F1
  severity: medium
  rule: J06
  path: apps/api/src/test/activity-log/processor.test.ts:77
  evidence: Delta menambahkan batas `days <= 36500` pada `CleanJobPayloadSchema`, tetapi tes processor hanya mencakup payload di bawah batas minimum dan payload malformed. Tes route dan shared schema tidak membuktikan worker menolak payload job bernilai `36501` sebelum menghapus data.
  fix: Tambahkan tes processor dengan payload `days: 36501`; pastikan job ditolak dan tidak ada baris yang terhapus.

Coverage: Delta round 2; batas `days` pada shared schema dan skema payload job; tes route dan schema shared; tes SSO dengan penyebab account revocation, family revocation, expiry, dan keluarga hidup; penolakan serta disposisi a-F1 pada review round 1.  
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya memeriksa cakupan tes dari kode, bukan hasil runtime.
## Dispositions

- r1 a-F1 rejection: accepted by the reviewer.
- F1 (medium): ACCEPTED. `processor.test.ts` has no case for a job payload with `days: 36501`. Fix dispatch: processor test that the job is refused and deletes no row.
