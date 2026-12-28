# CODE review r5 — Recommendation approval, track fe-basis

- Reviewed commit: b22fbe6e4e (delta 53f9c3d4df..b22fbe6e4e, branch feature/recommendation-approval-v3-fe-basis)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_29c75311595e
- Verdict: REVISE (1 medium). Round 4: 2 fixed, 1 partly fixed
- Round: 5
- Review checkout: detached scratch checkout at b22fbe6e4e; `git status --short` empty before and after

## Slice R5

Verdict: REVISE
Summary: [Certain] Slot mempertahankan payload dan kunci idempotensi saat dialog ditutup, tetapi dialog pengganti menerima `canResend: false`. Pengguna kehilangan akses ke “Kirim Ulang” untuk perintah yang hasilnya belum pasti.

Findings:
- id: R5-F1
  severity: medium
  rule: FS12
  path: apps/web/src/hooks/use-command-outcome.ts:318
  evidence: Saat dialog A dilepas selama refresh 401, cabang baru menyimpan `ApiOutcomeUnknownError('identity')` di slot. Dialog B membaca galat itu dari `result.error`. Baris 64–66 menggolongkannya sebagai galat akses, sehingga baris 404–419 menghasilkan `canResend: false` meski sesi, unit, dan lifecycle cocok. Tes di `apps/web/src/test/forecast/recommendation/signed-command-cases.tsx:339` langsung memanggil `resend()` dan melewati kondisi tersebut.
  fix: Simpan penolakan karena dialog dilepas sebagai hasil `uncertain` yang dapat dikirim ulang dengan payload dan kunci yang sama. Pertahankan pemblokiran untuk perubahan identitas. Uji `canResend: true` pada dialog pengganti sebelum memanggil `resend()`.

Round 1 status:
- R4-F1 — fixed. Cleanup `useLayoutEffect` menutup guard dialog A pada fase commit. Tes memeriksanya dari layout effect dialog B. `apps/web/src/hooks/use-command-outcome.ts:96`, `apps/web/src/test/forecast/recommendation/signed-command-cases.tsx:379`
- R4-F2 — partly fixed. Pemanggil lama tetap memakai guard biasa dan slot tanpa `left`. Jalur opt-in mempertahankan payload dan kunci, tetapi memblokir “Kirim Ulang” seperti dijelaskan di R5-F1. `apps/web/src/hooks/use-command-outcome.ts:108`, `apps/web/src/hooks/use-command-outcome.ts:146`
- R4-F3 — fixed. `assertCurrent(refreshed)` memeriksa identitas sekali setelah refresh. Tes memeriksa empat panggilan guard tanpa `beforeSend` pada jalur 401 yang berhasil dikirim ulang. `apps/web/src/lib/api.ts:321`, `apps/web/src/test/lib/api.outcome.test.ts:121`

Coverage: Seluruh delta Round 5, ketiga temuan Round 4, dan perilaku pemanggil tanpa `ownerGuard` atau `beforeSend` berdasarkan rangkaian delta yang tersedia.

Limitations: Review statis. SHA `b22fbe6e4e` dan snapshot `a419ff4fc8` tidak diverifikasi secara independen. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

- R5-F1 (medium): accepted. A resend refused only because the dialog unmounted is stored as a resendable `uncertain` result with the same payload and key, not as an `ApiOutcomeUnknownError('identity')` that reads as an access error. An identity change (session, unit, or lifecycle) still blocks. Test `canResend: true` on the replacement dialog before `resend()`, and `canResend: false` after an identity change.
