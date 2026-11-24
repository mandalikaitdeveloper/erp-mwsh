# Code review fe r1 — wo-signature

- Reviewed SHA: 291035dda76842b693b82c0e77b509ccc0d38f39 (track `feature/wo-recommendation-signature-fe`, diff from fork `8bd56b2c73f34c0f54f9d4dfe1f7df5b62630325`)
- Reviewer: codex:gpt-6-luna, effort medium, read-only (`codex exec -s read-only`), 7 slices (rule 8)
- Date: 2026-11-24
- Result: all 7 slices APPROVED; 1 low finding (fe3 F1)

## Slice fe1

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice fe1. Implementasi yang diperiksa sesuai dengan perilaku panel, dialog, dan print yang ditentukan; tidak ada file yang diubah dan tidak ada tes atau gate yang dijalankan.

Findings:
- none

Coverage: AGENTS.md; tugas FE T15–T20; katalog aturan frontend; checklist `frontend-code-review` dan `frontend-security-review`; DESIGN.md; bagian README BR1–BR19 dan AC terkait; ui.md, api.md, flow.md; diff; seluruh file slice yang disebutkan, termasuk utilitas print, fixtures, dan tes. Meninjau skenario idempotensi, race, serta N+1 berdasarkan kode slice dan kontrak yang dirujuk.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa slice FE lain atau mengulang pemeriksaan backend; keduanya ditinjau terpisah atau berada di luar scope slice ini.

## Slice fe2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Kontrak, endpoint, penanganan error, invalidasi query, dan tes sesuai dokumentasi serta T15.

Findings:
- none

Coverage: AGENTS.md; baris T15–T20 pada plan; bagian API, flow, UI, BR/AC/AB terkait pada docs modul; aturan frontend dan checklist code/security review; DS rules terkait; bukti keamanan FE; kontrak shared dan kode backend terkait error; seluruh 8 berkas slice, masing-masing dibaca. Menilai replay/idempotensi berdasarkan S11 dan guard server 409/404; race fingerprint berdasarkan BR19; N+1 berdasarkan satu pemanggilan service per query. Tidak menemukan personal data pada query key atau drift skema lokal.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau slice FE lain atau memverifikasi perilaku UI lintas-slice.

## Slice fe3

Verdict: APPROVED  
Summary: **[Certain]** RM Recommendation prints show a fresh sign-off, escape signer data, and add the partial-print note for selections and the listed filters. One low-severity case is missing: printing hidden RM rows omits that note.

Findings:
- id: F1
  severity: low
  rule: A06
  path: apps/web/src/features/forecast/rm/use.planning-report.ts:27
  evidence: `isPartialRmPrint` checks selection, search, status, WO review, and category, but not `query.visibility`. When `visibility` is `HIDDEN`, the report contains only hidden rows from the signed Recommendation unit, yet the print omits the note that the signature covers the whole unit.
  fix: Treat `visibility === "HIDDEN"` as partial and add a test for printing the hidden view.

Coverage: Diff, all eight changed slice files, FE plan rows T18–T20, module docs for RM print behavior, frontend rules and review checklists, `docs/DESIGN.md`, and FE security evidence. Checked print escaping and URL validation, permission wiring, idempotency, race handling, and N+1 exposure.

Limitations: Did not run tests or gates, as requested. Did not review other slices.

## Slice fe4

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice FE4. Cetak memuat baris dan data sign-off terbaru, menandai hasil parsial, dan menangani kegagalan tanpa meneruskan pesan error non-API.

Findings:
- Tidak ada.

Coverage: Diff, AGENTS.md, baris T15–T20 pada plan, persyaratan Discontinue di README dan ui.md, api.md, flow.md, DS-F02 dan DS-P01, katalog frontend, checklist review kode dan keamanan, bukti keamanan FE, serta seluruh 8 berkas slice yang diubah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau slice FE lain atau memverifikasi implementasi backend; otorisasi backend tercatat sebagai hal yang perlu diverifikasi setelah merge.

## Slice fe5

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Pemanggilan API memakai kontrak bersama, query key mencakup Projection dan periode, dan print mengambil data rekomendasi serta sign-off secara paralel.

Findings:
- Tidak ada.

Coverage: `sign-off.queries.ts`, `sign-off.service.ts`, `use.sign-off.ts`, dan tiga file tes yang disebutkan; plan T16; bagian terkait dari README, ui.md, api.md, dan flow.md; katalog frontend, checklist code-review dan security-review, serta aturan DS-F02 dan DS-P01. Memeriksa idempotency sebagai replay yang ditangani server, race sebagai 409 pada sign ulang, dan N+1 sebagai jumlah panggilan tetap tanpa loop per baris. Security evidence menyatakan PASS; tes print hook ada di luar slice.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau slice frontend lain atau implementasi backend; otorisasi route dan integritas sisi server perlu diperiksa pada review terkait.

## Slice fe6

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice FE6. Diff, file slice, baris plan T15–T20, modul docs terkait, katalog frontend, `docs/DESIGN.md`, dan bukti security diperiksa.

Findings:
- Tidak ada.

Coverage: `index.tsx`, `recommendation-sign-off.tsx`, `recommendation-print.ts`, tiga file test slice; hook Prodev sign-off dan tabel rekomendasi sebagai dependensi; README BR/AC terkait, bagian UI dan flow terkait, API, plan T15–T20, aturan frontend, DS-F02/DS-B01/DS-M01–M04/DS-P01, dan bukti security `Status: PASS`. Memeriksa alur print parsial, izin cetak/tanda tangan, data DTO, escaping, replay/idempotensi, race, dan pola panggilan tanpa N+1.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak menilai slice lain atau otoritas route/backend; keduanya ditinjau terpisah.

## Slice fe7

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice FE7. Integrasi approver, cetak, dan catatan cetak sebagian sesuai dengan BR15, AC24–AC25, T15–T20, dan aturan frontend yang diperiksa.

Findings:
- none

Coverage: Seluruh 9 file slice yang disebutkan; rencana T15–T20; bagian relevan dari README BR15 dan AC24–AC25, `ui.md`, `api.md`, dan `flow.md`; katalog aturan frontend, DESIGN DS-B01/DS-P01, checklist review frontend dan keamanan, serta bukti keamanan track. Meninjau skenario idempotensi, race condition, dan N+1 untuk kode slice ini.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau slice lain atau implementasi backend; dependensi lintas-slice diperiksa hanya sejauh kontrak dan perilaku yang dirujuk slice ini.

## Dispositions

- fe3 F1 (low): accepted and widened. The unit counts hidden RMs, so a print is partial whenever the effective visibility is not `ALL` (`packages/shared/src/forecast/rm/rm-planning.schema.ts:10`). Fix dispatch `ctx_66865266b1a8`; the whole-branch CODE review covers the fix commit.
