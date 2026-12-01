# Post-approval CODE delta review, round 4

Reviewer: Codex `gpt-6.2-sol`, effort `high`, the same reviewer as [round 3](2026-12-01-rm-model-safety-code-delta-r3.md).
Read-only Orca dispatch `ctx_195885a79ea4` in the detached review worktree `mackerel-review` at `e8b68a095`.
Delta `8a213cdaf..e8b68a095`: lessons L356 and L361–L363, the lessons index, the plan ledger, and the round 3
record. Author: the Claude coordinator. The reviewer reported that one `git status --short` call refreshed Git
index metadata; HEAD and the worktree content did not change.

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: REVISE
Summary: [Certain] Guard L363 masih menyisakan dua skenario yang dapat menghapus data Redis saat tes berjalan. Empat aturan cocok persis dengan indeks, dan catatan ronde 3 identik dengan pesan Orca asli. Sejak 22149ead7, plan hanya menambah 22 baris di bawah ## Ledger. Delta ronde 4 sendiri mengganti tiga baris dan menambah empat baris di bagian itu.

Findings:
- id: M25
  severity: medium
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L363-check-test-redis-owner.md:27
  evidence: Guard hanya melarang memulai tes serial pada indeks worker yang sudah berjalan. Ledger:217 mencatat tes serial pada 6380/9. Jika tes serial itu mulai dahulu, suite paralel dengan sembilan worker kemudian memakai indeks 9 dan mengosongkannya. Mode serial tidak memakai run lock, sesuai test-parallel.ts:305–309. Baris 309 juga mewariskan process.env untuk variabel yang absen dari .env.test, sehingga menyebut .env.test saja tidak menjelaskan target efektif.
  fix: Sebelum salah satu run mulai, konfirmasi target Postgres dan host, port, serta indeks Redis efektif sesuai §6.4. Cegah overlap pada instans dan indeks yang sama, tanpa bergantung pada urutan start.
- id: M26
  severity: medium
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L363-check-test-redis-owner.md:36
  evidence: Langkah 2–5 mencari listener dan menerima PONG, tetapi tidak meminta konfirmasi bahwa listener 6380 adalah instans Redis tes yang dimaksud. Redis milik tugas lain juga menjawab PONG. Guard worker di test-environment.ts:66–74 hanya memeriksa host loopback, port, dan indeks. Suite kemudian dapat mengosongkan indeks instans yang salah melalui setup.ts:230–232. Ledger:218 menunjukkan cek yang membedakannya, yaitu mencocokkan ID server dengan kontainer tugas.
  fix: Konfirmasi identitas Redis tes pada 6380 sebelum menjalankan suite. Terima instans tes bersama yang terkelola setelah identitas dan alokasi indeksnya cocok.
- id: M27
  severity: low
  rule: docs/conventions/writing-standard.md aturan 15
  path: docs/lessons/L356-fetch-main-https-when-whoami-falls-back.md:29
  evidence: Peringatan pinned worktree sekarang mendahului fast-forward. Peringatan itu belum memberi alasan, seperti yang diminta aturan 15.
  fix: Jelaskan bahwa fast-forward dapat memindahkan HEAD dari SHA yang ditugaskan untuk review.
- id: M28
  severity: low
  rule: docs/conventions/writing-standard.md aturan 6
  path: docs/lessons/L361-qa-dev-env-throwaway-oidc-key.md:24
  evidence: Kalimat peringatan yang baru berisi 21 kata. Batas kalimat instruksi adalah 20 kata.
  fix: Tulis larangan dan alasan sebagai dua kalimat.
- id: M29
  severity: low
  rule: docs/conventions/writing-standard.md aturan 1 dan 2
  path: docs/lessons/L362-node-playwright-from-bun-cache.md:19
  evidence: Frasa “from a folder outside the repo” langsung mengikuti “cached Chromium build”. Frasa itu dapat terbaca sebagai lokasi Chromium. Guard:26 dan ledger:233 menerapkan syarat lokasi pada paket Node Playwright.
  fix: Kaitkan lokasi folder langsung dengan paket Node Playwright. Salin aturan yang sama ke indeks.
- id: M30
  severity: low
  rule: docs/conventions/writing-standard.md aturan 8, 11 dan 14
  path: docs/lessons/L363-check-test-redis-owner.md:36
  evidence: Langkah 2 menyebut port kedua dengan “and the same for 6379”. Langkah 3 menggabungkan pengiriman PING dan pemeriksaan respons. Langkah 5 menaruh syarat PONG setelah perintah start.
  fix: Nyatakan kedua port secara eksplisit. Pisahkan pengiriman PING dari pemeriksaan PONG. Awali instruksi start dengan syarat bahwa kedua port menjawab PONG.
- id: M31
  severity: low
  rule: docs/ai-development-flow.md §7
  path: docs/plans/2026-11-30-rm-model-safety.md:252
  evidence: Baris baru “control Redis” memakai Stage env. Daftar Stage di flow:442–445 tidak memuat env.
  fix: Gunakan Stage verify untuk catatan verifikasi kesiapan Redis kontrol.

Fixed from round 3:
M17: partly fixed. L363:27–30 menghapus klaim bahwa tes serial tidak memakai 6380 dan melarang konflik saat worker sudah berjalan. Target efektif dan urutan start sebaliknya masih terbuka, lihat M25.
M18: fixed. L363:34–39 memakai host dari .env.test untuk kedua port dan mengulang PING setelah start. Pemeriksaan identitas instans terpisah, lihat M26.
M19: fixed. L356:29–30 menempatkan larangan dan syarat izin sebelum fast-forward. Alasan peringatan masih terbuka, lihat M27.
M20: fixed. Ledger:243 identik dengan baris QA r2 di 047dc1ecf. Ledger:264 mencatat basis 22149ead7. Pemeriksaan dari basis itu menghasilkan 22 penambahan dan nol penghapusan, seluruhnya di bawah ## Ledger. Pemeriksaan dari 8a213cdaf menghasilkan tujuh penambahan dan tiga penghapusan di bagian itu.
M21: fixed. Ledger:260 memakai Stage verify untuk delta r1 M1–M8.
M22: fixed. Ledger:250–253 menempatkan 6380 sebelum run 1, setup database sesudah run 1, dan 6379 sesudah run 2. L363:44–45 mengutip baris yang relevan.
M23: fixed. L362:19 dan indeks:373 membedakan paket Node Playwright dari build Chromium. Ledger:233 mencatat Playwright 1.65.1 dan build 1255. Lihat M29 untuk cakupan frasa lokasi.
M24: fixed. L361:24 menyebut alasan larangan. oidc-signing.ts:53–63 mengonfirmasi bahwa aplikasi mengimpor JWK privat untuk penandatanganan. Lihat M28 untuk batas kata.

Coverage: Tujuh file delta 8a213cdaf..e8b68a095, temuan M17–M24, dan empat pasangan Rule dan indeks. Saya memeriksa POLICY item 3, flow §6.4 dan §7, writing-standard, kode whoami, runner dan isolasi Redis, kode OIDC, ledger, serta laporan T17 di 4ce637017. Kutipan ronde 3 identik dengan body Orca msg_937efda25e77.
Limitations: Tes dan gate tidak dijalankan. Hasil lessons.ts check dan check:security berasal dari koordinator. Rincian insiden berasal dari ledger dan catatan QA. Satu panggilan git status --short tampaknya menyegarkan metadata indeks Git. HEAD dan isi worktree tidak berubah.
```

## Dispositions

All seven findings are accepted. For M25 and M26 the coordinator chose fewer claims, not a longer procedure.
`docs/ai-development-flow.md` §6.4 owns the slot rules, and L363 now defers to it.

| ID | Severity | Disposition |
|---|---|---|
| M25 | medium | Fixed. L363 Guard defers the slot rules to §6.4 and asks to confirm the effective Postgres target and Redis host, port and index before any run. It names the `process.env` fallback (`test-parallel.ts:309`). It keeps a serial run off every index of a parallel suite on the same Redis, whichever run starts first |
| M26 | medium | Fixed. L363 step 2 identifies the process on 6380 with `lsof` and checks that it is the managed test Redis or one that the run started, before any `PING` |
| M27 | low | Fixed. L356 gives the reason: a fast-forward moves the HEAD of a pinned worktree away from the reviewed SHA |
| M28 | low | Fixed. L361 warning is two sentences |
| M29 | low | Fixed. L362 rule puts "from a folder outside the repo" next to "load". Index row changed |
| M30 | low | Fixed. L363 steps name both ports, separate the `PING` from the `PONG` check, and repeat steps 3 to 5 after a start |
| M31 | low | Fixed. Row `control Redis` uses Stage `verify`. The round 3 record names the new Stage |
