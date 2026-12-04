# PLAN review r6 — QC sampling standard

- Reviewed commit: `88d6d3ca8` (branch `feature/qc-aql-engine`)
- Stage: PLAN, round 6 (delta `5863af2b9..88d6d3ca8`). The cap was 5; the user allowed this
  round on 2026-12-04
- Reviewer: Codex CLI through Orca (dispatch `ctx_6afd3517ea11`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `ARC` and `SA`)
- Verdict: REVISE (3 findings: 1 medium, 2 low). The six findings of round 5 are closed
- `git status --short` in the review worktree after the review: clean, HEAD `88d6d3ca8`
- Dispositions: 3 accepted, 0 rejected. No fix changes a BR, AC, or AB row.
- Structure of the fix: no new task. One new case, T24.23. The plan fixes are in the `ARC`
  commit after this review. The `ui.md` and README text fixes are `SA` work and wait for the
  `SA` follow-up commit.
- Cap: round 6 was the last allowed round, and one medium finding was open. The pipeline stops,
  and the user decides the next step (`orchestrator` → Stop rules). No reviewer has seen these
  fixes.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Enam perbaikan ronde 5 hadir di commit 88d6d3ca8, tetapi varian kelima T24.22 masih mengharuskan hasil yang bertentangan dengan navigasi saat act-as berakhir. Saya menemukan satu temuan medium dan dua temuan low di delta. Perbaiki kontrak recovery dan bukti UI untuk jalur tersebut sebelum start bundle.

Findings:
- id: F1
  severity: medium
  rule: FS12, FQ03
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1195
  evidence: T24.22 menahan pembacaan scope baru di slug yang sama untuk kelima varian dan mengharuskan 200 menampilkan detail baru atau 403 menampilkan status akses. Pada varian kelima, 401 memicu auth.bridge.ts:25–29, lalu auth.store.ts:161–170 mengatur actAsEndedAtom. App shell memasang ActAsBanner di apps/web/src/app/(application)/route.tsx:101–105. use.act-as-session.ts:130–138 kemudian mereset query dan menavigasi ke /user. Test yang melepas shell dapat menampilkan hasil GET baru, sementara aplikasi meninggalkan halaman. N10 pada plan:288–291 dan ui.md:248–252 juga menjanjikan loading dan lanjutan pada halaman yang sama tanpa syarat halaman tetap terpasang.
  fix: Pisahkan varian kelima di T24.22. Buktikan bahwa 401 memicu pengakhiran act-as dan bahwa detail, dialog, payload, dan attempt lama hilang tanpa keputusan baru sebelum halaman dilepas. Rujuk tes lifecycle act-as yang membuktikan navigasi ke /user. Terapkan asersi GET tertahan dan hasil 200 atau 403 hanya ketika halaman tetap terpasang. Samakan N10 dan States dengan batas itu.
  disposition: Accepted. T24.22 keeps the four variants in which the page stays mounted, with the held read and its 200 or 403 result. The act-as end is the new case T24.23: the real 401 ends the act-as session, and the old detail, dialog, payload, and attempt are gone until the page unmounts, with no decision request. It asserts no later page state and cites `act-as-session.test.ts:340` for the navigation to `/user`. Note N10 names the two session changes that leave the page. The same limit in `ui.md` → States is `SA` work and goes into the `SA` follow-up commit. Lesson L440 extended.

- id: F2
  severity: low
  rule: FS01, FS12
  path: docs/plans/2026-12-04-qc-sampling-standard.md:281
  evidence: N10, T24.21, ui.md:248, dan README.md:424 memakai “a reload answered 401” sebagai perubahan sesi mutlak. api.ts:291–319 dapat memulihkan 401 akun melalui refresh dan replay. N16 pada plan:382–391 juga menghasilkan 401 untuk pembacaan lama yang dibatalkan tanpa mengakhiri sesi aktif. Kedua jalur ini berbeda dari 401 act-as pada varian kelima.
  fix: Sebut 401 yang mengakhiri sesi aktif pada N10, T24.21, States, dan Clarifications. Gunakan perubahan scope untuk mengenali transisi. Biarkan 401 yang pulih mengikuti hasil replay dan buang jawaban pembacaan yang dibatalkan.
  disposition: Accepted. Note N10 and T24.21 say "a 401 that ends the active session" and recognize it as a scope change. N10 adds that a repaired 401 gives the answer of the replay, and that the 401 of a cancelled read is dropped. The wording of `ui.md` → States and README → Clarifications goes into the `SA` follow-up commit. Lesson L440 extended.

- id: F3
  severity: low
  rule: FS12, DS-M07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:349
  evidence: N15 dan ui.md:222–224 menambahkan 403 “Account is not active” pada cabang yang menyatakan Alert tetap tampil. auth.bridge.ts:48–54 menghapus sesi lalu langsung membuka /login?notice=inactive. Alert milik halaman QC berhenti saat halaman dilepas.
  fix: Nyatakan bahwa Alert tanpa “Kirim Ulang” berlaku selama halaman tetap terpasang. Untuk akun nonaktif, catat pembersihan key dan payload serta pengalihan login yang sudah berlaku.
  disposition: Accepted. Note N15 says that the `Alert` without "Kirim Ulang" stays while the page stays mounted, and names the two changes that leave the page: the act-as end (`/user`) and the inactive account (`/login?notice=inactive`). The line of `ui.md` → States goes into the `SA` follow-up commit. Lesson L440 extended.

Coverage: Saya meninjau delta 5863af2b9..88d6d3ca8 pada plan dan lima dokumen modul. Ronde 5 F1 tertutup pada N16 dan T40.6, dengan GET A tertahan pada A → B → A dan pemeriksaan sesi, refresh, serta replay. F2 tertutup pada T14.11, dengan lima RM tanpa snapshot dan hitungan plan live serta tersimpan sebelum perbandingan trace. F3 tertutup untuk klasifikasi efek sesi pada N15, States, dan Clarifications. Ronde 6 F3 mencatat konsekuensi navigasi dari cabang baru. F4 tertutup pada pemisahan 403/404 dengan scope tetap di T24.21 dan penambahan 401 act-as di T24.22. Ekspektasi lanjutan pada T24.22 masih perlu perbaikan sesuai ronde 6 F1–F2. F5 tertutup pada T9.16, dengan cleanupQcCoverageWarehouses setelah kedua cleanup dan asersi gudang. F6 tertutup pada N14, commit SA 03a4446c0, dan ledger sa-follow-up. Saya memeriksa Codebase findings dan SOP decisions terkait, jalur API, FK dan urutan cleanup, prasyarat T9/T14/T40/T24, cakupan Vitest, serta ownership dan bukti hand-off menurut kebijakan di 4199180f1. Tidak ada temuan di luar delta.

### Coverage (owasp.md)
- Idempotency: found: F1 dan F3. Memeriksa retensi dan pelepasan attempt, key, serta payload menurut efek sesi. Memeriksa batas replay dan pembacaan tanpa pengiriman keputusan baru.
- Race conditions: not found: memeriksa pembatalan satu pembacaan pada A → B → A, guard sebelum efek autentikasi, dan urutan lock yang dirujuk untuk replay.
- N+1: not found: memeriksa jumlah RM tanpa snapshot, plan live, plan tersimpan, dan trace per tabel. Memeriksa deduplikasi pembacaan loader dan hook yang dirujuk.
- A01 Access control / API1 / API5 / API7: found: F1–F2. Memeriksa grant kategori, izin keputusan, dan penghapusan data setelah scope berubah. SSRF n/a karena delta tidak menerima URL. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found: memeriksa batas body yang dirujuk dan jalur kegagalan yang ada. CORS dan header berada di luar delta.
- A03 Supply chain: n/a: delta tidak mengubah dependensi atau lockfile.
- A04 Cryptography: not found: memeriksa bentuk plan_key dan isi authScope yang bebas token. Algoritme token dan cookie berada di luar delta.
- A05 Injection: not found: memeriksa batas masukan dan format plan_key yang dirujuk. Delta tidak menambah SQL, CSV, atau print.
- A06 Insecure design / API6: found: F1–F3. Memeriksa batas efek sesi, tindakan yang tersedia saat recovery, dan otoritas server atas keputusan.
- A07 Authentication / API2: found: F1–F3. Memeriksa refresh akun, 401 act-as, respons lama, dan 403 akun nonaktif.
- A08 Data integrity: not found: memeriksa FK RESTRICT, rollback cleanup Tracking, dan tindak lanjut kepemilikan SA. Callback dan outbox n/a.
- A09 Logging and alerting: not found: memeriksa rujukan untuk activity log dan penghilangan body. Alerting infrastruktur berada di luar delta.
- A10 Exceptional conditions: found: F1–F3. Memeriksa recovery setelah 401, 403, 404, perubahan scope, dan pelepasan halaman.
- API3 Object properties: not found: memeriksa kontrak plan_key, payload keputusan, dan pemisahan plan live dari snapshot.
- API4 Resource consumption: not found: memeriksa trace T14.11, batas matriks, dan jumlah GET loader serta hook.
- API9 Inventory: not found: memeriksa konsumen Incoming detail dan pemeriksaan contoh Postman yang dirujuk.
- API10 Third-party APIs: n/a: delta tidak menambah konsumen API pihak ketiga.

Limitations: Review statis pada HEAD 88d6d3ca8. Perintah team:whoami mencoba fetch dan gagal menjangkau origin/staging. Saya memeriksa kebijakan dari commit lokal 4199180f1. Worktree tetap bersih. Tes, build, gate, migrasi, dan browser tidak dijalankan sesuai dispatch. Bukti runtime menunggu eksekusi.
