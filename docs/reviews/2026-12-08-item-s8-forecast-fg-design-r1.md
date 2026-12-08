# DESIGN review r1 — item S8 Forecast FG on items

Reviewed commit: a952e7ef1
Reviewer: Codex CLI via Orca (run run_eaab10d133cc, dispatch ctx_3bfeb9952a40), model gpt-6-luna, effort medium
Author: Claude Code (claude-opus-5-5)
Review worktree `git status` before and after: clean

## Reply

Verdict: REVISE
Summary: [Certain] Dokumen desain telah dibandingkan dengan kode dan keputusan yang tercatat. Ditemukan jalur forecast lama yang tetap membaca baris `fg_id` tanpa item filter, bertentangan dengan janji item-only untuk setiap reader.

Findings:
- id: F1
  severity: high
  rule: -
  path: apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:18-24
  evidence: Kueri `loadOpeningFgStock` mengambil `s.fg_id` dari `fg_stocks` memakai daftar FG lama, sedangkan desain README BR5 dan data.md menyatakan seluruh reader forecast memakai item rows dan stok live item. Ini jalur berdampak pada forecast adjustment/reset yang menggunakan helper tersebut; bersama flow.md yang menjanjikan jalur baru item stock, keterkaitan helper lama perlu dijelaskan sebagai reader lama retained atau diubah scope-nya.
  fix: Nyatakan helper lama hanya dipakai oleh modul lama yang tetap dikecualikan, atau tetapkan migrasi/penggantinya untuk operasi forecast S8 dan cakupkan acceptance criteria.

Findings:
- id: F2
  severity: high
  rule: -
  path: apps/api/src/modules/integration/forecast-group/forecast-group.service.ts:34-43
  evidence: Query integrasi mengambil membership dan grup melalui `finish_good_forecast_params.fg_id`; kode ini akan kehilangan akses ke anggota baru ketika S8 mengisi `item_id`. README BR14/BR15 menjanjikan wire shape tetap, tetapi api.md merencanakan anggota dari FG items. Tidak tampak aturan deploy/compatibility yang mengatasi konsumsi `fg_id` ini.
  fix: Jelaskan perubahan query dan fase kompatibilitas secara eksplisit; tambahkan acceptance criterion untuk item rows dan legacy rows.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/modules/forecast/fg-items/{README,ui,api,data,flow}.md, docs/architecture/0029-item-key-on-legacy-tables.md, docs/modules/item/slices-todo.md S8 and Decision, target schema/migration and named forecast, item, integration sources; backend/frontend rule catalogs and DESIGN.md.
Limitations: Review statis saja; tidak menjalankan tests atau gates sesuai instruksi.

## Dispositions

- F1: accepted (doc clarity; the design already replaced the stock read in `flow.md` → Run, but did not name the
  helper's other readers). Fix: `flow.md` → "Readers and writers that move in S8" lists every S8 reader and states that
  `loadOpeningFgStock`, `FG_SELECT`, and `FORECAST_ELIGIBLE_FG_STATUSES` stay as FG-only legacy helpers for
  `recipe-bom.shared.ts` and RM planning until S3b; no S8 reader calls them (arch check in the plan).
- F2: accepted (doc clarity). Fix: the same table names the integration query change (param rows with `item_id`
  joined to live FG items; old `fg_id` rows never read); new AC20c covers an old member next to an item member.
  No deploy phase is needed: the change reaches production only at the final release (Decision 2026-12-07 item 2).

Candidate lessons: none new (the reader inventory rule is L327).
