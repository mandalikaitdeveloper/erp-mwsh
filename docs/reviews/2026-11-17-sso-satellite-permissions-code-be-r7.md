# SSO satellite permissions — CODE review be r7 (T21 round 1)

- Reviewed commit: 678993221
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Scope: T21 delta 21aded7b3..678993221

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta ini memenuhi alur fallback dan pemeriksaan SSRF. Satu finding medium tetap terbuka: total waktu pengiriman tidak dibatasi terhadap jumlah alamat.

Findings:
- id: F1
  severity: medium
  rule: S22
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:124
  evidence: Daftar alamat hasil DNS tidak dibatasi. `postToCheckedAddresses` memberi setiap alamat timeout 5 detik; jadi satu job dapat berjalan selama 5 detik dikalikan jumlah alamat, ditambah waktu DNS. Worker berjalan dengan concurrency 5 dan tidak menetapkan batas total durasi. BullMQ memperbarui lock aktif, tetapi itu tidak membatasi waktu kerja job.
  fix: Batasi jumlah alamat yang diproses dan gunakan satu tenggat total untuk DNS serta semua percobaan. Pastikan anggaran waktu total sesuai konfigurasi worker dan jumlah retry. Tambahkan pengujian untuk batas jumlah alamat dan tenggat total.

Coverage: Delta pada `sso-session.service.ts`, tes T21 pada `sso-session.queue.test.ts`, konfigurasi job dan worker SSO, addendum/T21 pada plan, serta aturan S22, J01 dan checklist SSRF. Saya memeriksa fallback IPv4/IPv6, alamat terblokir, status HTTP, retry BullMQ, header Host, nama TLS, dan jalur log kegagalan.
Limitations: Saya tidak menjalankan tes atau gates sesuai instruksi. Review ini terbatas pada delta yang ditentukan dan pemeriksaan statis.
## Dispositions

- F1 medium (S22): accepted. Fixed in fda091832 (T21-fix): at most MAX_DELIVERY_ADDRESSES = 2 addresses are tried after the blocked check on every resolved address; one deadline covers the DNS lookup and every POST attempt. The same commit fixes the flaky ::1 test (author finding).
