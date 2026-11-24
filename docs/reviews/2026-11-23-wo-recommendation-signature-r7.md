# Review r7 — wo-signature (image source rule delta)

- Reviewed SHA: 509426476e4ce96ea75222aa319f498ad1f82a8c (delta from 18553001e39b5f193067f31b0e75b81882a16b2b)
- Reviewer: codex:gpt-6-luna, effort high, read-only
- Date: 2026-11-24

## Reply

Verdict: APPROVED  
Summary: [Certain] Kode mengikuti aturan di `ui.md`; pengujian mencakup protokol halaman, skema URL, dan escaping atribut. Saya menemukan dua catatan lama yang masih menyebut aturan URL sebelumnya; keduanya berseverity rendah.

Findings:
- id: F1
  severity: low
  rule: FS03
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:111
  evidence: N8 menyebut URL `https:` atau “same origin”, padahal kode menerima URL `http:` lintas origin saat halaman menggunakan `http:`.
  fix: Perbarui ringkasan N8 agar mencerminkan aturan di `ui.md`.
- id: F2
  severity: low
  rule: FS03
  path: docs/reviews/2026-11-23-wo-recommendation-signature-fe-security.md:23
  evidence: Bagian “Checked” masih menyatakan URL `http:` lintas origin ditolak, bertentangan dengan catatan re-review baru di baris 14.
  fix: Selaraskan ringkasan “Checked” dengan aturan dan alasan keamanan pada re-review.

Coverage: Memeriksa delta kode, tes, aturan print di `ui.md`, bukti frontend security, baris QA R2-MINIO/Q1/Q10, dan ledger. Memastikan `safeSignatureSrc` menjadi pemeriksaan tunggal, URL print di-escape, serta tes mencakup semua cabang aturan.  
Limitations: Tidak menjalankan tes sesuai instruksi. Saya tidak mengulang pengujian MinIO di browser; hasil R2-MINIO diperiksa dari laporan QA.

## Dispositions

- APPROVED. F1 (low): plan N8 summary updated to the new rule. F2 (low): the FE security evidence Checked line updated to the new rule. Text only; no new round (review-loop step 6).
