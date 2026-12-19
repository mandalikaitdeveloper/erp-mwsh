# CODE review be r2: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only (`codex exec -s read-only`)
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `4c0d9e946` (delta `6d587a21b..4c0d9e946 -- apps/api packages/shared docs/reviews docs/modules docs/lessons`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track be)
Verdict: REVISE (3 findings: 1 medium, 2 low)

## Reply

Verdict: REVISE

Summary: [Certain] Perbaikan produksi untuk batas foto, validasi NUL, dan kontrak API sudah sesuai. Namun, penggantian fixture F3 melemahkan pengujian replay AB26. Penundaan F7 dapat diterima untuk cakupan ini, dengan koreksi pada alasan teknisnya.

Findings:
- id: F11
  severity: medium
  rule: T05, T08, AB26, T9
  path: apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts:351-356,438-478,503-512
  evidence: [Certain] `storeAsOlder` hanya mengganti `idempotency_key` dan `request_hash`. Hasil pertama tetap berasal dari Hold dengan satu foto atau keputusan dengan lima foto. Baris 475 bahkan mengharapkan lima foto untuk replay permintaan enam foto. Regresi yang menolak hasil tersimpan dengan enam foto dapat lolos seluruh kasus tersebut. Tes rute juga hanya menguji replay Hold tanpa foto.
  fix: Bentuk fixture database dan `payload.result` yang sesuai dengan permintaan lama tanpa foto dan dengan enam foto. Pertahankan validasi produksi. Periksa kesetaraan respons pertama, jumlah foto, satu keputusan, dan replay kedua kasus melalui rute.

- id: F12
  severity: low
  rule: T06, BR48
  path: apps/api/src/test/qc/incoming/incoming.decision-hold.test.ts:74-86
  evidence: [Certain] Assertion sekarang membaca segmen nomor yang benar, tetapi kedua penyimpanan menggunakan waktu aktual. Jika koreksi melewati tengah malam WIB, nomor kedua dapat kembali ke 001 sesuai BR48. Assertion kenaikan satu tetap gagal.
  fix: Tetapkan waktu WIB yang sama selama kedua penyimpanan dengan `setSystemTime`. Pulihkan waktu setelah tes.

- id: F13
  severity: low
  rule: S11, T08
  path: docs/modules/qc/final-decision/README.md:441
  evidence: [Certain] Klaim bahwa perbaikan F7 mengubah hash setiap permintaan hitung terlalu luas. `incoming.count.service.ts:47-48` sudah menggunakan penyertaan properti kondisional untuk mempertahankan hash lama. `release_reason` bersifat opsional pada `incoming-count.schema.ts:64`. Permintaan tanpa alasan dapat mempertahankan hash sebelumnya. Risiko kompatibilitas tetap berlaku untuk permintaan lama yang menyertakan alasan.
  fix: Koreksi alasan penundaan pada README dan disposisi F7 di `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r1.md:129-132`. Catat kompatibilitas replay untuk hitung dan koreksi COUNT yang menyertakan alasan.

Coverage: [Certain] Saya memeriksa delta `6d587a21b..4c0d9e946` dan membuka seluruh 17 berkas yang berubah.

- Backend mencakup `incoming.decision.controller.ts`, `incoming.decision.route.ts`, `incoming.decision.service.ts`, dan `incoming.schema.ts`.
- Tes API mencakup `incoming.ba-number.test.ts`, `incoming.count-outcome.test.ts`, `incoming.decision-defects.test.ts`, `incoming.decision-hold.test.ts`, dan `incoming.decision-photos.routes.test.ts`.
- Kontrak mencakup `incoming-decision.schema.ts` dan `incoming-decision.schema.test.ts`.
- Dokumentasi mencakup L579, L580, indeks lessons, README final-decision, bukti keamanan BE, dan rekaman CODE BE r1.
- Referensi mencakup `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, rencana lengkap, API final-decision, BR48–BR53, AC60–AC74, AB23–AB26, dan SOP decisions.
- Saya menerapkan katalog backend G/C/A/E/D/H/S/J/T, kebijakan pengujian, serta checklist code review, security review, dan authorization.

| Temuan r1 | Hasil pemeriksaan |
|---|---|
| F1 | Perhitungan segmen dan pemeriksaan integer diperbaiki. F12 mencatat ketergantungan waktu. |
| F2 | Diperbaiki. Tes BAH dan BAK menahan lock saat melewati tengah malam WIB. |
| F3 | Sebagian diperbaiki. Spy internal dihapus. F11 mencatat ketidaksesuaian hasil replay. |
| F4 | Diperbaiki. Query mengambil maksimal 31 baris dan menolak kelebihan sebelum presign. |
| F5 | Diperbaiki. `statementsOf` membandingkan satu foto dengan 30 foto pada tiga baris. |
| F6 | Diperbaiki. Schema dan DTO baru menggunakan re-export backend. |
| F7 | Penundaan diterima untuk cakupan ini. Helper tidak berubah dalam kedua diff. Risiko S11 tercatat sebagai tindak lanjut. F13 mengoreksi alasannya. |
| F8 | Diperbaiki. Schema bersama dan tes multipart memeriksa NUL serta respons 422. |
| F9 | Diperbaiki. Token positif hanya memiliki dua izin. Kegagalan presign menghasilkan 502 tanpa data parsial. |
| F10 | Diperbaiki untuk bukti r1. Laporan mencantumkan 15 endpoint, API7, pengukuran statement, dan hasil scan sebelumnya. |

### Coverage (owasp.md)
- Idempotency: found — F11. Pemeriksaan mencakup hash, scope aktor, constraint unik, replay sebelum dan sesudah lock, konflik payload, serta pembersihan foto sementara. F7 tetap tercatat sebagai tindak lanjut terpisah.
- Race conditions: not found — diperiksa lock PO, Incoming, lot, advisory lock per nomor, constraint unik, AB25, dan simulasi pergantian hari AC74.
- N+1: not found — diperiksa satu query foto terkelompok, presign lokal, dan perbandingan jumlah statement untuk satu dan 30 foto.
- A01 Access control / API1 / API5 / API7: not found — diperiksa 15 registrasi rute, izin Incoming, kategori PO, scope keputusan, 401/403/404, dan ketiadaan fetch URL pengguna. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found — diperiksa batas multipart, CORS, `secureHeaders`, timeout HTTP, dan permukaan rute.
- A03 Supply chain: n/a — dependensi dan lockfile tidak berubah.
- A04 Cryptography: n/a — penyimpanan kredensial dan mekanisme presign tidak berubah.
- A05 Injection: not found — diperiksa parameter Prisma, SQL bertag pada fixture lock, pengurutan tetap, validasi NUL, dan encoding nama file.
- A06 Insecure design / API6: not found — diperiksa aturan foto pada server, penomoran BA, pembatasan akses, dan skenario AB23–AB26. F11 mencatat kelemahan bukti pengujian.
- A07 Authentication / API2: not found — diperiksa `authenticate`, `requireActive`, dan token pengujian `is_system: false`.
- A08 Data integrity: not found — delta produksi tidak menambahkan perubahan terhadap riwayat tersimpan. Perubahan audit terbatas pada fixture tes. F11 mencatat ketidaksesuaian fixture tersebut.
- A09 Logging and alerting: not found — diperiksa log mutasi setelah sukses, replay tanpa log kedua, dan pengecualian payload keputusan dari request log. Alerting tidak berubah.
- A10 Exceptional conditions: not found — diperiksa 400 `QC_STATE_INVALID`, 422 untuk NUL, 502 `S3_PRESIGN_ERROR`, serta ketiadaan tautan parsial.
- API3 Object properties: not found — diperiksa schema strict, re-export kontrak, dan pemetaan respons `slug`, `url`, `expires_at`.
- API4 Resource consumption: not found — diperiksa `take` 31, batas 30 foto historis, lima foto baru, ukuran multipart, rate limiter, dan timeout HTTP. Keterbatasan timeout database tetap berlaku.
- API9 Inventory: not found — diperiksa jumlah 15 endpoint dan dokumentasi endpoint foto. Pembaruan Postman dijadwalkan pada T17.
- API10 Third-party APIs: n/a — pembentukan tautan berlangsung lokal tanpa konsumsi respons API eksternal.

Limitations: Review statis dan baca-saja. Saya tidak menjalankan tes atau gate. Bukti pembuat pada `4c0d9e946` mencakup shared gate 2.651 lulus, parity tanpa kesalahan, API gate hijau, 1.377 tes lulus, dan tiga typecheck berhasil. Bukti scan keamanan yang tercantum berasal dari `6d587a21b`. `team:whoami` tidak dapat menjangkau `origin/main`, dan indeks `.codegraph/` tidak tersedia. Implementasi frontend serta QA akhir berada di luar cakupan putaran ini.
## Dispositions (builder)

- F11 (medium): accepted. The AB26 fixture now builds the stored state of the older request. Saved photo rows refuse a delete and an
  update (`qc_inspection_lines_frozen`), so the fixture only adds rows: the older check with 6 photos is the saved check of the same
  5 lines with one photo more in line 1 (`addOlderPhoto`); the older Hold without a photo is written as that version stored it
  (`seedHold` + a baris cacat without a photo, `seedOlderHold`) with a copy of a real audit event (`addOlderEvent`). The stored first
  answer is the detail of that state. The service tests and the route test compare the replay with that answer, check the photo
  counts per line ([0] and [2, 1, 1, 1, 1]), one decision per lot, and the replay of both cases through the route. Break-run: the rule
  before `lockDecidableLot` fails the lock-wait case.
- F12 (low): accepted. The BA number sequence test pins the clock to 12:00 WIB of one day for both saves and restores it in `finally`.
- F13 (low): accepted. The README follow-up row and the F7 disposition of the r1 record now say that a conditional field keeps the
  hash of a request without `release_reason`; only a count or a COUNT correction saved with a reason before the fix changes hash.

Checks after the fixes: `bun run --cwd apps/api test src/test/qc/incoming` 603 pass, 0 fail; api gate exit 0 (conventions 0 error,
arch 74 pass, tsc).
