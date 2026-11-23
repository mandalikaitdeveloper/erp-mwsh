# PLAN review r2 — recipe-discontinue

Reviewed SHA: 2cb4c4005 · Reviewer: codex 0.171.0, gpt-6-luna, effort high, `codex exec -s read-only` · Delta: `git diff 44a774dc7..2cb4c4005 -- docs/plans`

## Reply

Verdict: REVISE  
Summary: [Certain] Temuan F1 belum diperbaiki sesuai flow: typecheck dibuat hijau dengan menulis kode API pada contract lock, padahal flow melarangnya. Delta juga memberi file yang sama ke contract dan track BE/FE.

Findings:
- id: F1
  severity: medium
  rule: flow §6.2 step 2; feature-plan ownership rules
  path: docs/plans/2026-11-23-recipe-discontinue.md:41
  evidence: T4 memasukkan `apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts` ke contract lock. Flow §6.2 step 2 menyatakan “The lock writes nothing under `apps/api/src/`.” File itu juga tercantum pada T7, sementara enam fixture T4 tercantum pada T11/T12 (baris 44, 48–49); checklist feature-plan melarang dua track berbagi file.
  fix: Susun ulang task dan verifikasi agar contract lock tidak menulis di `apps/api/src/` dan setiap file hanya dimiliki satu track, dengan typecheck tetap mengikuti flow untuk mode solo.

Coverage: Delta `/tmp/recipe-discontinue/plan-r2.diff`; disposisi F1 pada review r1; plan baris 41–49 dan 63–90; flow §6.2; aturan ownership dan checklist `.agents/skills/feature-plan/SKILL.md`.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak membaca ulang module docs atau bagian plan di luar delta.

## Dispositions

- F1 accepted: flow §6.2 step 2 forbids writes under `apps/api/src/` in the lock, and step 4 needs green in solo mode; a required response field cannot satisfy both. `fg_status` is now optional in `ResponseFGRecipeSchema` (plan N1, N2; api.md contract delta). T4 writes only `packages/shared`; T7 fills `fg_status` and tests every row. No file is shared between tracks; no web fixture changes.

Lesson: L212 widened (no new required response field in the lock); guard line added to `feature-plan` task rule 2.
