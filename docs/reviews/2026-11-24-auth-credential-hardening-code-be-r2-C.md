# CODE review r2 slice C — auth-credential-hardening (be track)

- Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort `high`, read-only
- Reviewed commit: 22af670be (delta 591e4e4aa..22af670be)
- Verdict: APPROVED (one low finding)

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] F1–F3 sudah diperbaiki: tes membuktikan batas 10 batch dan kelanjutan run berikutnya, kegagalan gate menghentikan pemrosesan, dan log hasil cocok dengan bukti. Ada satu temuan low: fase redelivery tidak memeriksa ulang kepemilikan lock.

Findings:
- id: F4
  severity: low
  rule: J01, J03, S22
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:323
  evidence: `keepLock` hanya diperiksa di loop sesi terbuka. Setelah loop, reconciler mengambil hingga 1.000 sesi pending dan mengantrekan semuanya tanpa renewal atau pemeriksaan kepemilikan. Jika lock hilang setelah pemeriksaan terakhir, run tetap melakukan fase redelivery bersama pemegang lock berikutnya.
  fix: Periksa dan perbarui lock sebelum fase redelivery, serta sebelum tiap chunk enqueue bila pemrosesan dapat melampaui TTL.

Coverage: Membaca seluruh delta dalam tiga bagian, disposisi round 1, perubahan worker dan service, tes F1–F3, serta perubahan security evidence. Tidak menjalankan tes, gate, atau `git`, sesuai instruksi.

Limitations: Hasil verifikasi author tidak direproduksi; penilaian hanya berdasarkan delta dan bukti yang diberikan.```

## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F4 | low | Accepted (no deferred follow-ups) | Check and renew the lock before the redelivery phase and before each enqueue chunk; test the lost-lock case for redelivery |
