# Review — rust-turbo-flow, DESIGN (workflow docs), round 2

- Reviewed commit: 526899a2 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)
- Diff: /tmp/rust-turbo-flow/review-526899a2.diff; delta since r1: review-delta-526899a2.diff

## Reviewer reply

```text
Verdict: REVISE  
Summary: Ditemukan dua kontradiksi yang dapat mengarahkan pelaksana ke pemeriksaan parity dan pembagian kepemilikan route yang bertentangan dengan alur kontrak baru.

Findings:
- id: F1
  severity: medium
  rule: H07
  path: .agents/skills/backend-dev-flow/references/rules/api.md:137
  evidence: Aturan ini menyatakan `check-parity.ts --strict` tetap hijau saat setiap frontend feature harus memiliki backend module. Namun, `feature-plan` menyatakan parity strict dapat memberi peringatan di worktree FE sampai track BE bergabung ( `.agents/skills/feature-plan/SKILL.md:73-75` ); orchestrator menjalankan strict setelah merge (`.agents/skills/orchestrator/SKILL.md:91-94`).
  fix: Selaraskan H07 dengan alur baru: gunakan parity non-strict sebelum merge track BE dan strict setelah merge. Perbarui juga klaim parity pada ringkasan H07 di `references/rules.md:130` jika maksudnya parity strict.
- id: F2
  path: .agents/skills/feature-plan/SKILL.md:71-75, 94-98
  evidence: Langkah kontrak menyebut route dibuat pada task BE dan worktree FE belum memiliki `*.route.ts`. Namun, aturan kepemilikan menyebut track `contract` memiliki `<module>.route.ts` dan `app.routes.ts` sampai contract SHA; template justru melarang track contract menulis route (`templates/plan.md:29-30`). Ini membuat pemilik berkas registrasi route tidak konsisten.
  fix: Selaraskan aturan kepemilikan dengan template dan langkah kontrak. Tetapkan route serta registrasinya kepada track BE, atau jelaskan secara spesifik bagian registrasi yang dimiliki track contract tanpa mendaftarkan route.
Coverage: Berkas wajib yang disebutkan; delta yang terbaca; lima skill lintas-track dan beberapa referensinya; `docs/conventions/discovery.md`; OWASP coverage dan aturan S20–S26; kontrak lock, parity, CodeGraph, izin `.claude/settings.json`, serta rujukan route dan kepemilikan dalam skill terkait. Memeriksa beberapa klaim terhadap kode dan struktur repo.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Beberapa keluaran pembacaan massal terpotong, sehingga saya tidak dapat menyatakan telah memeriksa setiap `SKILL.md` dan setiap berkas delta satu per satu.
```

## Author dispositions

- F1 (medium) — accepted, fixed. `rules/api.md` H07 and the H07 row in `rules.md` now say: enum parity is green at the contract lock; module parity (`--strict`) can warn in the `fe` worktree and must be green after the `be` track merges. This matches `feature-plan` rule 2 and `orchestrator` O4/O7.
- F2 (medium) — accepted, fixed. `feature-plan` ownership rules: `contract` owns the migration, shared schemas, enums, and permission registry only; `be` owns `<module>.route.ts` and `app.routes.ts`. The contract track never writes a route (flow §6.2). This matches `templates/plan.md`.
