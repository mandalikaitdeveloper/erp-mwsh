# CODE review r1: PO draft form leads the buyer to each unfilled field

Date: 2026-12-31 · Plan: `docs/plans/2026-12-31-po-draft-required-fields.md` · Reviewed commit: `d2d8808b49ef0795ee6c1a287a297bb3fa4215e9` · Range: `a18225ca55..d2d8808b49ef0795ee6c1a287a297bb3fa4215e9`
Builder: claude:claude-opus-5-6 · Reviewer: codex:gpt-6-luna high (`codex exec -s read-only`), chosen by the user
Result: APPROVED (2 slices, 1 low finding). Candidate lessons: none.

## Dispositions

- F1 (slice b, low): accepted and fixed. `liveBlockers` now reads a number only when `completeNumericText`, the rule of the save, accepts the text and the value is finite. The rule also covers the term percent and the exchange rate. Three new tests failed first.
- Not a finding, same commit: the focus of a blocker action moved to `use-blocker-focus.ts`, because `po-editor.tsx` had passed 400 lines (F003).

## Slice a

Verdict: APPROVED
Summary: [Likely] Error form dan server dipetakan ke field atau pesan, lalu fokus menunggu fieldset aktif. Kunci submit tetap mencakup validasi hingga respons; tidak ditemukan masalah idempotency, race, atau N+1 pada cakupan diff ini.

Findings:
- none

Coverage: [Certain] Membaca diff slice, `use-refused-save.ts`, `use-focus-first-error.ts`, `use-draft-action.ts`, `po-editor.tsx`, editor termin dan biaya, tes PO, schema form, hook error, DatePicker, aturan FE, DS-O04/DS-M06, kebijakan tes, plan, dan bukti security. Memeriksa feedback save ditolak, fokus setelah fieldset aktif, pesan ganda, perilaku QC, serta error list dan row.

- Idempotency: not found — submit tetap memakai command outcome layer; tidak ada perubahan key atau payload.
- Race conditions: not found — lock `useDraftAction` mencakup validasi sampai respons; tidak ada perubahan write backend.
- N+1: not found — diff tidak menambah pemanggilan API per row atau loop berisi await.
- A01 Access control / API1 / API5 / API7: n/a — route, otorisasi, scope objek, dan outbound URL tidak berubah.
- A02 Misconfiguration / API8: n/a — konfigurasi transport dan server tidak berubah.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — token dan operasi kriptografi tidak berubah.
- A05 Injection: not found — pesan dirender sebagai teks React; tidak ada HTML mentah atau URL dari input.
- A06 Insecure design / API6: not found — alert blocker tetap hanya petunjuk UI; server tetap memutuskan kelengkapan.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: n/a — tidak ada perubahan backend atau mutasi data.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found — kegagalan field terlihat inline atau lewat pesan; jalur `finally` melepas lock.
- API3 Object properties: n/a — request body dan kontrak tidak berubah.
- API4 Resource consumption: n/a — tidak ada endpoint, query, atau pekerjaan baru.
- API9 Inventory: n/a — route dan inventaris API tidak berubah.
- API10 Third-party APIs: n/a — integrasi pihak ketiga tidak berubah.

Limitations: Saya tidak menjalankan tes, gate, atau browser sesuai instruksi. Hasil tes dan scan security hanya diperiksa dari catatan plan dan berkas evidence, bukan dijalankan ulang.

## Slice b

Verdict: APPROVED
Summary: Tidak ada temuan high atau medium. Ada satu kasus tepi ber-severity low: angka eksponen dapat membuat blocker baris hilang sebelum payload ditolak.

Findings:
- id: F1
  severity: low
  rule: FF05
  path: apps/web/src/features/purchase/po/po-live-blockers.ts:10
  evidence: Input qty `"1e309"` dan harga `"10"` membuat `Number(qty) > 0` bernilai true, sehingga blocker `LINES_INCOMPLETE` hilang. `toPurchaseOrderRequest` menolak format eksponen, jadi simpan gagal dan nilai itu belum memenuhi gerbang server.
  fix: Pastikan teks angka cocok dengan format desimal yang diterima converter dan nilainya finite sebelum menganggap qty atau harga valid.

Coverage: Berkas yang ditinjau: `po-live-blockers.ts`, `po-field-focus.ts`, `po-draft-requirements.tsx`, `po-editor.tsx`, `po-live-blockers.test.ts`, `draft-po-management/ui.md`, referensi completeness/blocker API, defaults, dan blocker text. Persyaratan: lima penyebab blocker, baseline setelah reset dan reload, urutan simpan sebelum submit, fokus termin, `useDeferredValue`/L698, serta desain DS-O04 dan DS-M06.

- Idempotency: not found — submit tetap memakai command outcome layer dan guard `useDraftAction`.
- Race conditions: not found — tidak ada perubahan tulis backend atau operasi bersamaan baru.
- N+1: n/a — tidak ada query atau panggilan API per baris.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada perubahan route, otorisasi, objek API, atau URL fetch.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi keamanan.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — tidak ada perubahan token, rahasia, atau kriptografi.
- A05 Injection: not found — perubahan memakai teks React dan tidak menambah HTML mentah atau SQL.
- A06 Insecure design / API6: not found — validasi klien hanya mengatur tampilan; server tetap menentukan hasil submit.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: n/a — tidak ada perubahan persistensi atau mutasi backend.
- A09 Logging and alerting: n/a — logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found — penolakan simpan tetap ditangani sebagai error form atau toast.
- API3 Object properties: n/a — body dan kontrak API tidak berubah.
- API4 Resource consumption: n/a — tidak ada endpoint, loop query, atau beban baru.
- API9 Inventory: n/a — route publik tidak berubah.
- API10 Third-party APIs: n/a — integrasi pihak ketiga tidak berubah.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Klaim reproduksi RED diperiksa melalui ledger pada plan; hasilnya tidak dieksekusi ulang.
