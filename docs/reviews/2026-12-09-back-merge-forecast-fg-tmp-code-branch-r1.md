# CODE review whole branch r1 — back-merge forecast fg tmp

Reviewed commit: 825b0ce1e (base staging c7d64cd8d). Scope: code diff of the back-merge and the item port, 5 slices, diff chunks of 140 lines (L513).
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only` in a detached review worktree.
Note: the review worktree under /tmp was removed during the run (cause unknown, not this session). Slice s3 answered BLOCKED and s1 reported partial coverage; both run again in r2 from a worktree in the session scratchpad.

## Slice s1

Verdict: REVISE  
Summary: **[Certain]** Saya menemukan satu pelanggaran aturan backend pada parameter boolean untuk mengubah perilaku. Saya belum dapat menilai seluruh slice karena file dan diff untuk slice ini belum semuanya ditelaah.

Findings:
- id: F1
  severity: medium
  rule: G09
  path: apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:127
  evidence: `buildForecastResponse` menambahkan parameter posisi `temporarySafetyBoost = false`. Helper `loadBomProjection` juga menambahkan `temporaryView` sebagai parameter posisi di `recipe-bom.shared.ts` sekitar baris 109, lalu meneruskannya ke helper lain. G09 melarang parameter boolean untuk switch perilaku.
  fix: Ganti switch boolean posisi dengan objek opsi atau union string literal, lalu sesuaikan pemanggil.

Coverage: AGENTS.md (baris 1–150), docs/product-context.md (baris 1–150), BR19–BR21 dan AC23–AC25 pada README, plan mini (baris 1–150), seluruh isi chunk aa dan ac serta baris 1–150 chunk ab, file implementasi mapper dan safety-scope (baris 1–150), katalog aturan backend dan frontend (bagian yang terbaca), serta testing policy (baris 1–150).

Limitations: Saya belum membaca seluruh file pada `s1.files`, baris lanjutan chunk ab, atau memeriksa file frontend, kontrak, dan pengujian slice ini. Saya tidak menjalankan tes atau gate sesuai instruksi.
## Slice s2

Verdict: REVISE  
Summary: [Certain] Test AC23 belum membuktikan bahwa `temporary_view` meniadakan Safety Stock Toko saat data Toko tersedia. [Certain] Test Top 6 juga tidak membuat fixture berperan VIAL.

Findings:
- id: F1
  severity: medium
  rule: T03
  path: apps/api/src/test/forecast/forecast.safety-addition.test.ts:1105
  evidence: Test hanya membuat item dan mengirim `temporary_view: true`; tidak memasang data Outlet Sales untuk SKU tersebut. Nilai Toko nol tetap lolos jika kode mengabaikan flag, sehingga kasus “Toko addition” pada AC23 tidak teruji.
  fix: Tambahkan fixture Outlet Sales untuk salah satu item, pastikan pembacaan biasa menghasilkan Safety Stock Toko, lalu pastikan `temporary_view` mengembalikan nol tanpa mengubah data tersimpan.

- id: F2
  severity: low
  rule: T03
  path: apps/api/src/test/forecast/forecast.safety-addition.test.ts:1149
  evidence: Test menyebut MAIN_BOTTLE, VIAL, dan ATOMIZER, tetapi fixture yang dibuat hanya MAIN_BOTTLE, ATOMIZER, dan SINGLE.
  fix: Tambahkan anggota VIAL dan pastikan Safety Stock FC-nya menerima boost saat grup berada di Top 6.

Coverage: AGENTS.md bagian aturan proyek dan review; ringkasan `docs/product-context.md`; README forecast FG bagian BR19–BR21 dan AC23–AC25; plan back-merge; ADR 0029; katalog aturan backend dan frontend; kebijakan tes; ketiga berkas diff; bagian terkait dari berkas saat ini yang tercantum di `s2.files`.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan ini tidak memverifikasi perilaku runtime.
## Slice s3

Verdict: BLOCKED  
Summary: [Certain] Diff dan sebagian file aktual sudah ditinjau. Pemeriksaan belum lengkap karena direktori checkout berhenti dapat dibuka sebelum seluruh file, backend, kontrak, dan layar pembanding selesai diperiksa.

Findings:
- id: F1
  severity: low
  rule: -
  path: -
  evidence: Tidak ada temuan yang dapat dipastikan dari bagian yang sempat diperiksa.
  fix: -

Coverage: AGENTS.md (bagian 1–300), docs/product-context.md (bagian 1–150), BR19–BR21 dan AC23–AC25 di README, plan mini, BRIEF.md, katalog backend/frontend dan kebijakan testing; seluruh lima chunk diff; file aktual `forecast/tmp.tsx`, `forecast-tmp-list.tsx`, `use.forecast-tmp.ts`, `forecast.service.ts`, `use.forecast-report.ts`, tes terkait, pembanding `/forecast/` dan `forecast.read.shared.ts` baris 1–600.  
Limitations: Perintah berikutnya gagal dengan “No such file or directory” untuk direktori checkout yang diberikan. Karena itu saya belum memeriksa sisa backend dan shared schemas, tests, file RM Sementara beserta layar RM asal, dan pembanding lengkap Top 6. Review perlu diulang setelah checkout dapat diakses.
## Slice s4

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka pada slice s4. Flag `temporary_view` diteruskan pada daftar, CSV, dan report; akses dibatasi dengan `forecastRm.read`.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`; `docs/product-context.md`; README BR19–BR21 dan AC23–AC25; plan mini dan `BRIEF.md`; kelima chunk diff; seluruh berkas di `s4.files`; layar RM asal untuk perbandingan; kontrak shared RM terkait `temporary_view`.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Slice s4 hanya berisi layar RM, jadi perilaku FG Sementara dan perubahan ADR 0029 di slice lain tidak dinilai.
## Slice s5

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice s5. Perubahan batas persentase dan penyembunyian diagnostik sesuai keputusan BR21.

Findings:
- Tidak ada.

Coverage: AGENTS.md, docs/product-context.md, BR19–BR21 dan AC23–AC25 di README modul, plan mini, ADR 0029, BRIEF.md, seluruh chunk diff s5, serta berkas aktif dalam `s5.files` (komponen dan tes Forecast Settings).
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. File yang ditandai terhapus tidak dibuka sesuai instruksi.
## Dispositions

- s1 F1 (G09): accepted for the FG code. f89fde832 passes the Sementara switches of `buildForecastResponse` and `loadShownNeedProduce` as options objects. Rejected for `loadBomProjection` and `getForecastRmDetail`: their callers live in `forecast/rm`, which this branch must not change beyond the merge (BRIEF, user 2026-12-09); S3b rewrites that path (`item/slices-todo.md` §S3b).
- s2 F1 (T03): accepted. 7a521dcf3 adds an Outlet Sales fixture (Toko 120 on a normal read, 0 with `temporary_view`) and a sort that flips without the flag. Mutation checks fail 2 and 1 tests.
- s2 F2 (T03): accepted. 7a521dcf3 adds a VIAL member to the boost test.
- s3: BLOCKED (worktree removed) → rerun in r2.

Candidate lessons: a review worktree under a shared /tmp path can vanish during a run; keep it in the session scratchpad.
