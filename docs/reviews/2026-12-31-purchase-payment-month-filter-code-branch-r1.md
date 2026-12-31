# CODE review r1 (whole branch) — Purchase Payment month filter

Reviewed commit: `e7da85714` · Reviewer: Codex CLI 0.179.0, `gpt-6.1-sol`, effort high

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan high atau medium pada kontrak lintas lapisan dan implementasi filter bulan. Ada satu ketidaksesuaian low pada deskripsi Postman.
Findings:

- id: F1
  severity: low
  rule: module-documentation §2
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:27914
  evidence: '[Certain] Deskripsi lama pada request yang diperbarui masih menyatakan “Active payment rows”. Dengan paid_month=2026-12, pembayaran CANCELLED pada Desember juga dikembalikan. listPayments tidak membatasi status; api.md dan tes AC41 juga mencakup pembayaran tersebut.'
  fix: 'Ubah deskripsi menjadi “Active and cancelled payment rows of the filtered PO set.” Jelaskan bahwa paid_month membatasi paid_on.'

Coverage:

- Seluruh `code-branch.diff`, termasuk perubahan kode, tes, dokumentasi, Postman, PRD, dan rekaman review.
- Kontrak `packages/shared/src/purchase/payment/payment.schema.ts`; route, controller, schema re-export, dan service API.
- `payment-search.ts`, `payment-page.tsx`, `payment-filters.tsx`, query factory, service web, dan primitive `MonthPicker`.
- README BR25–BR29 dan AC37–AC45; tabel API; Elements dan state URL UI; seluruh plan.
- L698, baris indeksnya, tambahan `frontend-ui/SKILL.md`, review track, dan kedua security evidence.
- AGENTS.md, CLAUDE.md, product context, kedua katalog aturan, skill review, module-documentation, writing-standard, dan bagian DESIGN terkait.

Coverage (owasp.md):

- Idempotency: n/a: perubahan hanya pada pembacaan.
- Race conditions: not found: snapshot konsisten; kondisi bulan rows dan total identik; cache memuat filter.
- N+1: not found: tidak ada query atau request baru per baris.
- A01 Access control / API1 / API5 / API7: not found: guard eksplisit dan scope kategori tetap berlaku. Tenant isolation n/a, S09.
- A02 Misconfiguration / API8: n/a: konfigurasi keamanan tidak berubah.
- A03 Supply chain: n/a: dependensi tidak berubah.
- A04 Cryptography: n/a: kredensial dan kriptografi tidak berubah.
- A05 Injection: not found: SQL menggunakan parameter Prisma; label dirender sebagai teks.
- A06 Insecure design / API6: not found: agregasi bulan dihitung server sesuai BR26.
- A07 Authentication / API2: n/a: autentikasi tidak berubah.
- A08 Data integrity: n/a: tidak ada perubahan data tersimpan.
- A09 Logging and alerting: n/a: logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found: validasi API menolak bulan salah; parser web membuang nilai tidak valid.
- API3 Object properties: not found: respons tetap; parameter endpoint memakai schema strict.
- API4 Resource consumption: not found: pagination tetap dibatasi; tidak ada query tambahan. Gap timeout database tetap terdokumentasi.
- API9 Inventory: found: deskripsi Postman tidak tepat, F1; endpoint dan parameter bulan tersedia.
- API10 Third-party APIs: n/a: tidak ada integrasi eksternal baru.

Limitations: Review statis tanpa perubahan berkas, git, tes, gate, atau browser. Identitas commit dan pemisahan commit c91688589/e7da85714 tidak diverifikasi; pemeriksaan menggunakan diff gabungan. Rekaman FE r2 tidak tersedia di checkout; status persetujuannya mengikuti informasi pengguna.

## Disposition

- F1: accepted, fixed in `ccfa74855`. The text names active and cancelled payments and `paid_month`.
