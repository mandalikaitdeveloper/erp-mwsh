# CODE review r1 (whole branch) — purchase-ready-wo-endpoint-removal

Reviewed commit: b2e584d706d7959d358c2aa8de8949cb2c6109e4 (diff 73f2f240b..b2e584d70 without docs/reviews and docs/plans)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
Builder: claude:sonnet-5-5 (be), claude:opus-5-5 (docs, skill lines, Postman)

## Reply

Verdict: REVISE
Summary: Penghapusan endpoint, kontrak, dan Postman konsisten; AC35 dan AC36 memiliki cakupan regresi yang sesuai. Fold L200 melanggar prosedur lessons yang berlaku karena dilakukan pada branch bugfix.

Findings:
- id: F1
  severity: medium
  rule: lessons-learned Fold
  path: docs/plans/2026-11-20-purchase-ready-wo-endpoint-removal.md:3
  evidence: Plan menempatkan fold L200 pada branch `bugfix/purchase-wo-ready-duplicate`. Prosedur fold mensyaratkan branch `docs/lessons-fold-YYYY-MM-DD` dan menyatakan lesson yang branch atau review-nya masih terbuka harus dipertahankan. Diff tetap melipat dan menghapus entry L200 pada branch ini.
  fix: Pindahkan perubahan L200 ke branch fold khusus setelah branch lesson tidak lagi terbuka; atau pertahankan entry L200 dan batalkan baris aturan serta status folded sampai prosedur fold terpenuhi.

Coverage: Memeriksa diff tersimpan, route/controller, skema shared, tes AC35/AC36, Postman, module README/api, PRD, plan, aturan frontend, probe transport, serta prosedur dan indeks lessons. Route yang tersisa memakai `requirePerm`; tidak ada pemanggil tersisa untuk simbol ready dalam `apps`, `packages`, atau `scripts`. OWASP: Idempotency—n/a, tidak ada perubahan write; race—n/a; N+1—tidak ditemukan pada route/controller yang diperiksa; A01/API1/API5/API7—kontrol route tersisa memakai permission, tidak ada perubahan scope atau outbound URL; A02/API8—tidak ada perubahan konfigurasi; A03—n/a, tidak ada dependensi; A04—n/a, tidak ada perubahan kriptografi; A05—tidak ditemukan input atau SQL baru; A06/API6—tidak ada perubahan alur bisnis selain penghapusan endpoint; A07/API2—n/a, auth tidak berubah; A08—tidak ada perubahan mutasi atau pencatatan; A09—n/a, logging tidak berubah; A10—AC35 memeriksa 404 `NOT_FOUND`; API3—n/a, endpoint dan DTO dihapus; API4—n/a, endpoint dan paginasi dihapus; API9—item Postman dihapus; API10—n/a, tidak ada konsumsi API pihak ketiga. Status README, api.md, dan PRD selaras.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Mengandalkan hasil orchestrator yang diberikan; tidak memverifikasi ulang hasil tersebut atau seluruh link eksternal.
## Dispositions

- F1 (medium): ACCEPTED. `.agents/skills/lessons-learned/SKILL.md:99-100`: fold only when the branch is not still open; keep it otherwise. The user asked for the guard line only. Fix: the rules.md guard line stays; `docs/lessons/L200-restore-removes-replacement.md` is restored with status active, and its Guard names the new skill line; the index row is back to `active`. `lessons.ts check`: ok (3 active).

Candidate lessons: none. The fold rule already exists in `lessons-learned` (Fold, Keep); this was a one-step slip.
