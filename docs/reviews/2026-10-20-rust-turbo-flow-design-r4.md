# Review — rust-turbo-flow, DESIGN (workflow docs), round 4

- Reviewed commit: 688c35c0 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Ada dua temuan medium yang menghambat eksekusi frontend sebelum route backend tersedia dan menempatkan pekerjaan frontend pada track contract yang dilarang menulis `apps/web/`. Saya juga menemukan satu ketidakselarasan low pada pemicu review untuk perubahan `scripts/`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/feature-context-load/SKILL.md:133; .agents/skills/frontend-api-client/SKILL.md:28-31
  evidence: Flow §6.2 menyatakan frontend boleh mulai setelah contract tersedia dan sebelum backend selesai; route belum ada sampai backend mendaftarkannya. Namun fallback context-load memerintahkan berhenti jika route belum ada, dan api-client skill juga memerintahkan berhenti jika route hilang. Skenario: track FE pada fitur baru berhenti setelah contract lock, sebelum track BE merge.
  fix: Izinkan route yang belum tersedia jika schema `@erp/shared` sudah ada. Gunakan route terencana dari plan atau `api.md`; hentikan hanya jika contract belum tersedia.
- id: F2
  severity: medium
  rule: -
  path: .agents/skills/sheet-sync/SKILL.md:50-55; .agents/skills/feature-plan/templates/plan.md:27-31
  evidence: Langkah contract-lock sheet-sync meminta perubahan `apps/web/.env.example` dan allowlist FS05. Template plan melarang track contract menulis `apps/web/`; track FE memiliki ownership untuk direktori web.
  fix: Pindahkan perubahan env frontend dan allowlist ke task FE setelah contract lock, atau selaraskan aturan ownership dan urutan contract-lock.
- id: F3
  severity: low
  rule: -
  path: .agents/prompt-review.md:15; docs/ai-development-flow.md:64
  evidence: Tabel “Workflow docs” mencantumkan pemicu review tanpa `scripts/`, sedangkan flow §2.0 mewajibkan reviewer lintas model untuk docs job yang menyentuh `scripts/`. Frasa “scripts included” di prompt-review menjelaskan cakupan diff, bukan pemicu review.
  fix: Cantumkan `scripts/` secara eksplisit dalam daftar pemicu “Workflow docs”.

Coverage: Membaca instruksi AGENTS.md yang diberikan, CLAUDE.md, docs/product-context.md, docs/ai-development-flow.md, .agents/prompt-review.md, seluruh delta diff, skill baru lintas-track beserta referensi dan template, discovery.md, rules/owasp.md, security.md bagian S20–S26, serta SKILL.md yang berubah dan diminta. Memeriksa aturan izin, referensi file dan rule, instruksi stub/placeholder route, kode terkait di `apps/` dan `packages/`, serta skill ERP lama yang digantikan.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Pemeriksaan dibatasi pada dokumentasi, perbandingan diff, dan pembacaan kode; tidak memvalidasi perilaku runtime.```

## Author dispositions

- F1 (medium) — accepted, fixed. The stop-rule table of `feature-context-load` and step 2–3 of `frontend-api-client` stop only when the `@erp/shared` schema is missing. A missing route before the `be` merge is expected; the FE track takes method, path, and permission from `api.md` or the plan.
- F2 (medium) — accepted, fixed. `sheet-sync` contract-lock order no longer writes `apps/web/`; the `fe` track adds the env key and the FS05 allow-list entry after the lock. The other four cross-track skills were checked: none writes `apps/web/` or `apps/api/src/` in the lock.
- F3 (low) — accepted, fixed. `.agents/prompt-review.md` Workflow docs trigger now lists `.claude/`, `.gemini/`, `scripts/`, and the `chore` triggers, as flow §2.0 does.
