# QA final review r1 — item S3b-1 RM Recommendation

- Reviewed commit: 49c8e8a98 (QA report; code at 0ce3b1e58)
- Reviewer: Codex CLI, gpt-6-luna, effort medium, `codex exec -s read-only` (QA final reviewer of the plan's Execution Context)
- Target: docs/qa/2026-12-09-item-s3b1-rm-recommendation.md, the branch review and security files, the plan ledger, diff `ae86ce964..49c8e8a98`
- Result: REVISE (2 medium, 1 low). Dispositions below; the report fix and this record are in commit 5e760324e.

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Laporan menandai PASS, tetapi bukti layar mencatat kegagalan terhadap BR8 dan mengungkap dua header stok. Bukti security juga belum mencakup perubahan branch r1; keduanya perlu ditangani sebelum laporan disetujui.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md → White box testing; BR8
  path: docs/qa/2026-12-09-item-s3b1-rm-recommendation.md:115
  evidence: Laporan menyatakan perilaku sesuai BR8. Namun, `screens.md` mencatat S1(c) FAIL: header “NET STOCK” dan “STOK + OPEN PO”, tanpa header “Stok” tersendiri. BR8 meminta satu kolom “Stok”. Laporan tetap PASS dan hanya mencatatnya sebagai ketidaksesuaian dokumentasi.
  fix: Catat kegagalan BR8 di Findings dan ubah Result menjadi FAIL sampai implementasi atau aturan BR8 diselaraskan dan bukti layar diperbarui.
- id: F2
  severity: medium
  rule: docs/team.md → Review rules; docs/qa/template.md → Security review
  path: docs/qa/2026-12-09-item-s3b1-rm-recommendation.md:103
  evidence: Baris Re-review di kedua bukti security tidak mencakup perbaikan branch r1 `af3e2dae0..0ce3b1e58`. Bukti BE menyebut re-review setelah merge staging dan F1; bukti FE menyebut re-review setelah N1. Laporan sendiri mencatat celah ini di Q3, tetapi bagian Security review tetap memberi PASS.
  fix: Jalankan dan catat re-review BE serta FE setelah perubahan terakhir, lalu sesuaikan Status dan Result laporan.
- id: F3
  severity: low
  rule: docs/qa/README.md → Findings and result
  path: docs/qa/2026-12-09-item-s3b1-rm-recommendation.md:119
  evidence: Q5 memakai severity `info` dan status `no action`; aturan QA hanya menetapkan severity high/medium/low dan status open/fixed/accepted.
  fix: Hapus Q5 dari tabel Findings sebagai catatan informasional, atau ubah ke severity dan status yang diizinkan.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README modul, plan ledger, ui.md; aturan dan template QA; laporan QA lengkap; dua bukti security; review CODE branch r1/r2; bukti live `screens.md` dan `api-checks.txt`; 12 referensi tes dan 8 lokasi kode yang dikutip, termasuk judul tes serta assertion relevan; cakupan AC1–AC26, AC17b, AC26b dan BR1–BR21; commit 49c8e8a98 dan perbedaan terhadap 0ce3b1e58.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau, jadi mode tim tidak dapat diverifikasi melalui perintah itu; review dibatasi pada artefak yang diminta.
## Dispositions (QA)

- F1 (medium, BR8 "Stok" column) — rejected as medium, kept as Q1 low (docs). The S1(c) FAIL in `screens.md` comes from a wrong expectation in the live QA script: it asked for a header named "Stok" on the FFO group table. In FG mode `/forecast/rm` redirects to FFO (`apps/web/src/features/forecast/rm/planning-navigation.ts:6`, unchanged on this branch). The group table never had a "Stok" header: before S3b it showed the stock line inside the Net Stock cell next to a "Di QC" column (`git show ae86ce964:apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:183-184`). BR8 turns that pair into one value; the screen shows "Stok: 70" with no "Di QC" (`S2-fplocal.png`, `api-checks.txt`). AC10, the acceptance case of BR8, passes live and in `apps/web/src/test/forecast/rm/components/item-identity.test.tsx:114` ("group list: one Stok value and no Di QC or Belum SO (AC10)"). The report now explains the S1(c) row. The `ui.md` wording stays a low docs finding for ARC.
- F2 (medium, security re-review after the r1 fixes) — accepted. QA ran the final security review of the delta `af3e2dae0..0ce3b1e58` (flow §3, QA final review) and recorded it in the report's Security review section: no finding. Q3 is closed by that review.
- F3 (low, Q5 severity `info`) — accepted. Q5 moved out of the Findings table into a note.

Candidate lessons: a live QA script must take each expected column name from the component under test, not from a wireframe (the S1(c) false FAIL).
