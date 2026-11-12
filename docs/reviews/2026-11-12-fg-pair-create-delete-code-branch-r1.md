# FG pair at create and delete option — CODE review branch r1 (whole branch, base 9628952e)

- Reviewed commit: 53df5bd2
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: APPROVED  
Summary: **[Certain]** Kontrak shared, route API, layanan web, hook, dan kontrol permission sesuai untuk create pasangan serta delete dengan opsi. Saya menemukan satu mismatch dokumentasi UI berprioritas rendah; tidak ada temuan high atau medium.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/inventory/fg/ui.md:97
  evidence: Dokumen menyebut pilihan RM memakai `SelectForm`, tetapi implementasi di `apps/web/src/features/inventory/fg/components/form/create-paired-rm-fields.tsx` memakai `Select` dan menyatakan pilihan itu bukan field form.
  fix: Ubah `SelectForm` menjadi `Select` agar dokumentasi sesuai implementasi.

Coverage:

### Coverage (owasp.md)
- Idempotency: not found — create FG dan delete tidak memposting stok, uang, atau dokumen; create dilindungi keunikan kode dan delete ulang gagal karena FG sudah di Trash.
- Race conditions: not found — create mengunci RM sebelum pemeriksaan dan tulis; delete mengunci FG lalu RM dalam transaksi. Ledger mencatat tes paralel create dan tes race delete.
- N+1: not found — pemeriksaan manual atas create, delete, dan pasangan RM tidak menunjukkan query per baris.
- A01 Access control / API1 / API5 / API7: not found — route memakai `requirePerm`; create memeriksa permission tambahan sesuai mode; UI memakai permission registry. Tidak ada URL dari input pengguna. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: n/a — perubahan tidak mengubah konfigurasi atau security headers; gap CSP aplikasi web yang sudah ada tetap dicatat di OWASP.
- A03 Supply chain: n/a — tidak ada perubahan dependensi; ledger mencatat tidak ada perubahan dependensi.
- A04 Cryptography: n/a — perubahan tidak menyentuh token, secret, atau penyimpanan kredensial.
- A05 Injection: not found — query SQL yang diperiksa memakai tagged template; log membersihkan karakter kontrol dari kode FG dan barcode RM.
- A06 Insecure design / API6: not found — opsi delete memakai default `true`, nilai query non-boolean ditolak, dan abuse case create/delete tercatat.
- A07 Authentication / API2: n/a — alur autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — create dan pairing berada dalam satu transaksi; pelepasan RM dan penghapusan item anchor group juga berada dalam transaksi. Outbox tidak tersedia (J02); sinkronisasi sheet dijalankan setelah commit.
- A09 Logging and alerting: not found — handler mutasi yang diperiksa menulis activity log dan nilai log dibersihkan. Aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — kegagalan pair dipetakan ke error aplikasi; konflik lock dipetakan ke 409.
- API3 Object properties: not found — body memakai schema shared; response delete memakai DTO; detail RM dibatasi oleh permission baca.
- API4 Resource consumption: not found — input pasangan dibatasi schema dan route pasangan membatasi body 4 KiB; tidak ada list atau loop baru.
- API9 Inventory: not found — route create dan delete tercatat di `api.md`; dua item Postman yang diminta memuat path, parameter, permission, dan hasil yang sesuai.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga baru; sinkronisasi Google Sheets berlangsung setelah transaksi.

Limitations: Saya tidak menjalankan tes, gate, atau Git sesuai instruksi. Pemeriksaan visual U-12–U-18 berstatus belum dijalankan; ledger menyebut pemeriksaan browser menunggu persetujuan. Saya menggunakan diff yang disediakan dan tidak dapat memverifikasi commit `53df5bd2` secara independen tanpa Git.
## Dispositions

- F1 (low, docs): confirmed. `ui.md` named `SelectForm`; the code uses a shadcn `Select`. Fixed in f30f3fb0 (docs only, no user stop: a low doc mismatch in a closed-gate finish).
