# rm-supplier-array-limit — PLAN review r1

Reviewed commit: 4719789c
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (user choice, 2026-11-13)
Author: Claude Code
Target: `docs/plans/2026-11-13-rm-supplier-array-limit.md`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Plan ini memetakan BR, AC, task, dan urutan dependensi dengan baik. Namun, batas jumlah array tidak membatasi ukuran body yang diparse sebelum validasi.

Findings:
- id: F1
  severity: medium
  rule: S22
  path: apps/api/src/modules/application/inventory/rm/rm.route.ts:85-96
  evidence: Route create dan update menjalankan `validate("json", ...)` tanpa `bodyLimit`; middleware aplikasi global di `apps/api/src/app.ts:70-77` hanya memasang timeout dan sanitizer. Modul mencatat ketiadaan body limit khusus di `README.md:46-47`, tetapi plan tidak menambahkan batas ukuran request. Body berisi ribuan supplier tetap diparse sebelum `.max()` menolak array.
  fix: Tambahkan `bodyLimit` untuk route RM dan FG builder dalam task endpoint, lalu verifikasi respons untuk body yang melewati batas ukuran serta array berlebih yang masih di bawah batas tersebut.

Coverage: AGENTS.md, CLAUDE.md, product context; seluruh module docs dan plan; feature-plan skill dan template; flow §6.2, §6.3, §7; shared schemas; jalur tulis RM dan FG builder; route/controller; frontend schema, service, hook, dan komponen supplier; daftar test terkait dan race-test; package scripts, Vitest globs, serta rule catalog dan testing policy untuk ID yang dikutip.
Limitations: Test dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1: accepted (user decision, 2026-11-13: `bodyLimit` of 512 KB). Checked against the code: `rm.route.ts:85-96` and `fg/builder/builder.route.ts` have no `bodyLimit`; the global `sanitizer` does not read the body (`apps/api/src/middleware/sanitizer.ts`), so a route-level limit runs before the JSON parse. The pattern and the value follow `apps/api/src/modules/integration/stock-document/stock-document.route.ts:11-19`. Fix: module docs README BR7, AC10, AB6, SOP decision S06, Scope, User decisions; api.md 413 on the three routes; plan T3 (files, rules, Verification), N6, coverage line, `be` ownership row. The change to the module docs is inside this fix; round 2 reviews the docs diff and the plan diff together.
