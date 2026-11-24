# Design review r1 — wo-signature

- Reviewed SHA: 6a1116ad13bbef149fc3af3230c63a057b74c684
- Reviewer: codex:gpt-6-luna, effort high, read-only (`codex exec -s read-only`)
- Author: claude:claude-opus-5-5
- Date: 2026-11-23

## Reply

Verdict: REVISE

Summary: [Certain] Desain fingerprint melewatkan perubahan alasan koreksi yang tampil pada Recommendation. Desain sign tanpa lock memakai unique index dan guarded update untuk race antartanda tangan; BR19 menangani perubahan konten sebelum fingerprint dihitung.

Findings:
- id: F1
  severity: medium
  rule: BR9
  path: docs/modules/forecast/wo-signature/flow.md:41
  evidence: Format fingerprint hanya memuat `corr|<rm_id>|<quantity or null>`. `saveCorrectionWithClient` mengubah `reason` meski kuantitas tetap (`apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts:181-198`), dan tabel Recommendation menampilkan alasan itu (`apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:253-256`). Jika alasan berubah dari “A” ke “B” dengan kuantitas tetap, tampilan berubah tetapi fingerprint tetap sama dan sign-off tetap `VALID`.
  fix: Sertakan alasan koreksi dalam baris fingerprint dan tambahkan acceptance criterion untuk perubahan alasan saja.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, kelima dokumen `docs/modules/forecast/wo-signature/`, baris cross-link pada empat dokumen target, katalog aturan backend dan frontend, `docs/DESIGN.md` bagian screen patterns, serta sumber kode terkait signature, Work Order, correction, scope, approval, permission, dan print.

### Coverage (owasp.md)
- Idempotency: not found — sign/revoke tidak memosting stok, uang, atau nomor dokumen; desain mendefinisikan replay sebagai 409 dan mencantumkan uji paralel.
- Race conditions: not found — desain memakai partial unique index, guarded update dengan pemeriksaan count, dan BR19. Implementasi baru belum ada untuk diverifikasi.
- N+1: not found — desain menetapkan query set-based per unit; pemeriksaan implementasi dan hitungan query tidak dilakukan.
- A01 Access control / API1 / API5 / API7: not found — desain menetapkan permission per endpoint dan `forbidActAs`; tidak ada URL dari pengguna atau scope tenant.
- A02 Misconfiguration / API8: n/a — desain tidak mengubah konfigurasi transport atau keamanan aplikasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: not found — desain memakai URL S3 presigned dan snapshot signature; tidak mengubah secret atau autentikasi.
- A05 Injection: not found — tidak ada input URL dari pengguna; desain print perlu memakai nilai signature dari API.
- A06 Insecure design / API6: found — F1: alasan koreksi yang terlihat tidak masuk fingerprint.
- A07 Authentication / API2: n/a — desain tidak mengubah login, refresh, atau credential.
- A08 Data integrity: found — F1 membuat isi Recommendation dapat berubah tanpa menandai sign-off sebagai stale.
- A09 Logging and alerting: not found — desain mensyaratkan activity log untuk sign dan revoke; alerting tidak memiliki aturan repo.
- A10 Exceptional conditions: not found — desain mencantumkan error 403, 404, 409, dan 422; implementasi belum diverifikasi.
- API3 Object properties: not found — desain menempatkan identitas signer pada token dan melarang field asing.
- API4 Resource consumption: not found — endpoint membaca satu unit atau daftar approver; batas dan biaya query belum diverifikasi pada implementasi.
- API9 Inventory: n/a — tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga baru.

Limitations: Ini review DESIGN pada commit `6a1116ad13bbef149fc3af3230c63a057b74c684`. Saya tidak membaca plan karena target menetapkan `-` pada tahap DESIGN, dan tidak menjalankan tes atau gate sesuai instruksi. Implementasi, migrasi, dan perilaku runtime belum tersedia untuk diverifikasi.

## Dispositions

- F1: accepted. `rm_recommendation_corrections.reason` and `prodev_recommendation_corrections.reason` exist (`schema.prisma:1038`, `:1205`), and the Recommendation shows the reason. Fix: flow.md line format adds `<reason or null>`; README BR9 names quantity and reason; new AC35.

## Candidate lessons

- A content fingerprint must cover every field the screen shows, not only the quantity fields. Fixed in design; no incident in code, so no lesson file.
