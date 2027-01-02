# Review CODE r1-A: PO arrival estimate by lead time segments

Reviewer: codex:gpt-6-luna high (read-only) · Reviewed commit: `860d1f05d` · Range: `d284b821c..860d1f05d`

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: total kedatangan tidak mengikuti BR10 ketika tanggal kedatangan mendahului tanggal PO. Saya tidak menjalankan tes atau gate, sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: BR10
  path: apps/api/src/modules/application/purchase/internal/po-arrival-segments.shared.ts:33
  evidence: BR10 menyatakan total tetap `D4 − D0`, tetapi `daysBetween` membatasi semua rentang minimum 0 dan dipakai untuk `total_days` pada baris 83. Jika D0 = 10 Jan dan D4 = 1 Jan, hasil total menjadi 0, bukan −9.
  fix: Batasi nilai minimum 0 hanya untuk segmen. Hitung `total_days` langsung sebagai selisih D4 − D0, lalu selaraskan skema dan tes batas agar menerima perilaku BR10.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh modul README, UI, API, flow, dan plan; seluruh berkas backend/shared dalam diff; tes chain, detail, dan schema; bukti backend security beserta blok OWASP; aturan backend dan testing policy. Memeriksa tiga kelas integritas: idempotensi tidak berlaku karena perubahan ini hanya menambah pembacaan; race condition tidak ditemukan pada jalur perubahan; N+1 diperiksa melalui query batching dan tes AB3.  
Limitations: `team:whoami` gagal karena `origin/staging` tidak terjangkau. Tes dan gate tidak dijalankan sesuai instruksi. Keputusan frontend dibatasi pada temuan high severity.