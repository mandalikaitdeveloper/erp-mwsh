# Design review r10 — wo-single-approval

Reviewed commit: 38ad3126 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Ada tiga temuan medium: trigger biaya/PPN belum menetapkan serialisasi saat transaksi bersamaan, kontrak API belum menyebut bentuk request dan response lengkap, dan kriteria uji tidak mencakup kegagalan gate saat approve. Disposisi r1–r9 yang diterima sudah tercermin; temuan BR6 r6 yang ditolak tidak dibuka kembali.

Findings:
- id: F1
  severity: medium
  rule: D13, D14
  path: docs/modules/purchase/wo-single-approval/data.md:13,27-28
  evidence: Trigger deferred memeriksa flag dan charge saat commit, tetapi desain tidak mengunci PO saat memeriksa. Skenario: transaksi A mengaktifkan `no_additional_charges`; transaksi B menambah charge. Masing-masing dapat melihat perubahan transaksi lain belum commit, lalu keduanya commit dalam keadaan bertentangan. AC14 hanya menguji satu insert SQL langsung.
  fix: Tetapkan trigger mengunci baris PO terdampak sebelum memeriksa invariant. Tambahkan uji dua transaksi bersamaan untuk kedua konflik flag-charge.

- id: F2
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:10-15
  evidence: Baris endpoint hanya menyebut perubahan sebagian, seperti `idempotency_key` atau flag. Kontrak tidak menamai schema request/response, tidak mencantumkan `expected_version`, dan tidak merinci kode error lama untuk submit, approve, amend, draft replace, serta financial edit. Baris 3 menyatakan file ini menamai schema.
  fix: Cantumkan schema shared tiap endpoint, field request lengkap, response DTO, status HTTP, dan seluruh kode error yang dapat dikembalikan.

- id: F3
  severity: medium
  rule: T02
  path: docs/modules/purchase/wo-single-approval/README.md:84,105
  evidence: BR5 mewajibkan gate saat submit dan approve. AC6 hanya menguji submit tanpa perubahan; tidak ada kriteria approve atas PO pending yang tidak lengkap, termasuk status PO, approval row, atau nomor setelah 422.
  fix: Tambahkan AC dan uji service/route untuk approve yang gagal `PO_INCOMPLETE`; pastikan PO tetap `PENDING_APPROVAL` tanpa perubahan keputusan atau nomor PO.

- id: F4
  severity: low
  rule: H06
  path: docs/modules/purchase/wo-single-approval/README.md:136
  evidence: “amend needs a new key” muncul dalam kalimat perubahan request, setelah `idempotency_key` dibahas. `key` dapat dibaca sebagai idempotency key atau permission key `amend`.
  fix: Tulis eksplisit bahwa amend memakai permission key baru `purchase:po:<category>:amend`.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima module docs; hierarki approval purchase; legacy `business-flow.md` §§2, 4, 5, 6; rule catalogs backend/frontend; Codebase findings pada Prisma schema, helper WO, candidate route/service, approval service, PO service, amend route, shared PO schema, dan permission registry; seluruh review r1–r9 beserta disposisi. Integritas: idempotensi diperiksa; race ditemukan pada F1; N+1 tidak ditemukan pada bulk set-based flow. OWASP: A01/API1/API5/API7 diperiksa pada scope dan permission; A02/API8 pada konfigurasi flag; A03 n/a tanpa dependency; A04 n/a tanpa perubahan kriptografi; A05 diperiksa pada SQL trigger; A06/API6 diperiksa pada abuse cases dan keputusan SoD; A07/API2 n/a tanpa perubahan autentikasi; A08 pada activity log dan history; A09 pada logging; A10 pada kontrak error; API3 pada schema/DTO; API4 pada batas bulk 100; API9 n/a tanpa route publik/integrasi; API10 n/a tanpa API pihak ketiga.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Review mencakup desain dan bukti kode yang diminta; implementasi serta perilaku trigger di database belum diuji.

## Dispositions

- F1 accepted: the trigger locks the PO row before its check; services already lock it first. AC14 adds a two-transaction race test for both conflicts.
- F2 accepted: api.md names the request schema of each changed endpoint, the new fields, the response change, the new errors with HTTP status and code (`PO_CHARGE_CHOICE_CONFLICT` named), and the existing codes that stay.
- F3 accepted: AC19 covers approve of an incomplete pending PO.
- F4 accepted: H06 row names the permission key `purchase:po:<category>:amend`.
