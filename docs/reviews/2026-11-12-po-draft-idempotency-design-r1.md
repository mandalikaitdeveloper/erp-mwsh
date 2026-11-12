# DESIGN review r1 — po-draft-idempotency

- Reviewed commit: fc5957dfbae744e43cfe102faedd21791c040ae4
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reply

Verdict: REVISE

Summary: [Certain] Dokumen menetapkan key wajib, replay, konflik, dan penguncian paralel sesuai keputusan pengguna. Namun, aturan agar replay tidak menulis activity log kedua belum menjelaskan sinyal yang harus diterima controller, padahal controller saat ini mencatat setiap respons sukses.

Findings:

- id: F1
  severity: medium
  rule: S02, S11, T08
  path: docs/modules/purchase/po-draft-idempotency/README.md:82
  evidence: BR5 mensyaratkan replay “writes no second activity log,” tetapi controller saat ini selalu menjalankan `logActivity` setelah `createDraft` berhasil (`apps/api/src/modules/application/purchase/po/po.controller.ts:42-43`). Pola Add To PO mengembalikan `replayed` dari service dan melewati log pada replay (`apps/api/src/modules/application/purchase/po/candidates/candidates.controller.ts:43-45`). Kriteria AC2 hanya memeriksa satu log setelah dua request; kriteria belum menetapkan pemeriksaan replay di service atau sinyal yang memungkinkan controller melewati log.
  fix: Tetapkan bahwa hasil service membawa status replay internal, controller hanya mencatat aktivitas saat request membuat PO baru, dan tes membuktikan replay ditandai serta tidak menambah log.

Coverage: Berkas yang diperiksa: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, empat dokumen fitur, `docs/modules/README.md`, kode route/controller/service PO, kode Add To PO, helper idempotency, model Prisma, shared schema, hook dan editor web, katalog backend/frontend, `docs/DESIGN.md`, serta `docs/conventions/testing-policy.md`. CodeGraph tidak tersedia karena worktree tidak memiliki indeks; saya membaca kode langsung.

- Idempotency (S11, T08, FS10): ditemukan. README menetapkan key, scope, hash, constraint, replay, konflik, tes paralel, dan key hook. Celah activity log tercatat di F1.
- Race conditions (D12–D14, T07): tidak ditemukan pada desain. BR7 dan AC4 menetapkan advisory lock, constraint unik, dan tes paralel.
- N+1 (D09, T09, FD06, FQ07): tidak ditemukan pada desain yang diperiksa; tidak ada pola query per baris yang diusulkan.
- A01 Access control / API1 / API5 / API7: ditemukan cakupan permission kategori dan pemeriksaan permission baca saat replay; isolasi tenant n/a menurut S09; SSRF n/a, tidak ada URL atau fetch baru.
- A02 Misconfiguration / API8: n/a, tidak ada perubahan konfigurasi atau route baru.
- A03 Supply chain: n/a, tidak ada perubahan dependensi.
- A04 Cryptography: n/a, tidak ada perubahan kredensial atau mekanisme kriptografi.
- A05 Injection: n/a, tidak ada SQL mentah, ekspor, HTML, atau header baru dalam desain.
- A06 Insecure design / API6: ditemukan abuse cases untuk submit ganda dan pemakaian ulang key; cakupan ini termasuk temuan F1.
- A07 Authentication / API2: n/a, tidak ada perubahan autentikasi.
- A08 Data integrity: ditemukan aturan transaksi PO dan key, serta masalah pencatatan replay pada F1.
- A09 Logging and alerting: ditemukan aturan activity log; replay berisiko mencatat aktivitas kedua seperti pada F1. Alerting tidak berubah.
- A10 Exceptional conditions: ditemukan perilaku 400, 403, dan 409 dalam kontrak desain; tidak ada perubahan penanganan stack trace atau pekerjaan fire-and-forget.
- API3 Object properties: ditemukan kontrak validasi shared dan response tanpa perubahan; key bukan otoritas actor atau nilai bisnis.
- API4 Resource consumption: n/a, desain tidak menambah beban atau batas permintaan baru.
- API9 Inventory: n/a, tidak ada route baru; dokumen menyebut pembaruan request Postman.
- API10 Third-party APIs: n/a, tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan mencakup desain dan kode terkait pada commit yang disebutkan; perilaku implementasi setelah perubahan belum diverifikasi.

## Dispositions

- F1: accepted. README BR5 now names the `{ data, replayed }` service result and the controller rule; AC2 checks the `replayed` flag (service test) and one `CREATE` log row.
