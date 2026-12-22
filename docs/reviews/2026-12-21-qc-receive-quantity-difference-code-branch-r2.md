# CODE review branch r2: QC receive quantity difference

- Stage: CODE whole branch (Full, team mode, T24), round 2 (fix check of round 1)
- Reviewed commit: `2897a2b88` (diff `4498d1071..2897a2b88`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only`, new session
- Author: Claude Code (`claude-opus-5-5`)
- Verdict: REVISE. Round 1 F1–F6, F8–F10, F12, F13, and F15 are closed. F7, F11, and F14 stay open in part; F16, F17, and
  F18 are new. The reviewer replied in Indonesian; the full reply is at the end.

## Findings and dispositions

| ID | Severity | Rule | Finding | Disposition |
|---|---|---|---|---|
| F16 | high | FQ01 | The extracted `receiveDocumentProblems` is a pure exported function without a `test:logic` test; AC33 runs in `test:ui` only | Accepted. The function moves to `incoming-forms.ts` (the pure helpers of the feature) with a structural parameter type; `receive-documents.tsx` is back to its base content. Four tests in `incoming-forms.test.ts` → `receiveDocumentProblems (final-decision BR24)`: RED first ("is not a function", 4 fail), then green (38 pass). Mutations, each restored from a copy: stored Surat Jalan ignored → 1 fail; stored Packing List ignored → 1 fail; stored SJ number message off → 1 fail |
| F7 | low | BR4, AC8 | "one bell notification per receipt" also covers a receipt without a difference | Accepted. README purpose and PRD row: one notification per recipient for a receipt with at least one difference |
| F11 | low | BR4 | `notification/flow.md` Retry cell still says "with the payment" | Accepted. "with the transaction of its caller (the payment, the count, or the receive)" |
| F14 | low | BR3, AC19, DS-W03 | ui.md States row puts the form message on a reload too; the code only hides the question there | Accepted. Two rows: a reload while the question is open and no request runs closes the question with no message; a late 422 of older versions shows the form message |
| F17 | medium | flow §7, `.agents/prompt-review.md` | The r1 record holds a table, not the full reply | Accepted. The r1 record now ends with the verbatim reply; this record does too |
| F18 | low | – | The F12 disposition cell has an unescaped `\|` | Accepted. Escaped |

## Checks after the fixes

- `bunx vitest run --config vitest.logic.config.ts src/test/qc/incoming/incoming-forms.test.ts` (apps/web): 38 pass
- See the T24 ledger row for the web typecheck, the qc/incoming UI tests, and the conventions check on the fix commit.

No lesson: F16 repeats FQ01 for one moved function; F17 is a one-off record slip (the rule exists in `.agents/prompt-review.md`).

## Reviewer reply (verbatim, Indonesian)

````text
Verdict: REVISE
Summary: [Certain] F1–F6, F8–F10, F12, F13, dan F15 sudah selesai. F7, F11, dan F14 masih menyisakan ketidaksesuaian dokumentasi. Ekstraksi validasi dokumen juga belum memenuhi FQ01.

Findings:
- id: F16
  severity: high
  rule: FQ01
  path: apps/web/src/features/qc/incoming/components/receive-documents.tsx:20-29
  evidence: [Certain] `receiveDocumentProblems` kini merupakan fungsi murni yang diekspor. Tidak ada tes fungsi tersebut dalam `test:logic`. AC33 dan bukti mutasinya menggunakan `incoming-receive-dialog.test.tsx:174`, yang dikecualikan oleh `vitest.logic.config.ts:7-11`.
  fix: Tambahkan tes `.test.ts` untuk validasi Packing List, nomor SJ, tanggal SJ, berkas SJ, dan dokumen tersimpan. Pertahankan AC33 sebagai tes integrasi UI.

- id: F7
  severity: low
  rule: BR4, AC8
  path: docs/modules/qc/receive-quantity-difference/README.md:13-14
  evidence: [Certain] Kalimat `get one bell notification per receipt` masih mencakup penerimaan tanpa selisih. AC8 pada baris 155 menyatakan tidak ada notifikasi ketika seluruh jumlah sesuai. `incoming.receive.service.ts:361-368` memeriksa `hasDifference`.
  fix: Nyatakan satu notifikasi per penerima untuk setiap receipt yang memiliki minimal satu selisih.

- id: F11
  severity: low
  rule: BR4
  path: docs/modules/notification/flow.md:79
  evidence: [Certain] Kolom Trigger sudah mencakup ketiga kejadian. Kolom Retry masih menyatakan `it commits or rolls back with the payment`. Notifikasi QC mengikuti transaksi penerimaan atau penghitungan masing-masing.
  fix: Nyatakan bahwa `notifyAccounts` mengikuti commit atau rollback transaksi pemanggilnya.

- id: F14
  severity: low
  rule: BR3, AC19, DS-W03
  path: docs/modules/qc/receive-quantity-difference/ui.md:118
  evidence: [Certain] Baris States menjanjikan pesan perubahan data ketika versi berubah setelah dialog terbuka. `incoming-receive-dialog.tsx:174-178` hanya menyembunyikan pertanyaan tersebut. Pesan muncul untuk respons 422 kedaluwarsa pada baris 228–230. Tes baris 760–770 membuktikan penutupan dialog tanpa memeriksa pesan.
  fix: Pisahkan kedua keadaan. Dokumentasikan penutupan pertanyaan saat reload dan pesan form khusus untuk respons 422 kedaluwarsa.

- id: F17
  severity: medium
  rule: flow §7, .agents/prompt-review.md Author response contract
  path: docs/reviews/2026-12-21-qc-receive-quantity-difference-code-branch-r1.md:8-30
  evidence: [Certain] Catatan ini merangkum jawaban reviewer menjadi tabel. Jawaban asli `code-branch-r1.out` juga memuat bukti per temuan, Coverage, dan Limitations. Bagian tersebut tidak tersimpan lengkap. `.agents/prompt-review.md:244-248` mewajibkan penyimpanan jawaban lengkap.
  fix: Simpan jawaban lengkap putaran pertama beserta bukti, cakupan, keterbatasan, dan disposisi setiap temuan.

- id: F18
  severity: low
  rule: -
  path: docs/reviews/2026-12-21-qc-receive-quantity-difference-code-branch-r1.md:27
  evidence: [Certain] Disposisi F12 menggunakan `|o--o{` tanpa escape dalam tabel Markdown. Karakter `|` tersebut memecah kolom disposisi.
  fix: Gunakan `\|o--o{` dalam sel tabel atau pindahkan notasi kardinalitas ke luar tabel.

Coverage: [Certain] Saya memeriksa seluruh 19 berkas dalam diff `4498d1071..2897a2b88`, jawaban reviewer pertama, dan seluruh disposisi F1–F15.

- F1–F3 memenuhi FT06, FA05, dan FA08/F003. Dialog memiliki 391 baris. Logika validasi yang dipindahkan tetap sama. F16 mencatat kekurangan tesnya.
- F4–F6 selaras dengan BR5, BR9, izin pembayaran, penerima QC, dan batas AC29 sebesar 7.920 serta 7.921.
- F8 mencatat environment BE dan FE. F9 menggunakan referensi 90 untuk penerimaan 110. F10 sesuai dengan kedua assertion flag.
- F12 menggunakan kardinalitas sumber opsional dan menjelaskan eksklusivitas sumber. F13 memperbaiki tautan plan, AB5, dan T18.
- F15 sesuai dengan batas gabungan lima berkas, `DOCUMENT_LIMIT_REACHED`, dan `QC_FG_QTY_NOT_WHOLE`.
- Idempotency, race condition, dan N+1 tidak menunjukkan regresi dalam delta.
- OWASP A01/API1/API5, A06/API6, A08, A10, API3, API4, dan API9 tidak menunjukkan masalah keamanan baru dalam perubahan yang diperiksa. A02/API8, A03–A05, A07/API2, A09, API7, dan API10 tidak memiliki perubahan operasional terkait.

Limitations: [Certain] Review dilakukan secara statis tanpa Git, tes, gate, browser, atau perubahan berkas. Saya menggunakan hasil pemeriksaan yang diberikan penulis. Saya tidak memverifikasi lingkungan BE secara langsung. Kegagalan migrasi terkait PostgreSQL 14.19 berada di luar delta. Suite API lengkap dan UI lengkap masih menunggu verifikasi sesuai catatan penulis.
````
