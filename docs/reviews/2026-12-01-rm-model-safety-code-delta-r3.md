# Post-approval CODE delta review, round 3

Reviewer: Codex `gpt-6.2-sol`, effort `high`, the same reviewer as [round 2](2026-12-01-rm-model-safety-code-delta-r2.md).
Read-only Orca dispatch `ctx_456e05139082` in the detached review worktree `mackerel-review` at `8a213cdaf`.
`git status --short` was empty before the review. Delta `ef69f861f..8a213cdaf`: lessons L371–L373 and
L376–L378, the lessons index, the plan ledger, and the round 1 and round 2 records. Author: the Claude coordinator.

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: REVISE
Summary: [Certain] Aturan pemeriksaan dua port sudah terbatas pada suite paralel, tetapi Guard L378 masih salah menyatakan bahwa tes serial tidak memakai port 6380. Enam aturan cocok persis dengan indeks dan kutipan ronde 2 identik dengan pesan Orca asli. Delta ronde 3 mengganti tiga baris ledger, sementara rentang dari SHA yang disetujui 22149ead7 hanya menambah 18 baris di bawah ## Ledger.

Findings:
- id: M17
  severity: medium
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L378-check-test-redis-owner.md:25
  evidence: "uses no Redis on 6380" melebihkan jaminan runner. test-parallel.ts:304–309 meneruskan .env.test ke proses serial. Ledger:217 mencatat tes serial yang benar-benar memakai 6380/9. Jika suite paralel memakai sembilan worker, tes serial di indeks 9 bisa menghapus data worker 9 melalui flushRedis di setup.ts:230–232.
  fix: Nyatakan bahwa mode serial memakai host, port, dan indeks dari .env.test. Saat berjalan bersamaan, pastikan target serial tidak memakai indeks worker aktif. Pertahankan pemeriksaan pasangan database dan Redis sesuai §6.4.
- id: M18
  severity: low
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L378-check-test-redis-owner.md:30
  evidence: Guard meminta PING per port tanpa menyebut host yang dipakai runner. PONG dari 127.0.0.1 dapat lulus ketika runner memakai ::1 dan tidak dapat terhubung. Runner memakai plan.redisHost di test-parallel.ts:316, dan AC5 memakai redisHost di parallel-redis-isolation.test.ts:71–76. Guard juga berhenti pada langkah start tanpa mengulang probe.
  fix: Gunakan REDIS_HOST dari konfigurasi tes untuk kedua probe. Ulangi PING setelah menyalakan instans sementara dan lanjutkan setelah menerima PONG.
- id: M19
  severity: low
  rule: docs/conventions/writing-standard.md aturan 11 dan 15
  path: docs/lessons/L371-fetch-main-https-when-whoami-falls-back.md:29
  evidence: Guard meletakkan syarat izin setelah "Move a working branch" dan larangan untuk worktree yang dipatok setelah perintah fast-forward. Aturan 11 dan 15 menempatkan syarat dan peringatan sebelum instruksi.
  fix: Letakkan larangan untuk worktree review sebelum langkah fast-forward. Awali langkah dengan syarat bahwa pembaruan cabang itu diizinkan.
- id: M20
  severity: low
  rule: POLICY.md → Manual merge rule item 3
  path: docs/plans/2026-11-30-rm-model-safety.md:243
  evidence: Delta ef69f861f..8a213cdaf mengganti baris QA r2 yang sudah tercatat di 047dc1ecf, serta dua baris CODE r1. Tidak ada perubahan sebelum ## Ledger. Pemeriksaan terhadap SHA 22149ead7 lulus karena semua baris tersebut baru sejak SHA itu. Delta ronde 3 sendiri bukan penambahan baris saja.
  fix: Pertahankan baris QA r2 yang sudah tercatat. Tambahkan koreksi terpisah bila perlu. Catat cakupan pengecekan append-only terhadap SHA yang disetujui.
- id: M21
  severity: low
  rule: docs/ai-development-flow.md §7
  path: docs/plans/2026-11-30-rm-model-safety.md:259
  evidence: Baris baru "delta r1 M1–M8" memakai Stage fix. Daftar Stage di flow:442–445 tidak memuat fix.
  fix: Gunakan Stage verify untuk baris yang mencatat hasil pemeriksaan perbaikan.
- id: M22
  severity: low
  rule: lessons-learned → Evidence
  path: docs/plans/2026-11-30-rm-model-safety.md:251
  evidence: Baris env di 250 mencatat start Redis 6380 dan 6379 sebelum baris run 2. Baris run 2 menyatakan Redis 6379 belum aktif dan baru dimulai setelah run itu. L378:36 mengutip kedua baris untuk urutan insiden.
  fix: Catat kapan setiap instans mulai. Tempatkan start Redis 6379 setelah kegagalan run 2.
- id: M23
  severity: low
  rule: docs/conventions/writing-standard.md aturan 1 dan 2
  path: docs/lessons/L377-node-playwright-from-bun-cache.md:19
  evidence: "Node Playwright of the cached Chromium version" mengaburkan dua nomor yang berbeda. Ledger:233 mencatat Playwright 1.65.1 dan Chromium build 1255. Guard:25 sudah menjelaskan bahwa browsers.json memetakan keduanya.
  fix: Sebut paket Node Playwright yang cocok dengan build Chromium dalam cache. Samakan aturan di indeks.
- id: M24
  severity: low
  rule: docs/conventions/writing-standard.md aturan 15
  path: docs/lessons/L376-qa-dev-env-throwaway-oidc-key.md:24
  evidence: Peringatan "Never copy a real key into a QA env" sudah sebelum prosedur. Peringatan itu belum menjelaskan alasannya, seperti yang diminta aturan 15.
  fix: Tambahkan alasan singkat bahwa kunci asli memberi lingkungan QA akses ke materi penandatanganan lingkungan asal.

Fixed from round 2:
M9: partly fixed. L378:20 dan indeks:374 membatasi pemeriksaan dua port pada suite paralel. Pernyataan tentang port serial di L378:25 masih keliru, lihat M17.
M10: partly fixed. L378:29–32 memisahkan lsof, PING, start, dan stop. PING belum mengikat host runner atau memeriksa ulang setelah start, lihat M18.
M11: fixed. L378:36 mengutip ledger:251, yang mencatat nama AC5 dan pesan "Connection is closed". Urutan start masih perlu diperjelas, lihat M22.
M12: fixed. L371:13–15 menyebut origin sebagai sumber transport. L371:26–30 memisahkan pembaruan ref dari fast-forward berizin. Ledger:247 mencatat fallback whoami. Urutan peringatannya masih perlu diperbaiki, lihat M19.
M13: fixed. L372:24–26 memisahkan parsing dan pencetakan. L376:24–30 menempatkan larangan sebelum prosedur dan memisahkan ekspor JWK dari penambahan metadata. Lihat M24 untuk alasan peringatan.
M14: fixed. L373:23–29 membedakan 38 digit untuk S dan M1 dari 22 digit untuk produk BOM. Angkanya cocok dengan recipe-bom.shared.ts:65 dan recipe-bom.utils.ts:12.
M15: fixed. L377:19 dan indeks:373 menempatkan paket di folder alat di luar repo. Guard:27 tetap menjalankan harness dari .design-board. Lihat M23 untuk istilah versi.
M16: fixed. Ledger:257–258 dan :260 memakai review-CODE r1/r2 dan verify untuk git blame. Kolom Exit mencantumkan putusan, SHA, dan jumlah temuan medium terbuka. Git blame mengonfirmasi atribusi baris 17–18 dan 402. Baris baru lain punya masalah format, lihat M20–M21.

Coverage: Sepuluh file delta ef69f861f..8a213cdaf. L371–L373 dan L376–L378, enam baris indeks, ledger, kedua catatan review, POLICY item 3, flow §6.4 dan §7, review-loop, writing-standard, sumber whoami, kode Redis dan OIDC, review Decimal/BOM, serta bukti browser T17 di 4ce637017. Kutipan ronde 1 dan 2 identik dengan pesan Orca msg_91547f164ca8 dan msg_d667c79e3c85.
Limitations: Review baca saja. Tes dan gate tidak dijalankan. Hasil gate berasal dari koordinator. Insiden kredensial dan keluaran asli run AC5 diperiksa melalui catatan yang tersedia. Kegagalan tes FG reject tetap menjadi pemblokir merge yang tercatat di ledger:258.
```

## Dispositions

The coordinator read `apps/api/scripts/test-parallel.ts:298-318`, `apps/api/src/test/setup.ts:224-234` and
`apps/api/src/test/preload.ts:4-13` before it accepted M17. All eight findings are accepted.

| ID | Severity | Disposition |
|---|---|---|
| M17 | medium | Fixed. L378 Guard: a scoped serial run uses the host, port and index of `.env.test` (`test-parallel.ts:308-309`); worker K uses index K (`preload.ts:13`); `flushRedis` empties the run's index (`setup.ts:230-232`). Never run a serial run on the index of a running worker |
| M18 | low | Fixed. L378 Guard reads `REDIS_HOST` from `.env.test` for both probes, and sends `PING` again after a temporary start |
| M19 | low | Fixed. L371 step 2 states the pinned-worktree warning and the permission condition before the fast-forward |
| M20 | low | Fixed. The QA r2 row has its recorded text from `047dc1ecf` again. New row `verify append-only ledger check` records the POLICY item 3.2 check against the approved `22149ead7`: the text above `## Ledger` is unchanged and every changed line is an added row |
| M21 | low | Fixed. Row `delta r1 M1–M8` uses Stage `verify` |
| M22 | low | Fixed. Row `env final verify slot` covers only the 6380 Redis (before run 1) and the database (after run 1). New row `env control Redis` (Stage `verify` after round 4, M31) records the 6379 Redis after run 2. L378 cites both |
| M23 | low | Fixed. L377 rule names the Node Playwright that matches the cached Chromium build. Index row changed |
| M24 | low | Fixed. L376 gives the reason: a real key gives the QA env the signing material of its source env |
