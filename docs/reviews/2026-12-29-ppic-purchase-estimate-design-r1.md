# DESIGN review r1 — Estimasi Pembelian and the legacy Kandidat WO take-down

- Reviewed commit: f05ba1d63e
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (design draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/modules/forecast/purchase-estimate/` (README, ui, api, data, flow) and the module index rows
- Slices: d1-s1, d1-s2, d1-s3, d1-s4
- Result: REVISE: d1-s2-F1 (medium, the unfinalize release step) fixed in 041460e9ec; d1-s1, d1-s3, d1-s4 APPROVED. d1-s2 named its own coverage gap (code not opened), so round 2 re-reviewed the slice in full

## Slice d1-s1

Verdict: APPROVED  
Summary: [Certain] Dokumen desain konsisten pada kontrak read, pemilihan baris WO, harga dan kurs, perhitungan uang, tanda tangan, serta key baru. Saya tidak menemukan temuan medium atau high dalam cakupan slice ini.

Findings:
- Tidak ada.

Coverage: AGENTS.md dan docs/product-context.md; seluruh docs/modules/forecast/purchase-estimate/{README.md,ui.md,api.md,data.md,flow.md}; aturan review DESIGN, katalog backend dan frontend, serta bagian relevan docs/DESIGN.md. Saya memeriksa endpoint dan Consumer rule, baris WO dan kasus legacy selesai, sumber harga/kurs, uang dan pembulatan, tanda tangan, RBAC dan provisioning, status error, batas query/N+1, dan keputusan layer A02/A08.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Penilaian ini mencakup desain dan referensi kode yang dibuka; implementasi dan perilaku runtime belum ditinjau.

## Slice d1-s2

Verdict: REVISE  
Summary: **[Certain]** Alur pemindahan dan aturan idempotensi sudah dijelaskan, tetapi runbook belum memuat langkah yang diputuskan untuk periode RM yang finalized. Unit yang dipindahkan dari periode itu tetap tidak dapat diajukan sampai Admin Forecast membatalkan finalisasi.

Findings:
- id: d1-s2-F1
  severity: medium
  rule: -
  path: docs/modules/forecast/purchase-estimate/flow.md:74-88
  evidence: Clarification Q2 di `README.md` menyatakan runbook menambahkan langkah unfinalize oleh Admin Forecast untuk periode finalized. Urutan rilis di flow hanya mencantumkan rehearsal, move, pemeriksaan, grant key, dan start layanan; tidak ada langkah unfinalize. Flow juga menyebut unit dalam periode finalized tidak dapat disetujui (E3, baris 165-166), sehingga unit tersebut dapat tertahan setelah dipindahkan.
  fix: Tambahkan langkah runbook untuk menampilkan periode finalized yang terdampak dan meminta Admin Forecast membatalkan finalisasi sebelum PPIC mengajukan unit hasil move. Selaraskan urutan, pemeriksaan, dan keluaran laporan dengan langkah itu.

Coverage: `AGENTS.md`, skim `docs/product-context.md`; seluruh `README.md` (termasuk BR11-BR13, BR16-BR17, AC14-AC19, AC22, AB5, dan Clarifications); `data.md`; `flow.md`; `api.md`; skema `RecommendationLegacyUnit`; helper `resetApprovedWorkOrders`. Fokus: delta skema, pembaca legacy, pemindahan, idempotensi, urutan lock, cutover, periode finalized, serta keputusan Prodev non-OPEN.

Limitations: `ui.md`, migrasi PU1, backfill script, serta implementasi revise, approve, classify, blocker, dan guard tidak diperiksa. Tidak menjalankan tes atau gate sesuai instruksi.

## Slice d1-s3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada cakupan take-down yang ditinjau. Daftar remove/keep/change, migrasi enam key, seed, dan penanganan unit legacy selesai konsisten dengan bukti yang diperiksa.

Findings:
- None

Coverage: `flow.md` impact map API, contract, web, dan records; `api.md` removed endpoints, kept reads, dan contract changes; `README.md` BR14–BR15, AC20–AC21, AB6, design choices D13–D15, SOP H06, dan klarifikasi; `data.md` M3–M4 dan seed; rujukan rules backend/frontend; pencarian importer, route, key, dan pemanggil kandidat terkait.

Limitations: Saya memeriksa sumber rujukan secara selektif melalui pencarian dan bagian terkait; tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Slice d1-s4

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada desain yang ditinjau. Floorplan, filter, state, kolom, CSV, print, izin, dan kriteria penerimaan konsisten dengan fokus slice.

Findings:
- Tidak ada.

Coverage: `README.md` (Business rules, Rule changes of other modules, AC1–AC22, Abuse cases, SOP decisions, Coverage, Clarifications); `ui.md` (Screen design decisions, Screens, Elements, Permission matrix, list mode, URL state, States, Print layout); `api.md` (endpoint, response, consumers); `data.md` (aturan terkait); `flow.md` (flow unit dan release); aturan DESIGN pada `docs/DESIGN.md`; Required 4 pada `.agents/prompt-review.md`; serta konteks dan aturan utama dalam `AGENTS.md` dan `docs/product-context.md`.

Limitations: Implementasi dan kesesuaian klaim terhadap seluruh file kode sumber tidak diverifikasi. Tes dan gate tidak dijalankan sesuai instruksi.
