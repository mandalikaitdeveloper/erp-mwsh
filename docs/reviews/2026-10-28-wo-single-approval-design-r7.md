# Design review r7 — wo-single-approval

Reviewed commit: d657d938 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Ada tiga temuan medium: replay belum terbukti tersimpan atomik, klaim kompatibilitas klien bertentangan, dan migrasi mengizinkan API lama melewati gate. Ada temuan low pada indeks, dokumentasi endpoint, dan ID keputusan SOP.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: docs/modules/purchase/wo-single-approval/data.md:12
  evidence: Desain mewajibkan menyimpan detail respons pertama dalam transaksi efek. Implementasi saat ini merakit detail setelah transaksi (`approval.service.ts:114-115,245-247`); desain belum menetapkan cara menyimpan respons lengkap sebelum commit.
  fix: Rakit detail melalui transaction client, simpan sebelum commit, lalu kembalikan respons tersimpan saat replay.

- id: F2
  severity: medium
  rule: H06
  path: docs/modules/purchase/wo-single-approval/api.md:34-40
  evidence: Baris 34–35 menyebut build web lama mendapat 400 tanpa `idempotency_key`. Baris 37–40 mengklaim build lama masih dapat submit, padahal build itu tak dapat mengirim flag pilihan dan gate meminta pilihan saat submit.
  fix: Tegaskan build lama hanya dapat menyimpan draft, bukan menerbitkan PO; wajibkan deploy API dan web yang kompatibel.

- id: F3
  severity: medium
  rule: -
  path: docs/modules/purchase/wo-single-approval/data.md:25
  evidence: Dokumen mengizinkan API lama tetap menulis selama migrasi. Gate kelengkapan hanya berada di service baru (`flow.md:66-70`); jalur submit dan approve API lama belum memanggilnya (`approval.service.ts:24-115,169-230`). Selama versi lama menerima trafik, PO tak lengkap masih dapat diterbitkan.
  fix: Tetapkan rollout yang menghentikan submit dan approve selama API bercampur versi, atau alihkan trafik hanya setelah semua instance memakai gate.

- id: F4
  severity: medium
  rule: D02
  path: docs/modules/purchase/wo-single-approval/data.md:12
  evidence: Model baru memiliki FK `po_id` dan unique scope/key, tetapi tidak menyebut indeks `po_id`. Rule D02 mewajibkan indeks FK; model pola yang dirujuk memilikinya (`schema.prisma:1212`).
  fix: Tambahkan `@@index([po_id])` ke definisi model.

- id: F5
  severity: low
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:13
  evidence: Satu baris menggabungkan `PUT/POST` untuk draft create, replace, dan charges-terms edit. Endpoint edit finansial memakai `PATCH /po/:slug/financials` (`po.route.ts:97`); metode dan path perubahan request tidak dapat ditentukan dari baris ini.
  fix: Pisahkan tiap endpoint menjadi baris dengan metode, path, permission, schema request, response, dan error.

- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:140-141
  evidence: `E (config)` dan `D (data)` bukan ID rule dalam katalog; katalog memakai ID seperti `E01–E05` dan `D01–D14`.
  fix: Ganti label dengan ID rule yang berlaku, atau `-` bila keputusan tidak terkait rule katalog.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; keputusan dan disposisi review r1–r6; `docs/modules/purchase/README.md`; legacy `business-flow.md` §§2, 4, 5, 6; katalog backend dan frontend; klaim kode pada Prisma, helper WO, candidate route/service, approval service, PO service, amend route, shared PO schema, dan permission registry. OWASP: idempotency ditemukan F1; race conditions tidak ditemukan selain risiko rollout F3; N+1 tidak ditemukan pada bulk set-based; A01/API1/API5/API7 tidak ditemukan pada kontrak scope dan permission; A02/API8 tidak ditemukan; A03 n/a tanpa perubahan dependensi; A04 n/a tanpa perubahan kriptografi; A05 tidak ditemukan pada desain SQL/print; A06/API6 menemukan risiko yang sudah diterima pengguna pada S14; A07/API2 n/a tanpa perubahan autentikasi; A08 tidak ditemukan selain risiko rollout F3; A09 tidak ditemukan pada activity log yang didokumentasikan; A10 tidak ditemukan pada kontrak error; API3 tidak ditemukan; API4 tidak ditemukan pada batas bulk 100; API9 n/a tanpa perubahan route publik/integrasi; API10 n/a tanpa perubahan API pihak ketiga.  
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tidak memeriksa topologi deployment; F3 mengikuti catatan migrasi bahwa API lama tetap menulis. Review terikat pada commit `d657d938`; implementasi perubahan belum ditinjau.

## Dispositions

- F1 accepted: the first call builds the PO detail with the transaction client before commit and stores it in `response` (data.md); `resolveDetail` gets a client parameter (today it runs after the transaction, `approval.service.ts:114-115`).
- F2 accepted: api.md says an old web build can save a draft but cannot publish (no `idempotency_key` → 400); deploy API and web together.
- F3 accepted: new BR15, two deploys. Deploy 1 keeps the flag `true`, so a mixed-version window still has an approver on every PO; deploy 2 turns it `false` after every instance runs the gate.
- F4 accepted: `@@index([po_id])` on `PurchaseOrderDecisionRequest` (D02).
- F5 accepted: api.md lists `POST /po` (201, `po.controller.ts:44`), `PUT /po/:slug`, `PATCH /po/:slug/financials` (`po.route.ts:91,96,97`) as separate rows.
- F6 accepted: SOP labels without a catalog rule use `-`.
