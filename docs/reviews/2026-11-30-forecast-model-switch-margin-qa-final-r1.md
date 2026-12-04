# Forecast model switch margin — QA final review, round 1

Orca dispatch `ctx_c4e21e487d29`. Antigravity, Gemini 4 Neon, high effort.

In the reviewed commit, L351 and L352 refer to today’s [L369](../lessons/L369-verify-restrict-sqlstate.md) and [L370](../lessons/L370-protected-route-red-test.md).

## Reviewer reply (verbatim)

Reviewed commit: a0afd0a6e (integrated diff 248b98294..a0afd0a6e; delta 4c9c11273..a0afd0a6e; git status --short clean)
Reviewer: Gemini (Antigravity, fallback reviewer, independent of Claude builder and Codex QA author)

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan high atau medium pada tinjauan akhir QA CODE terintegrasi `248b98294..a0afd0a6e` dan delta `4c9c11273..a0afd0a6e` di `a0afd0a6e`. Tidak ada perubahan kode `apps/` atau `packages/` setelah `4c9c11273`; seluruh BB1–BB34, WB1–WB13, jawaban pemilik, laporan keamanan, baris ledger self-review, L351/L352, dan status PENDING tanpa klaim gate migrasi hijau atau Ready for PR cocok dengan bukti aktual. Lima temuan low terbuka pada ketidaktepatan nama worktree QA/pratinjau, sisa perbaikan parsial S2 F2/F3 pada docs modul, selisih kecil nomor baris WB, dan jumlah kejadian POLL pada Q2.

Findings:
- id: F1
  severity: low
  rule: docs/qa/README.md (evidence provenance)
  path: docs/qa/2026-11-30-forecast-model-switch-margin.md:19,130
  evidence: Baris 19 menulis "verified in the clean local sevengill checkout" dan baris 130 memerintahkan pemilik menjalankan "From the original sevengill checkout, run zsh .design-board/qa/forecast-model-switch-margin/owner-preview.zsh". Log aktual di worktree ini (`focused-ui.log:3`, `final-web-gate.log:10`, `preview-smoke.log:11`) mencatat eksekusi pada `/Users/mandalikait/orca/workspaces/erp-flamboyan/stingaree` (branch `feature/forecast-model-switch-margin-qa`, HEAD `a0afd0a6e`), sedangkan `git worktree list` menunjukkan `sevengill` adalah worktree terpisah di `0fbcdf174`. Karena `.design-board/` diabaikan oleh `.gitignore:50`, skrip pratinjau tidak berpindah lewat Git ke `sevengill`. Kode `apps/` dan `packages/` identik pada `0fbcdf174` dan `a0afd0a6e`, sehingga hasil BB/WB tetap valid.
  fix: Perbaiki baris 19 agar mencatat worktree verifikasi aktual (`stingaree` atas kode produk `0fbcdf174`) dan selaraskan langkah 1 baris 130 agar menyebut worktree yang menyimpan `.design-board/qa/forecast-model-switch-margin/owner-preview.zsh` (atau menyalin folder artefak QA ke `sevengill` sebelum diserahkan ke pemilik).

- id: F2
  severity: low
  rule: module-documentation §Rules 2, 10 (incomplete S2 F2 fix)
  path: docs/modules/forecast/model-switch-margin/ui.md:37
  evidence: Disposisi `code-branch-S2-r1.md:37` menyatakan F2 diperbaiki di `0fbcdf174`, dan F2 secara eksplisit menunjuk narasi baris 37 (`"Simpan"` vs `"Simpan Pengaturan"` pada `global-settings-panel.tsx:326`). Commit `0fbcdf174` memperbarui baris 14, 45, dan 54, tetapi baris 37 masih berbunyi `The form keeps its one primary action "Simpan".`
  fix: Ubah `"Simpan"` pada `docs/modules/forecast/model-switch-margin/ui.md:37` menjadi `"Simpan Pengaturan"`.

- id: F3
  severity: low
  rule: module-documentation §Rules 4 (L180)
  path: docs/modules/forecast/model-switch-margin/flow.md:75,81
  evidence: Commit `0fbcdf174` menghapus titik koma pada dua node `flowchart` (baris 24 dan 47 sesuai S2 F3), tetapi dua titik koma masih tersisa di dalam blok `sequenceDiagram` Mermaid: baris 75 (`enqueue (global: Redis lock; targeted: own job id)`) dan baris 81 (`read previous models of the chunk again; skip an RM whose previous model changed`). Aturan L180 melarang titik koma pada teks diagram Mermaid termasuk `sequenceDiagram`.
  fix: Ganti titik koma pada `flow.md:75` dan `flow.md:81` dengan koma atau kata `then`.

- id: F4
  severity: low
  rule: docs/qa/README.md (white box code locations)
  path: docs/qa/2026-11-30-forecast-model-switch-margin.md:81,83,87,91
  evidence: Empat rujukan baris WB meleset 1–4 baris terhadap sumber aktual: WB2 (`:81`) menunjuk `RM run:164` (baris kosong; trim `firstNonZero` di `rm-forecast.run.shared.ts:168-169`), WB4 (`:83`) menunjuk `Engine:429` (`});`; pencarian `previous` di `forecast.engine.ts:430`), WB8 (`:87`) menunjuk `settings.schema.ts:20` (baris komentar; `autoSwitchMargin` di `:21`), dan WB12 (`:91`) menunjuk `Engine:435` (baris kosong; `if (best === undefined)` di `:436`). Logika dan tes yang dirujuk akurat.
  fix: Perbarui keempat nomor baris menjadi `:168`, `:430`, `:21`, dan `:436` bila laporan QA diperbarui pada saat sign-off.

- id: F5
  severity: low
  rule: docs/qa/README.md (evidence accuracy)
  path: docs/qa/2026-11-30-forecast-model-switch-margin.md:123
  evidence: Temuan `Q2` menyatakan "During one fast poll, a completed RM run briefly reported failed. Reading the same job again returned completed with one record written." Bukti `.design-board/qa/forecast-model-switch-margin/http-results.json` mencatat tiga kejadian `POLL`: baris 204–211 (`processed: 1`), baris 241–248 (`processed: 1`), dan baris 386–393 (`processed: 13`).
  fix: Ubah kalimat pada `Q2` menjadi "During three fast polls" (atau "During fast polls") agar cocok dengan `http-results.json`.

Coverage:
- Verifikasi git: `git rev-parse --short HEAD` = `a0afd0a6e`; `git status --short` kosong; `git diff 4c9c11273..a0afd0a6e -- apps/ packages/` kosong (tidak ada perubahan kode setelah review branch S1/S2); `git diff 4c9c11273..a0afd0a6e -- docs/plans/2026-11-30-forecast-model-switch-margin.md` hanya menambah lima baris tabel `## Ledger`.
- Dokumen referensi & kebijakan: `AGENTS.md`, `POLICY.md`, `.agents/prompt-review.md`, `docs/qa/README.md`, `docs/qa/template.md`, `docs/team.md`, `docs/conventions/writing-standard.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `docs/plans/2026-11-30-forecast-model-switch-margin.md`, `docs/prd/README.md:93` (`qa`, `Next: QA`), `docs/modules/forecast/README.md:29`.
- Rekaman review & security terintegrasi (`248b98294..a0afd0a6e`): `be-security.md` (PASS, 0 high/medium, F1–F4 low terdisposisi), `fe-security.md` (PASS, 0 high/medium, F1 fixed, F2 follow-up), `code-be-{A,B1,B2}-r1.md` (APPROVED ×3 di `1c87e9fa5`), `code-fe-r2.md` (APPROVED di `7e2fcbaa1`), `code-branch-{S1,S2}-r1.md` (APPROVED ×2 di `4c9c11273`).
- Delta `4c9c11273..a0afd0a6e`:
  - `docs/modules/forecast/model-switch-margin/api.md` (perbaikan S2 F1 bersih: menunjuk `ResponseRmModelHistorySchema` tanpa menyalin daftar field), `ui.md` (F2 di atas), `flow.md` (F3 di atas).
  - `docs/lessons/L351-verify-restrict-sqlstate.md`, `L352-protected-route-red-test.md`, `docs/lessons/README.md`: format ASD-STE100 sesuai, bukti cocok dengan `base-migration-ci.log`, `migration-ci.log`, dan ledger T10.
  - Self-review ledger: seluruh lima posisi memiliki baris `self-review <code>` (`SA` di `cc53a2c39`, `ARC` di `69eb3eb44`, `BE` di `97e938bac → 91ac51170`, `FE` di `b1c027b97 → ae245614f`, `QA` di `50427c3ac`).
- Laporan QA `docs/qa/2026-11-30-forecast-model-switch-margin.md`:
  - BB1–BB34 mencakup penuh AC1–AC29 dan AB1–AB5 (34/34). Setiap angka, model, alasan, status HTTP, dan bukti dicocokkan langsung dengan `.design-board/qa/forecast-model-switch-margin/http-results.json`, `http.ts`, `apps/api/src/test/golden/model-switch-margin.json` (G1–G14), `focused-api.log`, dan `focused-ui.log`. Laporan membedakan secara tepat antara HTTP + worker BullMQ nyata (issuance ekuivalen), golden G1–G14 (vektor numerik yang disetujui), tes komponen UI (Vitest/jsdom dengan hook mock, tanpa klaim sesi browser), baseline O7 sebelumnya (`7aa649447`), tiga kegagalan migrasi baseline (`248b98294`), dan belum adanya sign-off manusia.
  - WB1–WB13 mencakup penuh BR1–BR13 (13/13). Seluruh cabang sumber dan judul tes dicocokkan dengan `forecast.engine.ts`, `rm-forecast.run.shared.ts`, `settings.schema.ts`, `settings.service.ts`, `rm-forecast.route.ts`, `model-history.service.ts`, `forecast.run.shared.ts`, `prodev/forecast/forecast.service.ts`, `columns.tsx`, `model-history-dialog.tsx`, `focused-api.log`, `focused-ui.log`, dan `prodev/forecast/forecast.service.test.ts:101` (4 selisih nomor baris kecil dicatat di F4).
  - Jawaban pemilik berbahasa Indonesia (baris 13–15) cocok dengan implementasi: berlaku di Forecast RM dengan `fg_forecast_active = false`, metode `MODEL` (kontrak menolak `PERCENTAGE` saat FG nonaktif), dan `model_used = AUTO`; margin ketat `>` dalam hundredths; threshold diperiksa sebelum margin; margin 0 memilih MAPE terendah dengan urutan kandidat; manual dinilai 6 titik dan menjadi acuan periode berikutnya; Forecast FG, Prodev, dan RM dengan FG aktif melewati aturan margin; skor incumbent hilang vs seluruh kandidat tanpa MAPE dipisahkan (WB4 vs WB12).
  - Tidak ada klaim gate migrasi penuh hijau (secara eksplisit mencatat `440 pass, 3 fail, 3 skip` dan "Their failures still block a green full gate"), tidak ada klaim owner sign-off (`Result: PENDING (user black box sign-off)`), tidak ada klaim `Ready for PR`, dan tidak ada kebocoran password/token/cookie pada laporan atau log.
  - Log gate lokal yang diverifikasi eksak: `focused-api.log` (218 pass / 7 file), `focused-migration.log` (15 pass), `focused-ui.log` (101 pass / 4 file), `final-api.log` (8,518 pass, 4 workers), `final-api-gate.log`, `final-api-build.log`, `final-shared-gate.log` (2,115 pass), `final-web-gate.log` (4,123 logic pass), `final-web-ui.log` (3,108 pass), `final-web-build.log`, `migration.log` & `migration-ci.log` (440 pass, 3 fail, 3 skip), `base-migration.log` & `base-migration-ci.log` (24 pass, 3 fail `23001` vs `23503`), `preview-check.log` (HTTP 200), `bun.log`, `parity.log`, `golden.log`, `plan-gate.log`, `postman.log`, `prisma-validate.log`, `migrate-status-{dev,test}.log`, `security.log` (PASS), `verify-greps.log`, `fetch.log`, `lessons-check.log`.

### Coverage (owasp.md)
- Idempotency: n/a (S11/T08/FS10): tidak ada posting stok, uang, atau dokumen baru; RM run melakukan upsert idempoten pada `(rm_id, year, month)` tanpa mengubah `previous_model`, dan `PUT /forecast/settings` mengganti baris singleton tanpa snapshot ganda bila nilai sama (dikonfirmasi di S1/S2/B1/B2/BE-FE security).
- Race conditions: not found: dicek ulang pada `rm-forecast.run.shared.ts:549-573,746-762` dan bukti `http-results.json` (`AB5`, `AB5-lock`) serta tes `rm-forecast.run.shared.test.ts`; lock `raw_materials FOR UPDATE ORDER BY id`, re-read previous model dalam transaksi, dan upsert keputusan dalam transaksi yang sama. Tidak ada perubahan kode pasca `4c9c11273`.
- N+1: not found: dicek ulang pada `readRmPreviousModels` (1 `$queryRaw`), `upsertRmModelDecisions` (1 batch `unnest`), `listModelHistory` (2 query terbatas `take: 36`), dan `rm.service.ts` (1 `apiFetch` per buka dialog). Gap helper statement-count T09 tetap tercatat (BE security F3 / QA Q4).
- A01 Access control / API1 / API5 / API7: not found: `GET /:rm_slug/model-history` memakai `requirePerm("forecast:rm:read")` sebelum `validate` (`rm-forecast.route.ts:248-253`); `PUT /forecast/settings` mempertahankan `forecast:settings`; `columns.tsx:338` dan `RowActions` menggating UI; bukti HTTP `AB1`, `AB3`, `AB4` lulus (401/403/404). Tenant isolation n/a (S09); tidak ada outbound URL dari input pengguna.
- A02 Misconfiguration / API8: n/a: branch tidak mengubah CORS, header keamanan, cookie, body limit, atau env baru; gap CSP/header `apps/web` (FS08) pre-existing dan tidak berubah.
- A03 Supply chain: n/a: tidak ada perubahan `package.json` atau `bun.lock` pada `248b98294..a0afd0a6e`.
- A04 Cryptography: n/a: tidak ada perubahan kredensial, token, hashing, atau kriptografi.
- A05 Injection: not found: seluruh raw SQL baru pada `rm-forecast.run.shared.ts` memakai tagged template terparameterisasi dengan `unnest`; lookup history memakai filter Prisma dan urutan tetap; dialog UI merender teks React tanpa `dangerouslySetInnerHTML`.
- A06 Insecure design / API6: not found: seluruh nilai keputusan dan MAPE dihitung server (S10), `auto_switch_margin` dibatasi Zod (0–100, 2 desimal) dan DB CHECK, `PERCENTAGE` saat FG nonaktif ditolak (`settings.schema.ts:43`), serta AB1–AB5 teruji penuh via tes otomatis dan HTTP.
- A07 Authentication / API2: n/a: mekanisme autentikasi PASETO/refresh tidak berubah; endpoint baru berada di bawah `/api/app/*` (`authenticate`) dan diuji 401 (`AB3`).
- A08 Data integrity: not found: `FINALIZED` bulan M dilewati (`AC22`), reset mempertahankan keputusan (`AC19`), `previous_model` tidak ditimpa pada `ON CONFLICT` (`rm-forecast.run.shared.ts:520-530`), update settings dan snapshot satu transaksi (`AC26`), dan migrasi `20261130084623` mempertahankan CHECK tanpa `DROP INDEX` liar. Gap outbox J02 pre-existing dan tidak berubah.
- A09 Logging and alerting: not found: controller settings mempertahankan `logActivity`, tidak ada secret/password/token di log atau laporan QA; alerting tidak berubah.
- A10 Exceptional conditions: not found pada temuan baru: `listModelHistory` melempar `NotFoundError`, dialog memetakan 404 vs error umum tanpa stack trace. Follow-up pre-existing BE security F2 (404 pesan skip targeted), F4 (`rm_forecasts.mape` width), dan QA Q2 (job status poll reader) tetap tercatat sebagai low.
- API3 Object properties: not found pada temuan baru: `listModelHistory` memilih field eksplisit dan memparse `ResponseRmModelHistorySchema`; `settingResponse` membuang `model_decisions_since`. Follow-up pre-existing BE security F1 (`id`, `use_size_calc_default` pada settings response) tetap tercatat di Q3.
- API4 Resource consumption: not found: `listModelHistory` membatasi `take: 36` dan `rm_slug` maksimal 150 karakter; RM run tetap di BullMQ worker per chunk 500 RM dengan 8 kandidat dan histori 14 bulan. Gap `statement_timeout` (S22) pre-existing dan tidak berubah.
- API9 Inventory: not found: hanya menambah satu endpoint app terdokumentasi di `api.md`, dikonsumsi oleh `rm.service.ts` / `ModelHistoryDialog`, dan Postman tervalidasi (`postman.log`).
- API10 Third-party APIs: n/a: perubahan tidak mengonsumsi API pihak ketiga.

Limitations:
- Tinjauan bersifat read-only; sesuai instruksi, tidak menjalankan tes, gate, migrasi, query database, atau sesi browser ulang. Hasil runtime dan gate bersumber dari log lokal di `.design-board/qa/forecast-model-switch-margin/` dan rekaman review/security yang sudah settle.
- `git fetch origin main` gagal autentikasi SSH (`fetch.log`), sehingga basis diff menggunakan `origin/main` lokal ter-cache di `248b98294` dan belum ada eksekusi CI GitHub pada branch ini.
- Tidak memeriksa isi worktree eksternal `sevengill` di luar worktree aktif `stingaree`; bukti F1 bersumber dari `git worktree list`, `.gitignore`, dan path aktual di log QA lokal.
- Di mode `solo`, review ini meninjau laporan `Result: PENDING` tanpa menandatangani atas nama pemilik; black-box sign-off pemilik, QA sign-off final, serta penyelesaian/keputusan atas 3 kegagalan migrasi baseline (`Q1`) tetap menunggu sebelum `Ready for PR` dan merge.

## Dispositions

- F1 accepted. The report identifies both worktrees. QA copied the ignored evidence to `sevengill` and smoke-tested the preview there.
- F2 and F3 accepted. The module UI names the actual save button. The sequence diagram now uses words or commas for both messages.
- F4 accepted. The four source references now point to the executing lines.
- F5 accepted. The report records all three fast-poll observations. A subsequent HTTP check reproduced the behavior on the merge base.

The author verified `origin/main` with an HTTPS fetch after the SSH authentication failure. It still pointed to `248b98294`.
