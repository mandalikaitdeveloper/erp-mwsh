# CODE review be r3: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only (`codex exec -s read-only`)
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `2286c6949` (delta `4c0d9e946..2286c6949 -- apps/api packages/shared docs/reviews docs/modules docs/lessons`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track be)
Verdict: REVISE (2 findings: 1 medium, 1 low)

## Reply

Verdict: REVISE

Summary: [Certain] F12 dan F13 sudah diperbaiki. F11 baru diperbaiki sebagian karena kedua permintaan lama menggunakan hasil replay yang sama. Delta hanya mengubah tes dan dokumentasi.

Findings:
- id: F11
  severity: medium
  rule: T05, T08, AB26, T9
  path: apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts:474-491,544-564
  evidence: [Certain] Kedua event menggunakan `answer` yang sama. Assertion baris 488 juga mengharapkan hasil identik untuk kedua key. Versi sebelumnya membandingkan masing-masing replay dengan hasil pertamanya sendiri. Regresi yang mengembalikan hasil key kedua untuk kedua permintaan dapat lolos. Selain itu, fixture membaca `answer` sebelum menambahkan event Hold. Akibatnya, timeline jawaban Hold tidak memuat event Hold tersebut.
  fix: Bentuk dan simpan hasil pertama secara terpisah untuk setiap permintaan, setelah event masing-masing tersedia. Pastikan kedua hasil berbeda. Bandingkan setiap replay dengan hasilnya sendiri melalui service dan route.

- id: F14
  severity: low
  rule: T06, T08, AB26
  path: apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts:353-358,380-385,393
  evidence: [Certain] `addOlderPhoto` menyalin metadata foto pertama, termasuk `file_key`, `original_name`, dan `sha256`. Permintaan `sixPhotos()` menggunakan enam file berbeda. Fixture menghasilkan urutan nama `[1,1,2,3,4,5]`, sedangkan permintaan menghasilkan `[1,2,3,4,5,6]`. `addOlderEvent` juga mewarisi `source_id` keputusan RELEASED dan `defect_qty` 5 untuk Hold dengan sembilan cacat. Produksi mengisi keduanya dari keputusan terkait di `incoming-decision-posting.shared.ts:110-117`.
  fix: Bentuk metadata foto dari file yang sesuai dengan setiap `file_position`. Gunakan ID keputusan Hold dan metadata Hold saat membuat event kedua. Periksa nama foto terhadap permintaan lama.

Coverage: [Certain] Saya memeriksa delta `4c0d9e946..2286c6949` dan membuka keenam berkas yang berubah.

- `incoming.decision-defects.test.ts` dan `incoming.decision-hold.test.ts`.
- `docs/lessons/L579-older-request-replay-by-audit-fixture.md`.
- `docs/modules/qc/final-decision/README.md`.
- Rekaman CODE BE r1 dan r2, termasuk disposisi pembuat.
- `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, rencana lengkap, API final-decision, BR48–BR53, AC60–AC74, AB23–AB26, dan SOP decisions.
- Katalog backend G/C/A/E/D/H/S/J/T, kebijakan pengujian, serta checklist code review, security review, dan authorization.
- Jalur terkait untuk pembentukan fixture, hash, audit, replay, pemetaan foto, lock, dan trigger imutabilitas foto.

| Temuan r2 | Hasil |
|---|---|
| F11 | Sebagian diperbaiki. Jumlah foto 0 dan 6, replay kedua kasus, satu keputusan per lot, dan pembersihan foto sudah diuji. Identitas hasil pertama masih bermasalah. |
| F12 | Diperbaiki. `incoming.decision-hold.test.ts:78-89` menetapkan pukul 12.00 WIB dan memulihkan waktu dalam `finally`. |
| F13 | Diperbaiki. README baris 441 dan rekaman r1 baris 133–135 menjelaskan kompatibilitas hash kondisional. F7 tetap ditunda. |

### Coverage (owasp.md)
- Idempotency: found — F11 dan F14. Diperiksa key, hash, hasil audit, replay service dan route, serta jumlah keputusan dan foto.
- Race conditions: not found — diperiksa `holdLock`, `FOR UPDATE`, penantian transaksi, replay setelah lock, dan penghapusan enam foto sementara.
- N+1: not found — pemeriksaan manual menunjukkan pengulangan terbatas pada dua kasus fixture. Tidak ada perubahan query produksi.
- A01 Access control / API1 / API5 / API7: not found — diperiksa izin keputusan, kategori PO, token staf, dan ketiadaan URL pengguna baru. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — delta tidak mengubah konfigurasi, batas HTTP, atau middleware.
- A03 Supply chain: n/a — dependensi dan lockfile tidak berubah.
- A04 Cryptography: n/a — delta tidak mengubah mekanisme kredensial atau implementasi kriptografi.
- A05 Injection: not found — fixture menggunakan parameter Prisma dan SQL bertag untuk lock.
- A06 Insecure design / API6: found — F11 melemahkan bukti pengujian AB26. Tidak ada perubahan alur bisnis produksi.
- A07 Authentication / API2: not found — tes route menggunakan token staf `is_system: false`. Mekanisme autentikasi tidak berubah.
- A08 Data integrity: found — F11 dan F14 mengenai konsistensi fixture audit dan foto. Trigger imutabilitas foto tetap aktif.
- A09 Logging and alerting: not found — diperiksa jalur replay tanpa log aktivitas kedua. Delta tidak menambahkan log atau alerting.
- A10 Exceptional conditions: not found — diperiksa pemulihan waktu dalam `finally`, respons 422, dan pembersihan foto setelah replay.
- API3 Object properties: not found — tes menggunakan schema bersama dan membandingkan respons JSON. Tidak ada perubahan DTO produksi.
- API4 Resource consumption: not found — fixture memiliki jumlah file dan lot tetap. Tidak ada pembacaan produksi baru.
- API9 Inventory: n/a — tidak ada endpoint baru atau perubahan registrasi route.
- API10 Third-party APIs: n/a — I/O S3 menggunakan spy eksternal. Tidak ada konsumsi API eksternal baru.

Limitations: Review statis dan baca-saja. Saya tidak menjalankan tes atau gate. Bukti pembuat pada `2286c6949` mencatat 603 tes lulus, nol gagal, API gate hijau, dan break-run AB26 yang gagal sesuai harapan. `team:whoami` tidak dapat menjangkau `origin/main`. Indeks `.codegraph/` tidak tersedia. F7, implementasi frontend, dan QA akhir berada di luar cakupan ronde ini.
## Dispositions (builder)

- F11 (medium, open from r2): accepted. Each older request gets its own first answer, read after its rows and its audit event
  exist (`moveEvent` or `seedOlderHold`, then `firstAnswerOf`, then `storeAnswer`). The test asserts that the two answers differ,
  and compares each replay with its own answer through the service and through the route.
- F14 (low): accepted. `addOlderPhoto` writes the sixth file of the older request (name, size, SHA-256 of its bytes, a new key) in
  the last line, so the replayed names equal the names of the request (`requestPhotos`). `seedOlderHold` writes the Hold event as
  `incoming-decision-posting.shared.ts` does: `INCOMING_DECIDED`, `source_id` of the Hold, its `held_qty`, `ba_number`, and
  `defect_qty` 9.00, with the scope of the sending actor.

Checks after the fixes: `bun run --cwd apps/api test src/test/qc/incoming` 603 pass, 0 fail; api gate exit 0 (conventions 0 error,
arch 74 pass, tsc). Break-run: the photo rule before `lockDecidableLot` fails the lock-wait case.
