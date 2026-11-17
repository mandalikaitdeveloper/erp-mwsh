# SSO satellite permissions — CODE review be r8 (T21 round 2)

- Reviewed commit: fda091832
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Scope: T21-fix delta 678993221..fda091832

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] F1 tertutup: alamat yang dicoba dibatasi dua, dan satu deadline mencakup DNS serta semua percobaan POST. Pemeriksaan alamat terblokir tetap mencakup semua hasil DNS; retryable dan permanent error tetap dibedakan.

Findings:
- none

Coverage: `sso-session.service.ts`, tes T21 di `sso-session.queue.test.ts`, dan baris ledger T21-fix di plan. Saya memeriksa batas alamat, urutan IPv4/IPv6, pemeriksaan SSRF, deadline, jenis error, dan maksud tes port IPv6 serta assertion timeout.
Limitations: Saya tidak menjalankan tes atau gates sesuai instruksi.
## Dispositions

None. The T21 CODE loop closes at fda091832.
