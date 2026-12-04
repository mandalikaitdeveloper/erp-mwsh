# DESIGN review c1, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/backend-database/SKILL.md
- .agents/skills/backend-database/references/queries.md
- .agents/skills/backend-database/references/soft-delete.md
- .agents/skills/backend-dev-flow/SKILL.md
- .agents/skills/backend-dev-flow/references/dependencies.md
- .agents/skills/backend-dev-flow/references/errors.md
- .agents/skills/backend-dev-flow/references/rules/architecture.md
- .agents/skills/backend-dev-flow/references/rules/data.md
- .agents/skills/backend-dev-flow/references/rules/jobs.md
- .agents/skills/backend-dev-flow/references/rules/security.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Slice c1 mengubah beberapa pemicu perbaikan keamanan dan menghilangkan kondisi pada aturan antrean. Beberapa rujukan baru juga mengarah ke penjelasan yang kurang lengkap atau sudah usang.

Findings:

- id: F1
  severity: medium
  rule: S18
  path: .agents/skills/backend-dev-flow/references/rules/security.md:445
  evidence: Versi asal mewajibkan perbaikan celah ExcelJS saat mengubah sebuah ekspor. Baris baru membatasi pemicu ke perubahan pada ekspor ExcelJS itu sendiri. Pengantar tabel juga mengizinkan pencatatan sebagai pengganti perbaikan.
  fix: Pertahankan cakupan dan kewajiban perbaikan S18 pada baris tabel.

- id: F2
  severity: medium
  rule: S20
  path: .agents/skills/backend-dev-flow/references/rules/security.md:446
  evidence: Tabel menyatakan kedua tes rute belum ada. `apps/api/src/test/integration/catalog.routes.test.ts:199` sudah menguji bahwa integration key mendapat 401 di `/api/app/me`. Kalimat baru di baris 313 juga menggabungkan dua kasus dengan `or`.
  fix: Nyatakan kedua kasus 401 secara terpisah. Rujuk tes integration key yang sudah ada dan pertahankan pemicu penambahan tes rute untuk refresh token.

- id: F3
  severity: medium
  rule: S22
  path: .agents/skills/backend-dev-flow/references/rules/security.md:448
  evidence: `Same task as the pool gap` baru mewajibkan penanganan timeout Hono dan transaksi dalam tugas perbaikan pool. Versi asal hanya meminta tugas terpisah dengan keputusan pengguna untuk celah pool.
  fix: Pertahankan keputusan pengguna pada baris pool. Hapus kewajiban untuk menangani kedua celah dalam satu tugas.

- id: F4
  severity: medium
  rule: S23
  path: .agents/skills/backend-dev-flow/references/rules/security.md:450
  evidence: Versi asal mewajibkan perbaikan atau pencatatan jika perubahan menyentuh celah. Pemicu baru hanya menyebut exchange-rate worker atau sheet import. Perubahan langsung pada `GoogleSheetsClient.readRange` juga dapat menyentuh celah tersebut.
  fix: Gunakan kondisi asal untuk masing-masing celah S23.

- id: F5
  severity: medium
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:27
  evidence: `outbox.md` versi asal menyatakan bahwa kegagalan enqueue menggagalkan request saat job adalah satu-satunya efek. Pengguna lalu dapat mencoba lagi. Baris pengganti hanya menyuruh enqueue langsung dari service. Penanganan kegagalan masih terlihat di `apps/api/src/modules/application/suppliers/import/import.service.ts:272`.
  fix: Pulihkan aturan untuk meneruskan kegagalan enqueue ke pemanggil agar pengguna dapat mencoba lagi.

- id: F6
  severity: medium
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:43
  evidence: Tabel menyebut keputusan untuk job yang tidak boleh hilang. Daftar baru menawarkan best effort untuk keputusan yang sama. Bagian asal menyebut kondisi tanpa kehilangan dan tanpa layar pemulihan. Best effort tidak memenuhi jaminan itu.
  fix: Pulihkan kondisi keputusan asal. Nyatakan bahwa best effort memerlukan persetujuan pengguna untuk memakai pemulihan manual.

- id: F7
  severity: medium
  rule: S01 / T02
  path: .agents/skills/backend-dev-flow/references/rules/security.md:32
  evidence: Bagian ini mengaku sebagai satu-satunya pemilik dua pengecualian. `AGENTS.md:255` dan `.agents/skills/backend-dev-flow/references/rules.md:142` masih menuliskan ulang pengecualian. Keduanya juga merangkum aturan tes yang dimiliki T02.
  fix: Ganti salinan pengecualian dan aturan tes dengan rujukan ke S01 dan T02.

- id: F8
  severity: low
  rule: S24
  path: .agents/skills/backend-dev-flow/references/rules/security.md:30
  evidence: Rujukan baru ke S24 mencakup `/api/oidc` pada baris 376. Baris API9 di `.agents/skills/backend-dev-flow/references/rules/owasp.md:50` masih membatasi rute publik ke `/health` dan `modules/auth/`.
  fix: Rujuk S24 dari baris API9 untuk daftar rute publik.

- id: F9
  severity: low
  rule: S15
  path: .agents/skills/backend-dev-flow/references/rules/security.md:234
  evidence: `backend-auth/references/implementation.md` versi asal menyebut kondisi `NODE_ENV=test` untuk semua limiter. Pemilik baru menyebutnya hanya untuk limiter global. `apps/api/src/middleware/rate.limit.ts:111` melewati semua pemakaian middleware itu saat test. Penghitung login di `apps/api/src/modules/auth/auth.service.ts:90` tetap berjalan.
  fix: Dokumentasikan kondisi test pada middleware `rateLimiter`. Nyatakan perilaku penghitung login secara terpisah.

- id: F10
  severity: low
  rule: G05
  path: .agents/skills/backend-dev-flow/references/dependencies.md:66
  evidence: Versi asal mencatat `module` dan `moduleResolution`. Bagian intro yang dirujuk hanya mencatat `module`. `apps/api/tsconfig.json:7` masih menetapkan `moduleResolution` secara eksplisit.
  fix: Tambahkan `moduleResolution: NodeNext` pada bagian intro yang dirujuk.

- id: F11
  severity: low
  rule: C1 / D01
  path: .agents/skills/backend-database/SKILL.md:64
  evidence: Tabel yang diperbarui masih menyebut dua indeks sebagai drift yang belum dideklarasikan. `apps/api/prisma/schema.prisma:439` dan `:1787` sudah mendeklarasikannya. Baris 69 juga masih memakai kutipan `migration.sql:6-7`.
  fix: Rujuk model `Unit`, model `SupplierMaterial`, dan nama indeks. Pertahankan aturan untuk memeriksa setiap `DROP` yang tidak direncanakan.

- id: F12
  severity: low
  rule: C26
  path: .agents/skills/backend-dev-flow/SKILL.md:101
  evidence: Ringkasan lama diganti dengan kewajiban membaca katalog sebelum edit pertama suatu layer. Langkah preflight di baris 43 memiliki cakupan Standard/Full dan meminta satu kali baca per sesi.
  fix: Jadikan baris baru sebagai rujukan katalog. Pertahankan waktu baca pada langkah preflight yang memilikinya.

- id: F13
  severity: low
  rule: C7 / D11
  path: .agents/skills/backend-database/references/soft-delete.md:110
  evidence: Rujukan baru masih mengulang batas 90 hari, syarat tanpa FK, dan batas 365 hari. Pemilik D11 sudah memuat ketiganya di `.agents/skills/backend-dev-flow/references/rules/data.md:220`.
  fix: Rujuk D11 untuk batas dan syarat retensi. Pertahankan contoh implementasi.

- id: F14
  severity: low
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:33
  evidence: Pengantar menyebut `runBestEffort` sebagai contoh supplier dan import worker. `apps/api/src/modules/application/suppliers/sheet/sheet.queue.ts:17` memakai `try/catch` langsung. FG import worker juga menangani penolakan enqueue sendiri di `apps/api/src/modules/application/inventory/fg/import/queue/import.worker.ts:217`.
  fix: Rujuk `enqueueSupplierSheetSync` untuk contoh supplier. Rujuk `apps/api/src/queues/fg-sheet.queue.ts:19` untuk contoh `runBestEffort`.

- id: F15
  severity: low
  rule: Writing standard
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:44
  evidence: Kalimat outbox memiliki 29 kata dan memuat beberapa langkah berurutan. `rules/architecture.md:213` menggabungkan keputusan constraint, penangkapan error, dan pemetaan error. `rules/security.md:367` menggabungkan parse dengan validasi, lalu timeout dengan batas ukuran.
  fix: Pisahkan langkah yang berurutan. Tulis tiap instruksi dalam satu kalimat dengan maksimal 20 kata.

Coverage: Seluruh 737 baris diff c1 dan 10 file dalam manifest. Saya memeriksa `backend-database/SKILL.md`, `queries.md`, `soft-delete.md`, `backend-dev-flow/SKILL.md`, `dependencies.md`, `errors.md`, serta katalog `architecture.md`, `data.md`, `jobs.md`, dan `security.md`. Saya mencocokkan rujukan dengan template backend, katalog aturan, kode, dan tes terkait. Saya membaca Writing standard, alur pengembangan §2, §5, dan §7, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B. Diff c1 tidak menghapus kutipan ID lesson.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Commit target, diff, dan berkas rujukan tersedia secara lokal. Tidak ada file yang diubah dan tidak ada tes atau gate yang dijalankan.

## Dispositions

F1: accepted — `rules/security.md` § Gaps S18 trigger restored: "Fix it when you touch any export".
F2: accepted — S20 test text states the two 401 cases separately; the integration-key case cites `credential isolation` in `src/test/integration/catalog.routes.test.ts`; the § Gaps S20 row now names only the missing refresh-token route test.
F3: accepted — § Gaps S22 Hono-timeout row no longer ties it to the pool task: "A change that touches it fixes it or records it". The pool row keeps "A separate task with the user's decision".
F4: accepted — § Gaps S23 trigger restored to the original condition: "A change that touches either gap fixes it or records it".
F5: accepted — `rules/jobs.md` J02 table: "Let an enqueue error fail the request, so the user can retry"; activity-log clean added to the examples.
F6: accepted — J02 open-decision row and list restore the condition "no loss, no recovery screen", the "stop and ask, do not choose silently" rule, and option 3 now needs the user's acceptance of a manual recovery path.
F7: accepted in part — `rules.md` S01 row is now a pointer to `rules/security.md` → S01 and T02; "the only home" changed to "owns". Rejected part: `AGENTS.md` is outside fork A ownership (the boot summary); recorded for the parent.
F8: accepted — `rules/owasp.md` API9 row: "Public routes: the S24 list".
F9: accepted — S15 now says every `rateLimiter` use is off under `NODE_ENV=test`, and the login attempt counter in `auth.service.ts` still runs in tests.
F10: accepted — `rules/typescript-code.md` intro adds `moduleResolution: NodeNext`.
F11: accepted — `backend-database/SKILL.md`: the stale drift table and the `migration.sql:6-7` cite are replaced by the current state (both indexes are declared on `Unit` and `SupplierMaterial`); the rule to delete each unplanned `DROP` stays.
F12: accepted — `backend-dev-flow/SKILL.md` catalog line now points to preflight step 4 for when to read `rules.md`.
F13: accepted — `soft-delete.md` §6 points to `rules/data.md` → D11 for the limits and backlog tables; the code stays.
F14: accepted — J02 example attribution: `enqueueSupplierSheetSync` uses its own `try/catch`; `src/queues/fg-sheet.queue.ts` uses `runBestEffort`; the import worker end call is a separate sentence.
F15: accepted — outbox option 1 split into one action per sentence; `rules/architecture.md` E03 and `rules/security.md` S23 sentences split.
