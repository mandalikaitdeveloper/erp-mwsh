# PLAN review r7 — QC sampling standard

- Reviewed commit: `9d2fc05c5` (branch `feature/qc-aql-engine`)
- Stage: PLAN, round 7 (delta `88d6d3ca8..9d2fc05c5`). The cap was 5; the user allowed rounds 6
  and 7 on 2026-12-04
- Reviewer: Codex CLI through Orca (dispatch `ctx_89f5f70372fa`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `ARC` and `SA`)
- Verdict: APPROVED (4 findings, all low)
- `git status --short` in the review worktree after the review: clean, HEAD `9d2fc05c5`
- Dispositions: 4 accepted, 0 rejected. No fix changes a BR, AC, or AB row.
- Structure of the fix: no new task and no new case. Low findings start no new round
  (`orchestrator/references/review-loop.md`). The PLAN review loop is closed.

## Reviewer reply (verbatim) with dispositions

Verdict: APPROVED
Summary: [Certain] Saya meninjau delta PLAN ronde 7 pada 9d2fc05c5 dan memeriksa ketiga disposisi ronde 6. Pemisahan kasus act-as dan batas tampilan Alert sudah masuk ke plan dan dokumen modul. Empat temuan low tersisa, termasuk satu rujukan yang keliru pada perbaikan F2 ronde 6.

Findings:
- id: F1
  severity: low
  rule: FS12, FQ08
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1200
  evidence: T24.21 menyatakan T24.22 dan T24.23 menguji 401 yang mengakhiri sesi. Empat varian T24.22 pada baris 1202–1204 mengubah akun, memulai act-as, atau mengubah grants. Hanya T24.23 mendapat 401 sebagai pemicu.
  fix: Rujuk T24.23 untuk 401 yang mengakhiri act-as. Rujuk T24.22 untuk perubahan scope saat halaman tetap terpasang.
  disposition: Accepted. T24.21 cites T24.23 for the 401 that ends the act-as session, and T24.22 for the scope changes on a page that stays mounted. No lesson: a one-step slip.
- id: F2
  severity: low
  rule: FQ08
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1212
  evidence: T24.23 mewajibkan asersi selama halaman terpasang, tetapi tidak mewajibkan satu observasi setelah 401 dan sebelum halaman dilepas. Jika harness segera melepas halaman saat navigasi, DOM kosong walaupun logika halaman tidak pernah menyembunyikan detail lama atau mengosongkan slot. Tes lifecycle di apps/web/src/test/auth/act-as-session.test.ts:340 membuktikan navigasi saja.
  fix: Minta satu observasi setelah perubahan scope akibat 401 saat halaman masih terpasang. Periksa bahwa detail dan dialog lama hilang, slot kosong, dan tidak ada permintaan keputusan. Pertahankan tes lifecycle sebagai bukti navigasi.
  disposition: Accepted. T24.23 keeps the page mounted after the 401 and observes it at least once after the scope change; the assertions run in each observation. The lifecycle test stays the proof of the navigation. Lesson L472 extended.
- id: F3
  severity: low
  rule: L007, L268
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1256
  evidence: Baris AC34 dan AB4 pada baris 1270–1271 menambahkan T24.23 sebagai bukti langsung. Kasus 401 act-as itu memeriksa pembuangan attempt dan data. AC34 pada README.md:203 memerlukan pembukaan ulang dan replay satu keputusan dengan satu plan. AB4 pada README.md:220 memerlukan 403 karena grant kategori PO. Bukti langsung tetap ada di T24.14 dan T15.10 untuk AC34, serta T14.12 untuk AB4.
  fix: Hapus T24.23 dari dua pemetaan langsung. Pertahankan kasus itu pada baris UI coverage untuk recovery.
  disposition: Accepted. The AC34 row and the AB4 line no longer cite T24.23. The UI coverage row of the recovery keeps it. No lesson: a one-step slip.
- id: F4
  severity: low
  rule: FS01, FS12
  path: docs/plans/2026-12-04-qc-sampling-standard.md:293
  evidence: N10 menyebut dua perubahan sesi yang meninggalkan halaman. N15 pada baris 359–361 dan ui.md:225 menggunakan batas yang sama. Pada 401 akun biasa, refresh yang mengembalikan akun lain juga mengakhiri sesi dan membuka /login?notice=account_changed melalui apps/web/src/features/auth/auth.bridge.ts:37–43 dan apps/web/src/features/auth/auth.refresh-lock.ts:143–165.
  fix: Nyatakan pengakhiran act-as dan akun nonaktif sebagai contoh navigasi. Pertahankan syarat bahwa asersi halaman berlaku selama halaman terpasang.
  disposition: Accepted. Notes N10 and N15 name the act-as end and the inactive account as examples, add the refresh that returns another account, and keep the condition that a page assertion holds only while the page is mounted. The same wording in `ui.md` → States is `SA` work and goes into the `SA` follow-up commit. No lesson: a one-step slip.

Coverage: Saya memeriksa delta 88d6d3ca8..9d2fc05c5 pada plan dan lima dokumen modul, dengan bagian Codebase findings dan SOP decisions yang terkait. F1 ronde 6 menutup tuntutan GET tertahan setelah act-as berakhir melalui T24.22, T24.23, N10, dan ui.md States. Temuan F2 pada ronde ini memperjelas cara memastikan observasi sebelum unmount. F2 ronde 6 memperbaiki klasifikasi 401 melalui N10, T24.21, ui.md States, dan README Clarifications. T40.6 mencakup jawaban read yang dibatalkan. Sisa rujukan T24.21 ada pada F1 ronde ini. F3 ronde 6 tertutup melalui N15 dan ui.md States. Keduanya membatasi Alert pada halaman terpasang dan mencatat navigasi akun nonaktif. Saya memeriksa API client, bridge dan store autentikasi, lifecycle act-as, shell, outcome hook, Incoming detail, kontrak API, aturan data, dan flow. T24.23 berjalan pada glob test:ui. T24 mendapat T40 melalui T23 dan dapat memakai lifecycle yang ada. Perubahan ARC dan tindak lanjut SA mengikuti kebijakan path pada 4199180f1. Delta menambah nol konflik path antar-track dan tidak mengubah BR, AC, atau AB.

### Coverage (owasp.md)
- Idempotency: found: F2–F3. Saya memeriksa pembuangan key dan payload saat scope berubah, batas replay, dan bukti satu keputusan dengan satu plan.
- Race conditions: not found: saya memeriksa guard read A → B → A pada N16 dan T40.6, serta rujukan held lock pada T15.11.
- N+1: not found: saya memeriksa read tertahan per slug dan scope, deduplikasi di T40.3, dan bukti query count di T14.11. Delta tidak menambah read per lot.
- A01 Access control / API1 / API5 / API7: found: F2–F3. Saya memeriksa grant kategori, izin keputusan, dan deteksi sisa data scope lama. SSRF n/a karena delta tidak menerima URL. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found: saya memeriksa 403 dari permission dan akun nonaktif. Delta tidak mengubah batas body, CORS, atau header.
- A03 Supply chain: n/a: delta tidak mengubah dependensi atau lockfile.
- A04 Cryptography: not found: saya memeriksa bahwa scope dan attempt yang dirujuk tidak menggunakan token sebagai key cache. Algoritme token dan cookie berada di luar delta.
- A05 Injection: not found: saya memeriksa bahwa T24.23 memakai respons stub dan memeriksa nilai yang sudah dirender. Delta tidak menambah SQL, CSV, atau HTML print.
- A06 Insecure design / API6: found: F2–F3. Saya memeriksa batas recovery, otoritas server atas keputusan, dan bukti bahwa pergantian scope tidak memicu POST keputusan.
- A07 Authentication / API2: found: F1 dan F4. Saya memeriksa refresh dan replay, 401 act-as, 401 read yang dibatalkan, refresh milik akun lain, dan 403 akun nonaktif.
- A08 Data integrity: not found: saya memeriksa satu snapshot plan untuk replay keputusan serta status dan urutan lock yang dirujuk. Callback dan outbox n/a.
- A09 Logging and alerting: n/a: delta tidak menambah perubahan aktivitas, metadata log, atau alerting infrastruktur.
- A10 Exceptional conditions: found: F1–F2 dan F4. Saya memeriksa 401, 403, 404, perubahan scope, dan pelepasan halaman.
- API3 Object properties: not found: saya memeriksa batas payload keputusan dan pemisahannya dari plan yang dihitung server. Delta tidak mengubah DTO.
- API4 Resource consumption: not found: saya memeriksa read yang dibatalkan dan batas replay setelah refresh. Delta tidak mengubah batas request.
- API9 Inventory: not found: saya memeriksa jalur Incoming detail dan keputusan yang dipakai kasus baru. Delta tidak menambah endpoint atau konsumen.
- API10 Third-party APIs: n/a: delta tidak menambah konsumen API pihak ketiga.

Limitations: Review statis pada HEAD 9d2fc05c5. Saya memakai snapshot kebijakan 4199180f1 karena team:whoami memanggil git fetch dan dispatch hanya mengizinkan perintah baca-saja. Worktree tetap bersih. Bukti runtime menunggu eksekusi. Tes, build, gate, dan browser tidak dijalankan pada ronde ini.
