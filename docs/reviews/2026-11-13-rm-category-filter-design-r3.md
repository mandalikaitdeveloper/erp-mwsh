# DESIGN review r3 — rm-category-filter

Reviewed commit: c2626387
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session, r1 and r2 records attached)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Disposisi R2 sudah diterapkan: endpoint ekspor dan planning tercantum, dan empat jalur Others dijelaskan. Dua koreksi dokumentasi berseverity rendah masih terbuka; tidak ada temuan high atau medium.

Findings:
- id: F1
  severity: low
  rule: H01
  path: docs/modules/forecast/rm-category-filter/README.md:22; docs/modules/forecast/rm-category-filter/api.md:20
  evidence: Pernyataan “every Forecast RM read endpoint” terlalu luas: route juga memiliki pembacaan work orders, riwayat, open PO, dan detail yang tidak memakai `getForecastRm` (`rm-forecast.route.ts:229-261`). Selain itu, dialog Bulk Reset memakai hasil halaman `forecasts`, sedangkan Bulk horizon, hide, dan show memakai `planningService.report` (`components/index.tsx:309,330-331`; `rm.queries.ts:47-59`).
  fix: Batasi klaim `getForecastRm` pada lima endpoint dalam scope. Jelaskan bahwa Bulk Reset memakai hasil GET daftar aktif; uji bahwa kategori tetap membatasi pilihan reset.
- id: F2
  severity: low
  rule: A08
  path: docs/modules/forecast/rm-category-filter/README.md:121
  evidence: A08 adalah aturan backend yang melarang `src/lib/**` mengimpor `src/modules/**`; aturan itu tidak mengatur lokasi komponen frontend. FA03 memang berlaku, tetapi tidak mendukung klaim bahwa penggunaan kedua memindahkan komponen ke `src/components/ui/`.
  fix: Hapus A08 dan alasan pemindahan yang tidak didukung aturan, atau rujuk aturan frontend yang tepat.

Coverage: AGENTS.md, CLAUDE.md, product context, seluruh dokumen target dan baris forecast README, review R1–R2 serta fix diff; backend dan frontend rule catalogs, docs/DESIGN.md, `frontend-design` dan referensi list/table; semua berkas kode yang diminta, semua pemanggil query terkait, seluruh route GET Forecast RM, dan lima jalur `getForecastRm`. Memastikan HEAD adalah `c262638707d25854831458e71f5a55a00ea3b346`.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. CodeGraph tidak tersedia karena checkout ini belum memiliki indeks; pemeriksaan dilakukan langsung pada kode. Plan tidak dinilai sesuai instruksi tahap DESIGN.
## Dispositions

- F1 accepted. The claim covers the five row endpoints in scope. Bulk Reset uses the rows of the filtered list page (AC5); Work Order, history, Open PO, and detail reads are out of scope.
- F2 accepted. The SOP row cites FA01, FA03, and `AGENTS.md` → Coding guidelines 3. The same wrong A08 citation was fixed in `docs/modules/purchase/wo-single-approval/README.md` (print row) and the plan (T1 rules, N1: FA04).

These low fixes land after the approved commit c2626387 and were not re-reviewed; they narrow claims and fix rule IDs only.
