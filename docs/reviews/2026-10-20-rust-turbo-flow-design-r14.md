# Review — rust-turbo-flow, DESIGN (workflow docs), round 14 (extra round, user approved)

- Reviewed commit: 85464d0f (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Satu instruksi contract lock masih bertentangan dengan keputusan r13. Pada pekerjaan lintas backend–frontend tanpa perubahan schema, agent dapat membuat migrasi yang tidak diperlukan atau menganggap lock belum selesai.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/backend-dev-flow/SKILL.md:70
  evidence: Skill ini menyatakan “the migration … the `@erp/shared` schemas, enums, and permission keys come first, in one commit.” Namun flow §6.2 langkah 1 mengizinkan pencatatan model yang sudah mencakup kebutuhan tanpa migrasi; fase contract lock di `docs/ai-development-flow.md:132`, aturan `feature-plan` di `.agents/skills/feature-plan/SKILL.md:66–71`, dan template plan di `templates/plan.md:22–23` juga sudah mengakomodasi kondisi itu. `print-report` menyebut schema report “no migration” untuk report yang hanya membaca data.
  fix: Selaraskan instruksi contract lock di `backend-dev-flow` dengan flow §6.2: wajibkan migrasi hanya jika schema berubah; jika tidak, catat model yang diperiksa dan alasannya.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/ai-development-flow.md`, `.agents/prompt-review.md`, delta r13–r14 secara penuh, lima skill lintas-track, `docs/conventions/discovery.md`, `rules/owasp.md`, dan `rules/security.md` termasuk S20–S26. Memeriksa instruksi contract lock pada skill alur yang relevan, `.claude/settings.json`, referensi file dan aturan workflow terkait, serta kode ERP untuk pola import, report, sheet sync, dan upload yang dirujuk. Membandingkan skill import, export, dan sheet lama dari commit dasar dengan skill penggantinya.

Limitations: Review statis saja. Tes dan gate tidak dijalankan sesuai instruksi.```

## Author dispositions

- F1 (medium) — accepted, fixed. `backend-dev-flow` contract-lock paragraph now needs the migration only when the schema changes. The whole branch was searched for contract-lock text that names a migration: the H07 detail in `rules/api.md` and the H07 row in `rules.md` got the same condition, and the `track:contract` label in `github-tracking/scripts/gh.ts` no longer says "routes". The T1 rows in `sheet-sync` and `file-upload` stay: those features always add a table.
