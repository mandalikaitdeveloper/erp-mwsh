# Post-approval CODE delta review, round 5

Reviewer: Codex `gpt-6.2-sol`, effort `high`, the same reviewer as [round 4](2026-12-01-rm-model-safety-code-delta-r4.md).
Read-only Orca dispatch `ctx_b39848cf76a1` (message `msg_15d1fe76aaad`) in the detached review worktree
`mackerel-review` at `41745f312`. `git status --short` was empty after the review. Delta `e8b68a095..41745f312`:
lessons L356 and L361–L363, the lessons index, the plan ledger, and the round 3 and round 4 records.
Author: the Claude coordinator. This is the last round of the review cap (Full tier, 5 rounds).

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: REVISE
Summary: [Certain] Pemulihan L363 masih dapat meloloskan Redis yang salah pada port 6380. Keempat Rule identik dengan indeks, dan kutipan ronde 4 identik dengan pesan Orca asli. Plan menambah 24 baris ledger sejak persetujuan 22149ead7, sedangkan delta ronde 5 mengganti satu baris dan menambah dua baris di bawah ## Ledger.

Findings:
- id: M32
  severity: medium
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L363-check-test-redis-owner.md:35
  evidence: Langkah 2 mencari listener pada semua alamat. Langkah 6 mengulang PING setelah mencoba menyalakan Redis, tetapi melewati pemeriksaan identitas 6380. Jika upaya itu gagal karena instans lain lebih dulu mengikat alamat, PONG dari instans lain dapat meloloskan langkah 5. Worker memeriksa host, port, dan indeks di test-environment.ts:66–74. Worker kemudian memanggil flushdb di setup.ts:230–232.
  fix: Mulai Redis sementara hanya jika alamat dan port tujuan kosong. Pastikan Redis berhasil memakai alamat itu. Setelah pemulihan, cocokkan identitas Redis pada host efektif dan port 6380 sebelum memulai suite. Gunakan pencocokan ID server pada plan:218 sebagai contoh.

- id: M33
  severity: low
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L363-check-test-redis-owner.md:26
  evidence: Guard menyatakan fallback environment untuk semua run. test-parallel.ts:305–309 menerapkannya pada run serial. Plan paralel memakai hasil parse .env.test di :311–315, mewajibkan REDIS_HOST di :126–127, dan menetapkan port di :136. preload.ts:12–13 menetapkan port dan indeks worker.
  fix: Batasi penjelasan fallback pada run serial. Untuk suite paralel, nyatakan sumber target dan rentang indeks worker.

- id: M34
  severity: low
  rule: docs/conventions/writing-standard.md aturan 11 dan 14
  path: docs/lessons/L363-check-test-redis-owner.md:39
  evidence: Langkah 5 memeriksa PONG pada kedua port. Langkah 6 mengulang pemeriksaan setelah pemulihan. Prosedur masih belum menyatakan syarat PONG pada langkah yang mengizinkan suite dimulai, seperti diminta M30.
  fix: Tambahkan langkah sebelum cleanup yang diawali syarat bahwa kedua port menjawab PONG.

- id: M35
  severity: low
  rule: docs/conventions/writing-standard.md aturan 11
  path: docs/lessons/L363-check-test-redis-owner.md:41
  evidence: Langkah 7 menempatkan syarat “only when no other run uses it” setelah perintah stop.
  fix: Pindahkan syarat tersebut ke awal kalimat sebelum perintah stop.

- id: M36
  severity: low
  rule: docs/conventions/writing-standard.md aturan 16
  path: docs/lessons/L363-check-test-redis-owner.md:24
  evidence: Paragraf Guard pada baris 24–30 memuat tujuh kalimat, termasuk “None yet.” Batasnya enam kalimat.
  fix: Pisahkan penjelasan aturan slot dari langkah konfirmasi target efektif.

Fixed from round 4:
M25: partly fixed. L363:24–30 merujuk §6.4, meminta konfirmasi target efektif, dan melarang overlap tanpa bergantung pada urutan start. Cakupan fallback masih terlalu luas, lihat M33.
M26: partly fixed. L363:35–36 meminta identifikasi Redis 6380 sebelum PING. Pemulihan pada baris 40 melewati pemeriksaan itu, lihat M32.
M27: fixed. L356:29–30 menjelaskan bahwa fast-forward menggeser HEAD dari SHA review.
M28: fixed. L361:24 memisahkan larangan menyalin kunci asli dari alasannya.
M29: fixed. L362:19 menempatkan folder di dekat kata “load”. Indeks:373 memuat Rule yang sama.
M30: partly fixed. L363:34–40 menyebut kedua port dan memisahkan PING dari pemeriksaan PONG. Syarat sebelum start masih perlu dinyatakan, lihat M34.
M31: fixed. Plan:252 memakai Stage verify. Catatan ronde 3:92 mencatat koreksi Stage.

Coverage: Delapan file delta e8b68a095..41745f312, M25–M31, dan empat pasangan Rule dan indeks. Saya memeriksa evidence ledger, laporan T17 di 4ce637017, kode whoami, OIDC, runner dan isolasi Redis. Saya juga memeriksa writing-standard, flow §6.4 dan §7, POLICY item 3.2, dan kutipan ronde 4 terhadap pesan Orca msg_93f360fadff0.
Limitations: Saya tidak menjalankan tes atau gate sesuai batas dispatch. Hasil lessons.ts check dan check:security berasal dari koordinator. Bukti insiden berasal dari ledger dan laporan QA.
```

## Dispositions

The review cap is reached with one medium finding open (M32). `docs/ai-development-flow.md` §5 makes this a
stop for the owner. On 2026-12-01 the owner chose: shorten L363 and run one more round (round 6). M32 and
M33–M35 came from the step-by-step procedure in the L363 Guard, so the coordinator removed it.

| ID | Severity | Disposition |
|---|---|---|
| M32 | medium | Fixed by removal. The L363 Guard has no recovery procedure now. The rule asks to confirm the test Redis on 6380, not only a `PONG`. The Guard says that a `PONG` alone does not identify the server, and points to the server match of plan ledger row `env O7 disposable parallel slot` |
| M33 | low | Fixed by removal. The Guard no longer states the environment fallback |
| M34 | low | Fixed by removal. The numbered steps are gone |
| M35 | low | Fixed by removal. The stop step is gone |
| M36 | low | Fixed. The Guard paragraph has four sentences |
