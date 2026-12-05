# CODE review branch r1 — forecast-percentage-settings

- Reviewed commit: 1a4cad284 (integrated branch; base 1e34df32b). Scope: the parts the track rounds did not review (contract T4/T19, T21, T24 and the fe fixes, records) plus integration.
- Reviewers: Codex CLI 0.172.0 on Orca 1.4.290. Slices A and C: gpt-6.2-sol high. Slices B and D stopped at the Codex session limit; the user switched the reviewer to gpt-6-luna (effort medium). Luna slice D completed; Luna slice B returned BLOCKED twice (context limit), so slice B was split into sub-slices B1–B3 (one or two files each), all completed.
- Dispatches: A ctx_429deebf4b96; C ctx_c14a59bc953a; D ctx_e9bc38864d65 (luna; first run ctx_3b412e33d979 stopped); B ctx_4f3e91422995 stopped, ctx_f578341dec78 and ctx_14865e7a3804 BLOCKED; B1 ctx_03bcbb9b7c1b, B2 ctx_f98e0d4d6017, B3 ctx_25e5b983cd5f
- `git status --short` empty in every review worktree before and after.

Verdict: REVISE (A: REVISE, B1/B2/B3: APPROVED, C: APPROVED, D: REVISE); 2 medium (A1, D1), 7 low

### Slice A — contract T4 and T19 (dispatch ctx_429deebf4b96, codex gpt-6.2-sol high)

Verdict: REVISE
Summary: The T4 and T19 contract, the backfill order, and the old column drop are reviewed at 1a4cad284. The Postman collection still holds two requests that fail the documented scenario. Fix the examples, align the docs, and assert the legacy history value. (translated from the Indonesian reply)

- A1 medium H06 apps/api/docs/postman/erp-flamboyan.postman_collection.json:8551 — "Activate Percentage" sends no warehouse_safety and always gets 422 after T19; "Reject inactive Percentage" and its originalRequest (lines 8590, 8628) omit it too; validation stops at the required field (settings.schema.ts:54) before the superRefine on forecast_method (:67); the example response (:8644) expects a forecast_method detail. Fix: add a valid warehouse_safety to both requests and the originalRequest; keep fg_forecast_active false in the negative case.
- A2 low T01 packages/shared/src/forecast/settings/settings.schema.test.ts:785 — the legacy history test sends the old percentage 20 and checks only that warehouse_safety is absent; removing the old property from history.schema.ts:31 still passes. Fix: assert kind SETTINGS and warehouse_safety_stock_percentage 20 after parse; add a case for an older snapshot without both properties.
- A3 low H06 docs/modules/forecast/fg-safety-stock/api.md:15 — the endpoint table still describes one percentage in GET and PUT, and :39 says every change is additive; data.md:39 and ui.md:246 of the same folder still call the global column implemented. Fix: link the active contract to percentage-settings/api.md and mark the old shape as history.
- A4 low D01 docs/modules/forecast/percentage-settings/data.md:61 — the rollback note says the six values equal the defaults before the first scoped save; migration 1 copies the old percentage into both scopes (p 20 → two 20s, defaults 0). Fix: before a scoped save both percentages equal the global value at backfill; the four month fields use their defaults.
- A5 low packages/shared/src/forecast/settings/settings.schema.ts:12 — the comment defines the Gudang percentage as a percentage of Sales M−1; BR4 uses the average of the positive months of sales_window_months. Fix: say the percentage applies to the average issuance of the scope sales window; keep Sales M−1 for the Top 6 rank.

Coverage (reviewer): six slice files, diff 1e34df32b..1a4cad284, both contract commits, plan T4/T19, BR2–BR4, BR14, AC12, AC13, AC25, AB1–AB4, every settings PUT in Postman; OWASP rows reported (API9 found = A1; others not found or n/a).


### Slice B (sub-slices B1–B3, gpt-6-luna medium)

- B1 settings.service.ts, settings.routes.test.ts: APPROVED, no finding. T21 requires warehouse_safety through the write mapping; route tests cover AB3 with 422, VALIDATION_ERROR, unchanged storage, no history, no activity log.
- B2 settings.service.test.ts, migration test: APPROVED, no finding.
- B3 rm-planning.read.test.ts (fea3c4f37 hunks): APPROVED, no finding.

### Slice C — FE T24 and fixes (gpt-6.2-sol high)

Verdict: APPROVED
Summary: [Certain] T24 memakai warehouse_safety dari kontrak final, dan pemakaian field lama di apps/web hanya tersisa pada render dan tes riwayat BR14. Perbaikan FE r1 A1, B1, C1, dan D1 terverifikasi secara statis. Ada tiga temuan low dan tidak ada temuan high atau medium.

Findings:
- id: C1
  severity: low
  rule: FT06
  path: apps/web/src/features/forecast/components/forecast-periods-header.tsx:22
  evidence: D1 menambahkan showSafetyLegend ke tipe props anonim. FT06 mewajibkan tipe props bernama untuk komponen.
  fix: Pindahkan tipe props ke ForecastPeriodsHeaderProps di file yang sama.
- id: C2
  severity: low
  rule: FQ07
  path: apps/web/src/test/forecast/settings/settings.service.test.ts:34
  evidence: Tes T24 untuk respons tanpa warehouse_safety menerima exception apa pun. Tes bisa lulus jika panggilan memakai URL yang salah atau gagal sebelum validasi field.
  fix: Periksa daftar panggilan GET secara persis dan pastikan error validasi menunjuk ke warehouse_safety.
- id: C3
  severity: low
  rule: BR12
  path: docs/reviews/2026-12-05-forecast-percentage-settings-fe-security.md:111
  evidence: Catatan masih menyebut legenda dan kedua tooltip memakai aturan setiap bulan. Copy final dan ui.md:107–109 sudah membatasi penambahan ke bulan penerapan.
  fix: Pertahankan observasi awal dan tambahkan disposisi yang menunjuk ke perubahan copy serta tesnya.

Coverage: Memeriksa enam file slice C, diff 1e34df32b..1a4cad284, dan ketiga commit slice. Mencocokkan T14–T16 dan T24–T25 dengan BR1, BR6, BR11, BR12, BR14, serta aturan frontend, backend, dan DESIGN.md yang relevan. Menelusuri parser GET dan kedua PUT, pengisian form, cache horizon, gating izin, legenda Forecast FG dan Others, serta seluruh pemakaian field lama di apps/web. Memeriksa SQL kedua migrasi secara statis. Migrasi pertama menyalin persentase lama ke kedua scope, lalu migrasi kedua menghapus kolom dan CHECK lama saja.
Limitations: Review read-only. Tes, gate, migrasi, dan browser tidak dijalankan sesuai instruksi. Bagian kode di luar slice hanya dibaca untuk memeriksa integrasi.

### Slice D — records (gpt-6-luna medium)

Verdict: REVISE
Summary: One mismatch between the plan documentation and the review history for the contract final. The Postman diff reflects the final body. (translated)

- D1 medium docs/modules/forecast/percentage-settings/api.md:57 — the Contract phases table reads like an active contract (phase 2 keeps stored scopes when the field is absent; the old contract optional with default 0) and conflicts with the final shape. Fix: mark the phases as rollout history with an explicit status.

## Dispositions

| ID | Disposition |
| --- | --- |
| A1 (medium) | Accepted. `5d168d994`: the three Postman settings bodies (Activate Percentage, Reject inactive Percentage, its originalRequest) send a valid `warehouse_safety`; `postman:validate` passes. |
| A2 (low) | Accepted. Contract fix dispatch: assert the parsed legacy snapshot keeps the old percentage; an older snapshot without both properties. |
| A3 (low) | Accepted. `5d168d994`: fg-safety-stock api.md, data.md, ui.md point to the active contract and mark the global percentage as replaced. |
| A4 (low) | Accepted. `5d168d994`: data.md rollback note says both percentages equal the global value at the backfill. |
| A5 (low) | Accepted. Contract fix dispatch: the schema comment states the scope sales window average (BR4). |
| C1, C2, C3 (low) | Accepted. FE fix dispatch. |
| D1 (medium) | Accepted. `5d168d994`: api.md states that Contract phases is the rollout history inside this PR; the Final shape is the active contract. |