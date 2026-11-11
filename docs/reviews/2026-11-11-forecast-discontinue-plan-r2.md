# PLAN review r2 — forecast discontinue

- Reviewed commit: `6ec27a32`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`
- Previous round: `docs/reviews/2026-11-11-forecast-discontinue-plan-r1.md` (F1, F2 confirmed closed)

## Reply

Verdict: REVISE  
Summary: [Certain] Temuan F1 dan F2 dari Round 1 sudah ditutup. Review ulang menemukan tiga celah pada cakupan tes migrasi, constraint anchor, dan idempotensi Work Order.

Findings:
- id: F3
  severity: medium
  rule: D01, D06, D13
  path: docs/plans/2026-11-11-forecast-discontinue.md:156
  evidence: Plan menyerahkan perubahan `apps/api/src/test/migration/prodev.test.ts` kepada track contract hanya “when T1 must change it”. Perubahan itu diperlukan: fixture Prodev di baris 68–70 menyisipkan `prodev_projection_id` tanpa `source`, yang akan melanggar CHECK baru pada D1. Tes yang sama juga memeriksa predicate indeks lama `prodev_projection_id IS NULL/NOT NULL` di baris 162–166, padahal indeks akan beralih ke `source`.
  fix: Masukkan file tersebut secara eksplisit ke T1 dan verifikasi bahwa fixture, CHECK, serta definisi indeks baru tercakup.

- id: F4
  severity: medium
  rule: D13
  path: docs/plans/2026-11-11-forecast-discontinue.md:93,107
  evidence: BR4 membatasi kuantitas anchor sampai `999,999,999,999`, tetapi T1 hanya meminta CHECK untuk menolak nilai `≤ 0`. `Decimal(24,8)` dapat menyimpan nilai yang lebih besar dari batas BR4; input langsung ke database dapat melewati batas aplikasi.
  fix: Tambahkan CHECK database untuk batas maksimum, lalu uji penolakan nilai di atas batas pada tes migrasi.

- id: F5
  severity: medium
  rule: S11, T08
  path: docs/plans/2026-11-11-forecast-discontinue.md:107,130–134
  evidence: T1 mencantumkan body penyimpanan Work Order tanpa `idempotency_key`; N3 menyatakan key tidak diperlukan karena replay menghasilkan hasil yang sama. BR9 membuat atau mengubah dokumen Work Order, tetapi replay masih dapat mengulang perubahan versi atau baris riwayat. T7 menguji save paralel, bukan replay dan konflik key.
  fix: Tambahkan `idempotency_key` ke kontrak dan simpan scope, hash, serta hasilnya dalam transaksi yang sama. Verifikasi replay, konflik payload, dan request paralel.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, Forecast README, seluruh plan dan catatan N1–N7, serta disposisi F1/F2. Saya memeriksa katalog backend/frontend, checklist review, auth, security, testing policy, UI design, delapan berkas legacy, dan pencarian `prodev_projection_id` di `apps/`, `packages/`, serta `scripts/`. Saya membandingkan semua hasil NULL/General dengan T2/T3/T11; web tidak membaca kolom itu langsung dan label PO Candidate ditugaskan di T11.

### Coverage (owasp.md)
- Idempotency: **found** F5; N3 menolak key, sementara T7 tidak mencakup replay.
- Race conditions: **not found**; N3 menentukan urutan lock, T7 merencanakan tes save paralel dan constraint unik.
- N+1: **not found**; N5 dan T4/T6/T9 merencanakan batching serta pemeriksaan jumlah panggilan.
- A01 Access control / API1 / API5 / API7: **not found**; T5/T8 merencanakan `requirePerm`, 401/403, dan tidak ada URL eksternal atau scope tenant baru.
- A02 Misconfiguration / API8: **not found**; tidak ada konfigurasi keamanan baru yang direncanakan.
- A03 Supply chain: **n/a**; tidak ada perubahan dependensi.
- A04 Cryptography: **n/a**; tidak ada perubahan token, secret, atau password.
- A05 Injection: **not found**; T1 meminta sort whitelist, T8 meminta escaping CSV.
- A06 Insecure design / API6: **found** F4/F5; batas kuantitas DB dan idempotensi belum ditetapkan dengan lengkap.
- A07 Authentication / API2: **not found**; T5/T8 mencakup tes 401.
- A08 Data integrity: **found** F3/F4/F5; tes migrasi lama dan batas/duplikasi efek belum tercakup penuh.
- A09 Logging and alerting: **not found**; T5/T8 merencanakan activity log; alerting tidak berubah.
- A10 Exceptional conditions: **not found**; T4/T5/T8 merencanakan validasi, error, dan pemetaan hasil.
- API3 Object properties: **not found**; kontrak shared direncanakan dan body tidak membawa aktor atau harga.
- API4 Resource consumption: **not found**; T1/T4/T6 merencanakan batas pagination dan batching.
- API9 Inventory: **not found**; T12 merencanakan pembaruan Postman collection.
- API10 Third-party APIs: **n/a**; tidak ada API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Kode fitur yang direncanakan belum tersedia untuk diperiksa; penilaian implementasi dan visual UI tetap menunggu tahap kode.
## Dispositions

- F3 (medium): **accepted.** `apps/api/src/test/migration/prodev.test.ts` runs on the real migrated tables (`:5`). Its fixture inserts a Prodev row without `source` (`:68-70`) and it asserts the old predicates (`:162-166`). T1 now owns the file and updates both.
- F4 (medium): **accepted.** `Decimal(24,8)` holds values above the BR4 bound. D2 adds CHECK `quantity <= 999999999999`; T1 tests both bounds.
- F5 (medium): **accepted.** S11 covers a request that posts a document, and a Work Order is a document. The Prodev Work Order save already follows S11 with `ProdevWorkOrderBatch`. D2 adds `discontinue_work_order_batches`; BR9, N3, T1, T7 (S11, T08), and T9 (FS10) now carry the key, the replay, the 409, and the parallel case.
