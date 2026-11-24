# CODE review branch r1 slice 4 — data-retention

Reviewed commit: 4b037897f (slice 4 of git diff 59e347b2e..4b037897f, `/tmp/data-retention/review-branch-4.diff`) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium. Ada tiga temuan low tentang batas validasi form dan konsistensi dokumentasi.

Findings:
- id: F1
  severity: low
  rule: FF05
  path: docs/modules/activity-log/ui.md:49
  evidence: Wireframe menyebut input 365–36500, tetapi `FormSchema` di `clean-dialog.tsx:34–39` hanya menetapkan minimum 365. Nilai di atas 36500 dapat membuka konfirmasi dan dikirim sebelum server menolaknya dengan 422.
  fix: Tambahkan batas maksimum 36500 dan pesan validasinya pada form, atau ubah wireframe agar sesuai perilaku yang dimaksud.
- id: F2
  severity: low
  rule: module-documentation §3
  path: docs/modules/activity-log/ui.md:26
  evidence: Kolom `Status` memakai `changed: implemented`; baris formulir di baris 81 memakai nilai yang sama. Aturan dokumentasi menetapkan nilai status `implemented`, `planned (<plan path>)`, atau `removed`.
  fix: Gunakan `implemented` pada kolom status dan jelaskan perubahan di teks deskriptif.
- id: F3
  severity: low
  rule: module-documentation §1
  path: docs/modules/activity-log/api.md:14
  evidence: Batas hari 365–36500 dan pesan validasi diulang di API docs, sementara BR5 dan kontrak bersama sudah menetapkan fakta tersebut; batas juga muncul di flow dan wireframe.
  fix: Simpan batas dan pesan pada satu lokasi kanonis, lalu tautkan dari bagian lain.

Coverage:
- Files: `AGENTS.md`, `CLAUDE.md`, plan Change brief/Tasks/Notes/Ownership/Ledger, seluruh file slice yang diminta, dan diff slice. Saya juga membaca review FE r1 dan review BE r1 a/b/c serta r2/r3.
- Cross-check kode: activity-log schema, controller, service, queue, processor, dialog; SSO reconciler; sheet cleanup processor/queue dan layanan FG, RM, supplier; worker registration; Postman clean item.
- Requirements: BR1–BR9, AC1–AC16, AB1–AB4, SSO BR31/AC57–AC60/AB18, ADR 0011, status PRD, consumer rule, bounds/pesan, cron/job IDs, lock/TTL, batch, ConfirmDialog, serta validitas contoh Postman. Contoh Postman memakai `mode: "olderThan"` dan `days: 365`; item “Purge All” sudah dihapus.
- Integrity: **Idempotency — tidak ditemukan masalah**; pengulangan prune tidak menghapus ulang baris, dan update SSO memakai `ended_at: null`. **Race — tidak ditemukan masalah**; skenario lock dipegang job lain membuat job skip, dan kehilangan lock menghentikan batch berikutnya. **N+1 — tidak ditemukan masalah**; tiap batch memakai query terbatasi, tanpa query per baris.
- OWASP: **A01/API1/API5/API7 — tidak ditemukan masalah**; izin route dan tidak adanya URL masukan pengguna diperiksa. **A02/API8 — tidak ditemukan perubahan konfigurasi terkait. A03 — n/a**, tidak ada dependensi baru pada slice. **A04 — n/a**, tidak ada perubahan kriptografi atau kredensial. **A05 — tidak ditemukan masalah**, SQL SSO memakai tagged template. **A06/API6 — tidak ditemukan masalah**, abuse cases dan alur pembersihan diperiksa. **A07/API2 — n/a**, mekanisme autentikasi tidak berubah. **A08 — tidak ditemukan masalah baru**, update sesi bersyarat dan penghapusan memakai cutoff. **A09 — tidak ditemukan masalah baru**, tidak ada data sensitif baru pada log. **A10 — tidak ditemukan masalah**, job tak dikenal ditolak. **API3 — tidak ditemukan perubahan properti objek. API4 — ditemukan risiko worker yang sudah diterima pada review track:** prune mengulang batch sampai kosong, tetapi ukuran tiap batch dan pemeriksaan lock dibatasi. **API9 — tidak ditemukan route baru;** queue terdaftar dan Postman diperbarui. **API10 — n/a**, tidak ada panggilan API pihak ketiga baru.
- Aturan dan checklist: katalog backend/frontend, checklist backend-code-review/backend-security-review/frontend-code-review, module-documentation, serta testing policy.

Limitations: **[Certain]** Saya tidak menjalankan tes atau gate sesuai instruksi. Hasil O7 yang diberikan pengguna menjadi bukti verifikasi; saya tidak menjalankannya ulang.
## Dispositions

- F1 (low): ACCEPTED, same fix as slice 1 F1 (form maximum).
- F2 (low): ACCEPTED. `ui.md` status cells use `implemented`.
- F3 (low): ACCEPTED. The 365..36500 range and its messages stay in README BR5; `api.md`, `flow.md`, and the wireframe link to BR5.
