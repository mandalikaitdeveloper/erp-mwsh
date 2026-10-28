# Design review r27 — wo-single-approval

Reviewed commit: 1b9bbd48 · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Tiga temuan medium dan empat low terbuka pada `1b9bbd48`. Perbaikan r26 sudah tercantum, tetapi AC37 masih bertentangan dengan perilaku finalisasi. Keputusan pengguna dan penolakan r6 F3 tidak dibuka kembali.

Findings:

- id: F1
  severity: medium
  rule: H01, D12
  path: docs/modules/purchase/wo-single-approval/api.md:69
  evidence: Tabel menerapkan guard bulan tertutup pada submit dan approve; flow.md:78 mengulangnya. Legacy `docs/App/purchase/business-flow.md:254` secara eksplisit mengecualikan approve. Kode `approval.service.ts:175–199` juga tidak memeriksa bulan. PO lengkap yang diajukan sebelum pergantian bulan kini dapat tertolak saat approve.
  fix: Batasi guard bulan tertutup pada submit, untuk kedua nilai flag. Tambahkan AC approve PO pending dari bulan sebelumnya.

- id: F2
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/wo-single-approval/flow.md:136
  evidence: Bulk mengunci `rm_forecasts` menurut `id`. Finalisasi dan reopen existing mengunci menurut `rm_id` (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts:424–429,450–455`). Kedua urutan dapat berbeda. Bulk dapat memegang periode B sambil menunggu A; finalisasi memegang A sambil menunggu B. Terbentuk deadlock.
  fix: Samakan urutan lock periode dengan seluruh writer terkait. Uji dua RM dengan urutan forecast id berlawanan terhadap rm_id. Selaraskan SOP D14.

- id: F3
  severity: medium
  rule: D14, H01
  path: docs/modules/purchase/wo-single-approval/flow.md:70
  evidence: Pemecahan `assertCommitmentPreconditions` hanya menempatkan lock WO/reservasi dan pemeriksaan status/overflow WO. Lock serta validasi RM aktif existing (`po/po.service.ts:1135–1144`) tidak mendapat tahap pengganti. Gate juga tidak memeriksa RM aktif. RM dapat dinonaktifkan setelah draft (`inventory/rm/rm.service.ts:279–287`). Menghilangkan guard memungkinkan publikasi RM nonaktif; mempertahankan lock RM setelah lock WO membalik urutan bulk.
  fix: Tetapkan lock RM sebelum WO. Pertahankan guard RM aktif beserta error dan urutannya. Tambahkan AC submit/approve setelah RM dinonaktifkan.

- id: F4
  severity: low
  rule: T01, T07
  path: docs/modules/purchase/wo-single-approval/README.md:140
  evidence: AC37 mewajibkan setiap WO mendapat satu transisi APPROVED dan pihak kalah menerima error, termasuk race finalisasi. Jika finalisasi menang, bulk mengembalikan `RM_PERIOD_FINALIZED` tanpa transisi APPROVED. Jika bulk menang, finalisasi berikutnya tetap boleh berhasil (`rm-forecast.mutation.shared.ts:416–436`); tidak harus ada pihak gagal.
  fix: Pisahkan hasil menurut urutan kemenangan. Finalisasi dahulu menghasilkan nol approval; bulk dahulu menghasilkan satu approval/history, lalu finalisasi boleh berhasil.

- id: F5
  severity: low
  rule: T01
  path: docs/modules/purchase/wo-single-approval/README.md:137
  evidence: AC34 menetapkan amend `vat_exempt=false → true` berhasil tanpa membatasi charge tersimpan. PO tersebut boleh memiliki INPUT_VAT. Jika charge tetap ada, BR14 dan api.md:56 justru mewajibkan 422 `PO_CHARGE_CHOICE_CONFLICT`.
  fix: Tetapkan tidak ada INPUT_VAT, atau hapus charge tersebut dalam amend yang sama. Pertahankan skenario konflik terpisah.

- id: F6
  severity: low
  rule: T11
  path: docs/modules/purchase/wo-single-approval/README.md:154
  evidence: AB4 meminta 422 ketika menambah `manual_qty` tanpa alasan, tanpa membatasi sumber line atau tahap operasi. BR6 mengecualikan line MANUAL dan mengizinkan draft WO disimpan tanpa alasan. Kedua kasus sah tersebut dapat terbaca sebagai kegagalan AB4.
  fix: Batasi AB4 pada line beralokasi WO yang berbeda dari open WO quantity. Nyatakan penolakan terjadi saat submit/approve.

- id: F7
  severity: low
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/api.md:63
  evidence: Baris amend mencantumkan “term sum” sebagai 422 `VALIDATION_ERROR`. Baris 60 mencantumkan kesalahan total termin sebagai 400. Implementasi `po/amend/amend.utils.ts:66–82` menggunakan `BadRequestError` untuk `PAYMENT_TERMS_TOTAL_MISMATCH` dan `PAYMENT_TERMS_EXCEED_TOTAL`.
  fix: Hapus “term sum” dari kondisi 422, atau sebutkan kondisi 422 berbeda secara tepat. Pertahankan pemetaan total termin ke kode 400 terkait.

Coverage: Kelima dokumen target dibaca penuh sebelum menyusun temuan. Diperiksa: AGENTS.md, CLAUDE.md, product context, approval hierarchy, legacy business-flow §§2/4/5/6, seluruh laporan/disposisi r1–r26, katalog BE/FE, checklist review/security/auth, dan SOP decisions. Klaim Codebase findings dicocokkan dengan source yang dirujuk, termasuk Prisma, helper WO, seluruh `candidates/*`, approval/PO/amend, shared schemas, permissions, mapper, editor, dan print. Seluruh 13 baris endpoint dicocokkan dengan AC20 serta tabel error. Flag, permission, status, error, dan rollout dicari lintas folder.

- Idempotency: not found; diperiksa scope actor, hash, unique constraint, respons tersimpan, replay, dan siklus key.
- Race conditions: found F2–F4; diperiksa lock PO/RM/WO/periode, trigger, dan AC14–AC16/AC37.
- N+1: not found; pemeriksaan manual bulk set-based dan pembacaan reservasi batch.
- A01 Access control / API1 / API5 / API7: not found; permission, scope, hierarchy, dan pengecualian SoD diperiksa. Tanpa URL outbound baru.
- A02 Misconfiguration / API8: not found; flag dan rollout stop-start diperiksa.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: not found pada rancangan; pola SQL dan escaping print diperiksa.
- A06 Insecure design / API6: found F1–F6. Self-publish serta pemberian publish kepada pemegang order tetap risiko yang diterima pengguna.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: found F3; transaksi, history, dan audit flag diperiksa.
- A09 Logging and alerting: not found; activity log, audit amend, dan pengecualian replay diperiksa. Alerting tidak berubah.
- A10 Exceptional conditions: found F1, F4–F7.
- API3 Object properties: not found; shared contract, mapping, dan kompatibilitas nested schema strict diperiksa.
- API4 Resource consumption: not found; batas 100 dan query batch diperiksa.
- API9 Inventory: not found; endpoint dan scope pembaruan Postman diperiksa.
- API10 Third-party APIs: n/a; integrasi eksternal tidak berubah.

Limitations: Review DESIGN; implementasi usulan dan topologi deployment belum diverifikasi. Tes, gate, dan browser tidak dijalankan. Deadlock dianalisis dari urutan lock, tanpa reproduksi runtime. RTK.md tidak tersedia; CodeGraph MCP tidak tersedia dan CLI menolak `explore`. Bukti diperiksa langsung. Tidak mengubah file; HEAD cocok dan worktree tetap bersih.


## Dispositions

All 7 checked against the code and legacy docs; all accepted.
- F1: the closed-month guard runs on submit only (legacy `business-flow.md:254`); AC38.
- F2 (D14): bulk locks `rm_forecasts` in `rm_id` order, the order of finalize and reopen (`rm-forecast.mutation.shared.ts:424-429,450-455`); SOP D14 aligned; AC37 adds opposite-order RMs.
- F3: the lock step locks RM rows (id order) before WO rows; the active-RM check moves into the gate as `items[<slug>].rm`; AC39.
- F4: AC37 split by which side wins the finalize race.
- F5: AC34 starts with no `INPUT_VAT` charge.
- F6: AB4 limited to WO lines, rejected at submit/approve.
- F7: amend 422 row no longer names term totals (they are 400, `amend.utils.ts:66-82`).
Self-check: grep for the replaced phrases and a table-row closure check.
