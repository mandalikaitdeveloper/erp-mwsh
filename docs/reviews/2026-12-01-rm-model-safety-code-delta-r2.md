# Post-approval CODE delta review, round 2

Reviewer: Codex `gpt-6.2-sol`, effort `high`, the same reviewer as [round 1](2026-12-01-rm-model-safety-code-delta-r1.md).
Read-only Orca dispatch `ctx_514f0f1de2da` in the detached review worktree `mackerel-review` at `ef69f861f`.
`git status --short` was empty before the review. Delta `2cfaf8a44..ef69f861f`: lessons L371–L373 and
L375–L379, the lessons index, the plan ledger, and the round 1 record. Author: the Claude coordinator.

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: REVISE
Summary: [Certain] L378 masih mewajibkan dua port Redis untuk tes serial, padahal §6.4 membedakan tes serial dan paralel. Delapan aturan cocok dengan indeks, dua baris baru berada setelah ## Ledger, dan kutipan ronde 1 identik dengan pesan Orca asli.

Findings:
- id: M9
  severity: medium
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L378-check-test-redis-owner.md:20
  evidence: "Before an API test run" mencakup tes serial. apps/api/scripts/test-parallel.ts:5–8 menyatakan tes dengan filter berjalan serial tanpa Redis 6380. §6.4 juga menetapkan tes serial saat proses paralel lain memegang lock.
  fix: Batasi pemeriksaan dua port pada suite paralel penuh. Untuk tes serial, periksa target .env.test dan reservasi indeks sesuai §6.4. Sinkronkan aturan di indeks.
- id: M10
  severity: low
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L378-check-test-redis-owner.md:25
  evidence: lsof membuktikan ada listener TCP. Proses yang mendengar pada alamat lain atau layanan selain Redis juga memenuhi pemeriksaan itu. Runner memeriksa PING/PONG di test-parallel.ts:184–198. Guard juga menyatukan langkah menjalankan dan menghentikan Redis dalam satu kalimat.
  fix: Gunakan lsof untuk mengidentifikasi proses dan PING untuk memeriksa tiap endpoint yang dipakai. Tulis langkah penghentian terpisah. Batasi penghentian pada instans sementara yang dimulai untuk run itu dan sudah bebas dari pemakai.
- id: M11
  severity: low
  rule: lessons-learned → When to write one
  path: docs/lessons/L378-check-test-redis-owner.md:8
  evidence: Ledger:236 merekam dua port mati. Ledger:249 dan parallel-redis-isolation.test.ts:62–81 mendukung kebutuhan port 6379. Ledger:250 mencatat P2002 pada tes FG reject. Sumber yang dikutip belum mencatat kegagalan AC5 dengan pesan "Connection is closed".
  fix: Kutip catatan run yang memuat nama tes dan pesan tersebut. Jika catatannya tidak tersedia, batasi Symptom pada penghentian layanan yang terdokumentasi.
- id: M12
  severity: low
  rule: .agents/prompt-review.md aturan 2 dan 4
  path: docs/lessons/L371-fetch-main-https-when-whoami-falls-back.md:28
  evidence: Langkah 2 memerintahkan fast-forward checkout aktif tanpa syarat. Checkout pada commit leluhur origin/main dapat berpindah dari SHA yang ditetapkan untuk review. scripts/team-config.ts:149–157 hanya memerlukan ref origin/main untuk membaca kebijakan. Ledger:253 mencatat fetch skrip verifikasi, bukan keluaran whoami.
  fix: Jadikan pembaruan ref sebagai prosedur untuk fallback. Cantumkan fast-forward hanya untuk pembaruan cabang yang diizinkan. Sebut origin sebagai penentu transport dan sesuaikan klaim riwayat dengan ledger:214 dan :253.
- id: M13
  severity: low
  rule: docs/conventions/writing-standard.md aturan 8, 14, dan 15
  path: docs/lessons/L376-qa-dev-env-throwaway-oidc-key.md:26
  evidence: Langkah 2 menggabungkan ekspor private JWK dan penambahan metadata. Larangan menyalin kunci asli muncul setelah instruksi menulis nilai. L372:22–23 juga menggabungkan parsing dan pencetakan serta menulis prosedur tanpa daftar bernomor.
  fix: Pisahkan langkah yang berurutan pada kedua Guard. Letakkan larangan menyalin kunci asli sebelum prosedur OIDC.
- id: M14
  severity: low
  rule: docs/conventions/writing-standard.md aturan 1 dan 2
  path: docs/lessons/L373-decimal-guard-before-tonumber.md:23
  evidence: Guard menyebut "BOM sums" dan menetapkan enam desimal untuk safety part. recipe-bom.shared.ts:64–85 mendokumentasikan sampai 38 digit signifikan untuk perhitungan Model. recipe-bom.utils.ts:11–27 mendokumentasikan 22 digit untuk hasil kali BOM dekat batas.
  fix: Nyatakan rentang precision untuk masing-masing perhitungan. Gunakan enam desimal hanya untuk skala resep atau contoh regresi yang memiliki enam desimal.
- id: M15
  severity: low
  rule: docs/conventions/writing-standard.md aturan 1
  path: docs/lessons/L377-node-playwright-from-bun-cache.md:19
  evidence: Frasa "run ... outside the repo" menempatkan eksekusi di luar repo. Guard:26–27 dan ledger:233 menempatkan paket di luar repo serta menjalankan harness dari .design-board.
  fix: Sebut folder di luar repo sebagai lokasi paket Playwright. Pertahankan lokasi harness dan sinkronkan aturan di indeks.
- id: M16
  severity: low
  rule: docs/ai-development-flow.md §7
  path: docs/plans/2026-11-30-rm-model-safety.md:255
  evidence: Stage baru "review-CODE delta" dan "correction" tidak tercantum dalam daftar §7:442–445. Baris review juga menaruh SHA yang direview hanya di Commit in → out. Review-loop.md:102–104 menetapkan SHA tersebut di Exit bersama putusan dan jumlah temuan high/medium.
  fix: Gunakan Stage review-CODE dan Task r1. Masukkan SHA yang direview di Exit. Gunakan Stage verify untuk koreksi yang berasal dari git blame.

Fixed from round 1:
M1: partly fixed. L378:14–25 mengizinkan Redis bersama dan menyatakan penyebab penghentian tidak diketahui. Cakupan serial dan pemeriksaan layanan masih bermasalah, lihat M9–M11.
M2: fixed. L376:27–28 membungkus JWK dalam keys sebelum menulis nilai. Bentuk itu sesuai dengan oidc-signing.ts:33–43.
M3: partly fixed. L377:25–27 mengizinkan pemasangan paket di folder alat dan memakai Chromium yang tersedia. Lokasi eksekusi pada aturan tetap ambigu, lihat M15.
M4: partly fixed. L371:8 menghapus hitungan 475 dan :26–28 memisahkan fetch dari fast-forward. Langkah mutasi tanpa syarat dan atribusi fallback masih perlu koreksi, lihat M12.
M5: fixed. L372:8–9 memecah Symptom. Guard:22–23 membatasi keluaran pada hostname, port, dan nama database tanpa mengutip ledger T17.
M6: fixed. L375:13–25 membatasi Q13 pada T1–T3. CODE fe r2:16 dan r3:14 mendukung dua kondisi T6 yang disebut.
M7: partly fixed. L373:19 dan L379:18 masing-masing punya satu instruksi. L379:23–24 memindahkan atribusi bukti ke Guard. Penjelasan precision L373 perlu koreksi, lihat M14.
M8: fixed. Baris tambahan ledger:256 mencatat a38ce4fad5 dan b5f1d3d198 pada fork 248b98294. Git blame mengonfirmasi baris 17–18 dan 402. Kegagalan tes tetap menjadi blocker merge.

Coverage: Delta 2cfaf8a44..ef69f861f, 11 file. L371–L373 dan L375–L379 serta delapan aturan indeks. Ledger:149, 214, 233–242, 249–256. Kutipan ronde 1 dibandingkan byte demi byte dengan msg_91547f164ca8. POLICY item 3, flow §6.4 dan §7, writing-standard, sumber whoami, Playwright T17, Redis, OIDC, Decimal/BOM, Q13/T6, QA BB24/BB26, dan git blame fixture FG reject.
Limitations: Review baca-saja. Tes dan gate tidak dijalankan. Hasil check dari koordinator. Output asli insiden kredensial dan run Redis dengan pesan "Connection is closed" tidak tersedia dalam bukti yang dikutip.
```

## Dispositions

The coordinator read `apps/api/scripts/test-parallel.ts:1-14`, `scripts/team-config.ts:145-160`, flow §7,
`review-loop.md` → Ledger row per round, and the D07 comments before it accepted the findings. All are accepted.

| ID | Severity | Disposition |
|---|---|---|
| M9 | medium | Fixed. L378 rule and index row now cover a full parallel API suite only. The Guard sends a scoped serial run to the `.env.test` target and its index by §6.4 |
| M10 | low | Fixed. L378 Guard: `lsof` finds the process, `PING` checks each port, and the stop of a temporary Redis is its own step, for a Redis that the run started and nobody else uses |
| M11 | low | Fixed. New ledger row `verify backend test run 2` records the AC5 test name and `Connection is closed`; L378 cites it |
| M12 | low | Fixed. L371 names `origin` as the transport source, makes the fast-forward conditional, and cites new ledger row `verify team:whoami at branch-finish` for the fallback line |
| M13 | low | Fixed. L376 and L372 Guards are numbered, one action per step; the no-real-key line comes before the OIDC steps |
| M14 | low | Fixed. L373 Guard states 38 digits for S and the M1 read (`recipe-bom.shared.ts:65`) and 22 digits for a BOM product (`recipe-bom.utils.ts:12`) |
| M15 | low | Fixed. L377 rule loads the package from a tool folder outside the repo; the harness still runs from `.design-board/`. Index row changed |
| M16 | low | Fixed. The round rows use Stage `review-CODE` and Task `r<n>`, with the verdict, the reviewed SHA and the open high/medium count in Exit. The git blame row uses Stage `verify`. These rows were all added after the last approved commit |
