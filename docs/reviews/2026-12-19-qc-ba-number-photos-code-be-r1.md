# CODE review be r1: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only (`codex exec -s read-only`)
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `6d587a21b` (diff `7acedfa97..6d587a21b -- apps/api packages/shared docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track be)
Verdict: REVISE (10 findings: 7 medium, 3 low)

## Reply

Verdict: REVISE

Summary: [Certain] Implementasi penomoran BA, urutan replay, dan pembatasan akses foto sudah sesuai aturan bisnis utama. Namun, terdapat regresi pengujian, batas pembacaan foto yang belum ditegakkan, dan pelanggaran katalog backend yang perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: T05, BR48, T8
  path: apps/api/src/test/qc/incoming/incoming.decision-hold.test.ts:80-83
  evidence: `Number(hold.ba_number!.split("-")[2])` sekarang membaca `KUA`. Kedua nilai menjadi `NaN`. Assertion `toBe(NaN)` dapat lulus meskipun nomor setelah koreksi melompat dari 001 ke 005.
  fix: Ambil segmen terakhir nomor BA. Pastikan nilainya bilangan bulat dan nomor kedua bertambah tepat satu.

- id: F2
  severity: medium
  rule: AC62, AC74, T07, T8, N1
  path: apps/api/src/test/qc/incoming/incoming.ba-number.test.ts:46-68,79-87
  evidence: Tes AC74 memanggil generator BAH langsung dengan tanggal tetap. Tes penyimpanan BAH menggunakan jam normal. Tes BAK di `incoming.count-outcome.test.ts:156` hanya memeriksa pola nomor. Perubahan pemanggil BAK yang membaca ulang jam setelah menunggu lock akan lolos.
  fix: Uji penyimpanan BAK melewati tengah malam WIB dengan lock deterministik dan `setSystemTime`. Bandingkan tanggal nomor dengan `occurred_on`. Tambahkan pengujian batas hari untuk BAH juga.

- id: F3
  severity: medium
  rule: T04, T06, AB26
  path: apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts:336,397,415-419,439,467
  evidence: `spyOn(decisionPhotos, "assertDecisionPhotoRules").mockImplementationOnce(() => {})` mengganti validasi bisnis internal. T04 membatasi `spyOn` pada I/O eksternal. Spy ini juga tidak dipulihkan oleh `afterAll`.
  fix: Siapkan keputusan lama dan audit replay menggunakan fixture database. Untuk skenario paralel, gunakan transaksi fixture yang menahan lock sampai permintaan ulang menunggu. Pertahankan validasi produksi selama pengujian.

- id: F4
  severity: medium
  rule: S22, D10, L203, API4
  path: apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts:141-147
  evidence: `qCDecisionDefectPhoto.findMany` tidak memiliki `take`. Constraint `20261216094251_qc_lot_quality/migration.sql:143-146` hanya membatasi posisi minimum, tipe, ukuran, dan hash. Jika terdapat 31 baris foto pada satu keputusan, endpoint membaca dan menandatangani seluruhnya.
  fix: Batasi query dengan `QC_DECISION_MAX_PHOTOS + 1`. Tolak data yang melebihi 30 sebelum presign. Pertahankan dukungan untuk 30 foto lama dan tambahkan tes batas tersebut.

- id: F5
  severity: medium
  rule: D09, T09, L473, T10
  path: apps/api/src/test/qc/incoming/incoming.decision-photos.routes.test.ts:42-89
  evidence: Tes memeriksa isi respons tanpa membandingkan jumlah statement. Bukti keamanan baris 47 menyatakan penghitung belum tersedia. `apps/api/src/test/fixtures/statements.ts:5` sudah menyediakan `statementsOf`. Modul yang sama menggunakannya di `incoming.supplier-batch-read.test.ts:141`.
  fix: Bandingkan jumlah statement untuk satu foto dan 30 foto yang tersebar pada beberapa baris. Pastikan satu statement membaca seluruh foto. Koreksi catatan keterbatasan T09.

- id: F6
  severity: medium
  rule: H01, H07, T10
  path: apps/api/src/modules/application/qc/incoming/incoming.schema.ts:1-2
  evidence: File hanya mengekspor ulang `incoming.schema` dan `incoming-count.schema`. Schema dan DTO baru diimpor langsung oleh `incoming.decision.route.ts:2`, controller, dan service. T10 mencantumkan re-export backend sebagai bagian perubahan.
  fix: Ekspor ulang pasangan schema dan DTO baru dari `incoming.schema.ts`. Gunakan re-export tersebut pada route, controller, dan service.

- id: F7
  severity: medium
  rule: S11, T08
  path: apps/api/src/modules/application/qc/incoming/incoming.count.service.ts:38-48,62-65
  evidence: [Certain] Masalah sudah ada sebelum diff. `countItemHash` mengabaikan `release_reason`, padahal `incoming-count-posting.shared.ts:128-130` memeriksa dan menyimpan alasan tersebut. Kirim Release dengan alasan A, lalu ulangi key dengan alasan B. Keduanya menghasilkan hash sama dan permintaan kedua mendapat replay alih-alih 409. Koreksi COUNT juga memakai helper ini di `incoming.service.ts:412`.
  fix: Sertakan alasan yang dinormalisasi dalam hash ketika tersedia. Pertahankan kompatibilitas replay lama. Tambahkan tes perubahan alasan untuk count dan koreksinya.

- id: F8
  severity: low
  rule: S05, S06, E04, A10
  path: packages/shared/src/qc/incoming/incoming-decision.schema.ts:41
  evidence: [Likely] Masalah sudah ada sebelum diff. `photo_slug` masih menggunakan `StockSlugSchema` tanpa `refuseNulCharacter`. Slug berisi NUL dapat mencapai query `incoming-decision-photos.shared.ts:82-84`. BE-SEC-01 menunjukkan kegagalan PostgreSQL serupa pada parameter GET.
  fix: Gunakan `refuseNulCharacter(StockSlugSchema)` untuk referensi foto lama. Tambahkan tes multipart yang memastikan respons 422 tanpa keputusan tersimpan.

- id: F9
  severity: low
  rule: T01, T02, backend-auth checklist C
  path: apps/api/src/test/qc/incoming/incoming.decision-photos.routes.test.ts:30,92-108
  evidence: Token positif memakai `LOCAL_PURCHASE_KEYS`, yang juga memuat `localReceive` dan `localReverse` di `incoming.fixture.ts:33`. Tes tetap lulus jika endpoint keliru mewajibkan kedua izin tersebut. Tes juga belum memeriksa kode kesalahan presign.
  fix: Gunakan token positif dengan `incomingRead` dan `localRead` saja. Uji kegagalan presign dengan respons 502 `S3_PRESIGN_ERROR` tanpa daftar tautan parsial.

- id: F10
  severity: low
  rule: T11, backend-security-review, gate-protocol
  path: docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md:13,18,47-49
  evidence: `Re-review` belum memuat hasil PASS pemindaian. Laporan menyebut 16 route, sedangkan kedua file route mendaftarkan 10 dan 5 endpoint. Baris A01 tidak mencantumkan API7. Klaim ketiadaan helper T09 juga keliru sebagaimana F5.
  fix: Perbarui bukti dengan keluaran pemindaian yang diberikan pembuat, jumlah 15 endpoint, pemeriksaan API7, dan hasil pengukuran statement.

Coverage: [Certain] Saya memeriksa diff `7acedfa97..6d587a21b` beserta seluruh 14 file perubahannya, termasuk enam file tes dan bukti keamanan.

- Dokumen yang diperiksa mencakup `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, dokumen API dan data final-decision, serta API lot-inspection.
- Saya memeriksa BR48–BR53, AC60–AC74, AB23–AB26, tabel SOP decisions, seluruh rencana, serta T6 dan T8–T11 dengan N1–N4.
- Katalog mencakup aturan backend, kebijakan pengujian, checklist code review, security review, dan authorization.
- Saya menelusuri kedua pemanggil `nextBaNumber`, transaksi, penyimpanan `occurred_on`, constraint Prisma dan migrasi, replay audit, validasi foto, serta presign.
- [Certain] Kedua pemanggil memberikan `occurredOn.value` yang sesuai dengan tanggal tersimpan. Pengurutan berdasarkan panjang lalu nilai mendukung urutan 999, 1000, 1001.
- [Certain] Validasi BR50 dan BR53 berjalan setelah pemeriksaan replay kedua. Batas struktural tetap 30. Akses foto dibatasi oleh Incoming dan kategori PO.
- Bukti pembuat mencakup shared gate 2.651 lulus, parity tanpa kesalahan, API gate hijau, dan security PASS. Suite QC sebelumnya mencatat 1.338 lulus, suite Incoming 598 lulus, serta tes endpoint terbaru lima lulus.

### Coverage (owasp.md)
- Idempotency: found — F7. Replay keputusan, konflik payload, cakupan aktor, constraint unik, dan penyimpanan hasil pertama diperiksa. F3 memengaruhi kualitas bukti AB26.
- Race conditions: not found — lock transaksi per prefix dan tanggal, constraint unik, urutan lock domain, serta AB25 diperiksa. F2 mencatat kekurangan tes pergantian hari.
- N+1: not found — pembacaan foto terkelompok dan presign lokal. F5 mencatat kekurangan bukti otomatis. `EXPLAIN ANALYZE` pembuat mencatat 0,187 ms.
- A01 Access control / API1 / API5 / API7: not found — permission eksplisit, kategori PO, cakupan Incoming, 401/403/404, dan ketiadaan fetch URL pengguna diperiksa. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found — batas multipart, konfigurasi CORS, `secureHeaders`, dan timeout HTTP diperiksa.
- A03 Supply chain: n/a — dependensi dan lockfile tidak berubah.
- A04 Cryptography: n/a — tidak ada perubahan mekanisme kredensial atau penandatanganan. Presign memakai konfigurasi TTL yang tersedia.
- A05 Injection: not found — SQL bertag, identifier konstan, parameter terikat, pengurutan tetap, dan encoding nama file diperiksa.
- A06 Insecure design / API6: not found — nomor BA dihitung server, aturan foto diterapkan server, dan AB23–AB26 ditelusuri.
- A07 Authentication / API2: not found — grup aplikasi menggunakan `authenticate` dan `requireActive`. Token tanpa izin diuji dengan `is_system: false`.
- A08 Data integrity: found — F7. Nomor lama, transaksi penyimpanan, audit, immutable defect rows, dan log mutasi juga diperiksa.
- A09 Logging and alerting: not found — mutasi mencatat aktivitas setelah berhasil. Replay melewati log kedua. Error handler menggunakan request ID. Tidak ada perubahan alerting.
- A10 Exceptional conditions: found — F8 dan F9. Penolakan baru memakai `ValidationError` 422. Perbaikan BE-SEC-01 untuk kedua parameter GET sudah tersedia.
- API3 Object properties: not found — respons memetakan `slug`, `url`, dan `expires_at`. Request strict menolak nomor BA dari klien. F6 mencatat penyimpangan re-export kontrak.
- API4 Resource consumption: found — F4. Batas ukuran file, total multipart, jumlah foto, rate limiter, dan timeout HTTP diperiksa. Keterbatasan timeout database masih ada.
- API9 Inventory: not found — endpoint baru terdokumentasi dalam API modul. Pembaruan Postman dijadwalkan pada T17. F10 mencatat ketidaktepatan inventaris bukti keamanan.
- API10 Third-party APIs: n/a — endpoint baru menandatangani tautan secara lokal tanpa mengonsumsi respons API eksternal.

Limitations: Review dilakukan secara statis dan baca-saja. Saya tidak menjalankan tes atau gate sesuai instruksi. Hasil verifikasi berasal dari pembuat. `team:whoami` tidak dapat menjangkau `origin/main`. Indeks `.codegraph/` tidak tersedia. Frontend, implementasi T13–T16, dan QA akhir berada di luar cakupan putaran ini. Risiko deploy tanpa drain sudah diterima pengguna dalam rencana.
## Dispositions (builder)

- F1 (medium): accepted. `incoming.decision-hold.test.ts` reads the last part of the number and asserts integers.
- F2 (medium): accepted. New tests hold the Incoming lock (BAK, `incoming.count-outcome.test.ts`) or the lot lock (BAH,
  `incoming.ba-number.test.ts`) while the clock passes midnight WIB. Break-run: the BAK caller with a fresh clock date fails the BAK test.
- F3 (medium): accepted. The spy on `assertDecisionPhotoRules` is gone. `storeAsOlder` moves the audit event of a saved request to
  the key and hash of the older request; the lock-wait case does it inside `holdLock` on the Incoming row. The sixth earlier photo
  is a database row. Break-run: the rule before `lockDecidableLot` fails the lock-wait test. Lesson L579.
- F4 (medium): accepted. The photo read takes at most 31 rows; 31 rows answer 400 `QC_STATE_INVALID` before any presign (test). Break-run: without the refusal the test fails.
- F5 (medium): accepted. `statementsOf` compares 1 photo with 30 photos over 3 lines: equal. The evidence no longer says the helper is missing.
- F6 (medium): accepted. `incoming.schema.ts` re-exports `@erp/shared/qc/incoming/incoming-decision.schema`; the new route, controller,
  and service import the new schemas and DTOs from it. The older sibling imports stay as they are (surgical change).
- F7 (medium): rejected for this change, recorded as a follow-up. `incoming.count.service.ts` is not in the diff; the hash of a
  count request without `release_reason` predates this branch. A fix changes the stored hash of every count request, so a resend of
  a count saved before the fix answers 409. That needs its own design of the replay compatibility (as AB26 here). Follow-up row
  added to `docs/modules/qc/final-decision/README.md` → SOP decisions.
  Correction (CODE be r2, F13): the claim "every count request" is too broad. A conditional field keeps the hash of a request
  without `release_reason`; only a count or a COUNT correction saved before the fix with a reason gets another hash. The README row
  says so now.
- F8 (low): accepted. `photo_slug` refuses NUL in the shared schema; shared case and route case (422 at
  `decision_items.0.defects.0.photos.0.photo_slug`, nothing saved). Break-run: without the guard the route case fails.
- F9 (low): accepted. The positive token holds only `qc:incoming:read` and `purchase:local:read`; a token with only the category
  key answers 403; a failed presign answers 502 `S3_PRESIGN_ERROR` without data.
- F10 (low): accepted. The evidence names 15 routes, API7, the statement count, and the scan result.

Checks after the fixes: shared gate 2651 pass; `check:parity` 0 error 0 warn; api gate exit 0 (conventions 0 error, arch 74 pass,
tsc); `bun run --cwd apps/api test src/test/qc src/test/purchase/po/po.reject-followup.test.ts` 1377 pass, 0 fail;
`bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` 3 successful.
