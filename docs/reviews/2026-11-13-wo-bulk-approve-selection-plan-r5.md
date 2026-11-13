# PLAN review r5 (addendum A1, cap round) — wo-bulk-approve-selection

Reviewed commit: d88b71ec
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session, r1–r4 records attached)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Perbaikan F1–F3 dari r4 sudah diterapkan. Masih ada celah pada urutan contract lock, skill laporan lintas-track, dan cakupan uji otorisasi `/export`.

Findings:
- id: F1
  severity: medium
  rule: H07; feature-plan, Task rules
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:32
  evidence: T1–T10 bergantung pada T0, yang hanya memeriksa kontrak lama. Contract lock yang mengubah schema adalah T11 pada baris 42. Execution Context juga menetapkan Contract SHA pada commit T11.
  fix: Pindahkan T11 sebelum task FE dan jadikan semua task FE bergantung pada T11. Pisahkan pencatatan kontrak lama di T0 dari Contract SHA hasil lock.

- id: F2
  severity: medium
  rule: feature-plan, Task rules; print-report §6
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:42
  evidence: T11–T14 mengubah kontrak dan pemrosesan laporan RM, termasuk `rmReportQuery`, `reportRows`, serta `buildRmPlanningTableReportRequest`, tetapi REQUIRED SKILL tidak mencantumkan `print-report`.
  fix: Tambahkan `print-report` ke REQUIRED SKILL task addendum yang mengubah atau menguji alur laporan RM.

- id: F3
  severity: medium
  rule: T02
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:44
  evidence: Verifikasi T13 menyebut 401/403 untuk `/report/csv` dan `/report/print`. Matriks `endpointAuthCases` yang dirujuk tidak memuat `GET /export`, meski rute itu memakai `requirePerm("forecast:rm:read")` di `rm-forecast.route.ts:227`.
  fix: Tambahkan kasus 401 dan 403 untuk `GET /export` ke T13 dan matriks route test.

- id: F4
  severity: low
  rule: github-tracking, Issue content
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:103
  evidence: GitHub tracking aktif dan plan memiliki track `be`, tetapi daftar issue hanya mencantumkan `contract`, `fe`, dan `docs`.
  fix: Tambahkan nomor issue `be` ke bagian GitHub dan checklist issue tersebut untuk T12–T13.

- id: F5
  severity: low
  rule: docs/ai-development-flow.md §7; feature-plan, Task rules
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:90
  evidence: Execution Context meminta review CODE per track untuk Full, lalu menambahkan satu review seluruh branch. §7 menetapkan review per track untuk Full.
  fix: Hapus review seluruh branch dari Execution Context dan pertahankan review per track.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, `docs/ai-development-flow.md` termasuk §§6.2–6.3 dan 7, `feature-plan`, aturan backend/frontend, testing policy, print-report dan referensi frontend; bagian purchase README dan `ui.md` yang terkait scope, AC24/25/46/47, AB8, keputusan cetak, serta keputusan 2026-11-13; Forecast RM category README, API, dan UI; plan lengkap, review r4, serta diff perbaikannya. Saya memeriksa code path schema, route, service, URL, report builder, matriks auth, konfigurasi Vitest, dan keberadaan jalur tes yang disebut. Perubahan string-form `category_slugs` sesuai dengan alur `rm-forecast.service.ts:522` dan `forecast/rm.tsx:12`.

Limitations: Saya tidak menjalankan tes, gate, link checker, atau browser check sesuai instruksi.
## Dispositions

- F1 accepted. T11 (contract lock) now runs right after T0; T1 and T3 depend on T11, so every `fe` task follows the contract SHA (`feature-plan` Task rules §2).
- F2 accepted. T11, T12, T13, and T14 name `print-report` (they touch the RM report contract, service, and request builder).
- F3 accepted. T13 adds 401 and 403 for `GET /export` to the auth matrix.
- F4 accepted. Issue #327 (`track:be`) holds T12 and T13; the GitHub block names it and the body limitation of #324 and #325.
- F5 rejected. `.agents/skills/feature-execute/SKILL.md` §4 "Whole-branch CODE review (two tracks)": "When the plan has a `be` and an `fe` track, run one more CODE review after both tracks passed their gates". The plan keeps it.

Cap reached (5 PLAN rounds). One scope-limited round on the fix diff follows (`.agents/prompt-review.md` rule 5).
