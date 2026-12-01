# CODE review be slice B1 r1 — forecast-model-switch-margin

- Reviewed commit: `1c87e9fa5` (diff `63ba60560..1c87e9fa5`, slice B1 files)
- Reviewer: codex (Orca 1.4.283), model `gpt-6.1-sol`, effort `medium`
- Review worktree: detached `msm-review` at `1c87e9fa5`; `git status --short` empty before and after
- Builder: claude:opus (be track)

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan baru pada slice B1 di commit 1c87e9fa5. Implementasi mengikuti pembekuan previous_model, pemeriksaan ulang dalam lock RM, dan penulisan keputusan hanya untuk bulan awal yang berhasil ditulis.

Findings:
- Tidak ada.

Coverage:
- Membaca AGENTS.md, CLAUDE.md, docs/product-context.md, katalog backend-dev-flow, serta detail aturan data, arsitektur, TypeScript, keamanan, jobs, dan pengujian.
- Menerapkan checklist backend-code-review, backend-security-review, backend-auth, serta docs/conventions/testing-policy.md.
- Memeriksa diff slice dan seluruh rm-forecast.run.shared.ts, rm-forecast.run.shared.test.ts, serta forecast-model-switch-margin.migration.test.ts.
- Memeriksa bagian schema.prisma yang terkait: ForecastSetting, RawMaterial, RMForecast, RmForecastModelDecision, serta enum model dan alasan keputusan.
- Memeriksa kedua migration.sql: 20261130080058_forecast_model_switch_margin dan 20261130084623_forecast_model_decision_mape_width.
- Memeriksa README bagian Business rules, Acceptance criteria, Abuse cases, dan SOP decisions; flow.md; data.md; serta plan T8, N3, dan N4.
- Memeriksa BR1, BR3, BR9, BR11; AC1, AC2, AC6, AC9, AC10, AC13, AC17–AC23, AC28, AC29; AB5; D-2; D-4.
- D01: blob migrasi pertama identik pada fork 63ba60560 dan commit ulasan; perubahan lebar MAPE menggunakan migrasi baru.
- D13: unique key, FK cascade, constraint periode, model konkret, margin, dan MAPE nonnegatif tetap tersedia setelah pelebaran.
- Membaca bukti keamanan dan disposisi F1–F4; tidak menemukan bukti baru untuk membukanya kembali.
- Idempotency: not found; rerun memakai unique key dan upsert, mempertahankan previous_model, serta memiliki pengujian satu keputusan per periode. S11 tidak berlaku karena run tidak memposting stok, uang, atau dokumen.
- Race conditions: not found; urutan lock RM → forecast → safety stock dipertahankan. Previous model dibaca ulang setelah lock RM; perubahan menyebabkan skip. Pengujian mencakup held-lock M−1 dan run global bersama targeted.
- N+1: not found pada perubahan; satu read previous model per run, satu read per chunk, dan satu batch upsert keputusan. Pengujian 1 dan 500 ID meneruskan query ke database nyata. Gap helper T09 tetap mengikuti disposisi F3.
- A01 Access control / API1 / API5 / API7: not found; route run tetap memakai forecast:rm:run, aktor berasal dari token melalui payload tervalidasi. Tidak ada URL keluar atau scope organisasi baru.
- A02 Misconfiguration / API8: n/a; slice tidak mengubah konfigurasi keamanan atau permukaan route.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan kriptografi atau kredensial.
- A05 Injection: not found; query memakai tagged templates dan parameter terikat, termasuk array unnest.
- A06 Insecure design / API6: not found; keputusan dihitung server, constraint menjaga invariant, dan AB5 memiliki pengujian.
- A07 Authentication / API2: not found; jalur token dan guard tetap digunakan. Pengujian route yang ada mencakup 401 dan 403 dengan is_system: false.
- A08 Data integrity: not found; forecast dan keputusan ditulis dalam transaksi yang sama. FINALIZED tidak ditimpa; reset mempertahankan keputusan.
- A09 Logging and alerting: not found; updated_by berasal dari aktor server dan activity log tetap berada pada worker. Alerting tidak berubah.
- A10 Exceptional conditions: tidak ada temuan baru; disposisi F2 dan F4 tetap berlaku.
- API3 Object properties: not found; slice tidak menambah properti request atau response. Nilai keputusan berasal dari engine dan settings.
- API4 Resource consumption: not found pada perubahan; write dibatasi chunk 500 RM, sejarah engine 14 bulan, dan query keputusan sebelumnya memakai indeks unik.
- API9 Inventory: n/a; slice tidak menambah endpoint.
- API10 Third-party APIs: n/a; slice tidak mengonsumsi API pihak ketiga.

Limitations: Ulasan bersifat statis; tes, gate, EXPLAIN, dan pemeriksaan database langsung tidak dijalankan sesuai instruksi. Status penerapan migrasi berasal dari konteks dispatch dan bukti yang disediakan. Perubahan engine, endpoint history, settings, serta frontend berada di luar slice B1. Drift Decimal(9,2) pada data.md tidak dilaporkan karena pembaruan T18 sudah ditetapkan.

## Dispositions (orchestrator, 2026-11-30)

No findings. Slice closed.
