# SSO satellite permissions — PLAN review r1

- Reviewed commit: 3691b7215
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Ada siklus dependency yang menghentikan kontrak sebelum frontend dan backend bisa menerima contract SHA. Beberapa Verification juga bertentangan dengan perilaku API saat ini atau melewatkan skenario yang diwajibkan BR20.

Findings:
- id: F1
  severity: high
  rule: feature-plan Task rules §2; flow §6.2
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:42-44
  evidence: T1 bergantung pada T3, sedangkan Verification T3 mensyaratkan commit T1 menjadi contract SHA. Keduanya tidak dapat dijalankan lebih dulu.
  fix: Buat T1 bergantung pada persetujuan dan self-review, lalu jadikan T3 bergantung pada T1. Pastikan T9 dan T4 mulai setelah contract SHA tersedia.
- id: F2
  severity: medium
  rule: BR13; D14; feature-plan Ownership rules
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:65-67
  evidence: N1 menyebut revokasi family yang ada dan menyatakan tidak perlu call site baru. Di `auth.service.ts:294-317`, logout yang ada memerlukan refresh-token `jti`, mengunci account, mencabut family, lalu mengantrekan job. Endpoint OIDC hanya memiliki `sid` dan `erp_family_id` dari `SsoSession`; tidak ada helper revokasi berdasarkan family yang dapat dipakai ulang. T6 hanya memperbarui tes call-site secara kondisional.
  fix: Rencanakan jalur revokasi family yang mengunci account dan mengantrekan job setelah commit. Jadikan pembaruan `revocation-call-sites.test.ts` wajib, dan tambahkan pemeriksaan race dengan refresh.
- id: F3
  severity: medium
  rule: BR20; feature-plan Task rules §3
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:46,63-67
  evidence: BR20 mengizinkan `exp` yang sudah lewat, tetapi tes T5 hanya menyebut hint valid tanpa menyatakan `exp` sudah lewat. ID token berlaku 300 detik (`token.service.ts:38`), sehingga tes yang hanya memakai token baru tidak membuktikan logout tetap bekerja setelah token kedaluwarsa.
  fix: Tambahkan kasus positif dengan `exp` lampau dan `iat` masih dalam 24 jam, serta pertahankan kasus penolakan `iat` lebih dari 24 jam.
- id: F4
  severity: medium
  rule: feature-plan Checklist; konsistensi kontrak dan Verification
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:47
  evidence: T6 mengharapkan `drp:unknown` menghasilkan 400. Tes API yang ada menyatakan unknown permission menghasilkan 422 (`apps/api/src/test/rbac/role.route.test.ts:90-92`), sesuai pola `ValidationError` di `role.service.ts:128-129`.
  fix: Selaraskan AC26 dan Verification dengan 422, atau rencanakan perubahan status API secara eksplisit beserta alasannya.
- id: F5
  severity: medium
  rule: feature-plan Checklist — QA report scope
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:55-56,98
  evidence: Execution Context dan tugas QA hanya mencakup AC23–AC36 serta BR15, BR18–BR20. README SSO menetapkan QA report mencakup AC1–AC22, AC23–AC36, dan BR1–BR20 (`docs/modules/sso/README.md:234`).
  fix: Salin scope QA dari README ke plan, atau perbarui scope README terlebih dahulu dengan alasan bahwa QA ini hanya mencakup delta.
- id: F6
  severity: low
  rule: feature-plan Task rules §7
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:45
  evidence: T4 mengubah `claims_supported`, tetapi tes discovery saat ini hanya memeriksa metadata protokol dan `scopes_supported`; tidak ada assertion untuk daftar `claims_supported` (`apps/api/src/test/oidc/discovery.test.ts:16-30`). Verification T4 hanya menjelaskan daftar klaim token.
  fix: Tambahkan assertion discovery yang memverifikasi `app_permissions` terdaftar, serta klaim yang memang didukung tetap tercantum.
- id: F7
  severity: low
  rule: feature-plan Verification; ketepatan pemeriksaan dokumen
  path: docs/plans/2026-11-17-sso-satellite-permissions.md:53
  evidence: Perintah `grep -rn "Delivery Resource Planning" docs` tidak akan mencetak hanya berkas sejarah. Teks itu masih ada di README SSO dan plan, selain baris konteks produk yang sedang diubah (`docs/modules/sso/README.md:65,304,346`).
  fix: Batasi pencarian ke sumber kanonis yang harus berubah, atau nyatakan secara eksplisit berkas historis yang boleh mempertahankan istilah lama.

Coverage: Membaca AGENTS.md, flow §5–§7, feature-plan skill, plan lengkap, bagian yang diminta dari dokumen SSO/RBAC/ADR, registry dan tes levels/dependencies, skema integration client, implementasi OIDC token/discovery/routes/session queue, auth refresh-family revocation, tes OIDC/RBAC/arch yang relevan, permission scopes FE, serta skrip package. Memeriksa AC23–AC36 dan BR15, BR18–BR20.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau implementasi DRP di repositori lain.
## Dispositions

- F1 (high): accepted. T1 depends on T2 (self-review); T3 (hand-off) depends on T1 and records
  the contract SHA; T4 and T9 depend on T3.
- F2 (medium): accepted. N1 names the new revocation path: `lockAccountSessions`, family revoke in
  one transaction, `enqueueEndSsoSessions({ kind: "family", fid })` after the commit; T5 owns the
  mandatory `revocation-call-sites.test.ts` update and a race test with refresh.
- F3 (medium): accepted. T5 adds the positive case with a past `exp` and an `iat` 1 h old.
- F4 (medium): accepted. AC26 and T6 expect 422 `VALIDATION_ERROR`, the existing behavior
  (`apps/api/src/test/rbac/role.route.test.ts:90-92`). README AC26 aligned (an example corrected
  to the code; the rule BR18 does not change).
- F5 (medium): accepted. QA tasks and Execution Context copy the README QA scope (AC1–AC36,
  BR1–BR20).
- F6 (low): accepted. T4 asserts `claims_supported`.
- F7 (low): accepted. T13 greps only `docs/product-context.md`.
