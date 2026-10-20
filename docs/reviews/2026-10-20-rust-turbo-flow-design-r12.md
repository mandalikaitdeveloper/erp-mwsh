# Review — rust-turbo-flow, DESIGN (workflow docs), round 12 (extra round, user approved)

- Reviewed commit: d4cdefa0 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Ada satu konflik tier pada perubahan header sheet. Skill mengklasifikasikannya sebagai Standard, padahal perubahan kontrak bersama yang dipakai kedua aplikasi masuk tier Full.

Findings:
- id: F1
  severity: medium
  rule: -
  path: `.agents/skills/sheet-sync/SKILL.md:32`
  evidence: Baris 32 menyebut perubahan kolom sebagai Standard, sementara bagian “Shared contract” menyatakan kedua track memakai kontrak tersebut. Tugas T2 mengubah schema di `packages/shared`, lalu T5–T6 menambahkan pekerjaan frontend; flow §2 menetapkan perubahan kontrak bersama sebagai Full. Mengikuti klasifikasi Standard dapat melewati artefak desain wajib Full.
  fix: Klasifikasikan perubahan kolom sebagai Full jika mengubah kontrak `@erp/shared` yang dipakai kedua aplikasi. Batasi Standard pada perubahan satu track yang tidak mengubah kontrak bersama.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, `docs/ai-development-flow.md`, `.agents/prompt-review.md`, delta putaran 12, lima skill lintas-track beserta referensinya, `docs/conventions/discovery.md`, aturan OWASP dan S20–S26, serta kode ERP dan izin `.claude/settings.json`. Cakupan skill yang berubah pada diff penuh juga tercatat dalam review putaran 11; pemeriksaan ini menambahkan validasi tier sheet-sync. Tidak ditemukan instruksi untuk menambahkan stub handler atau placeholder route.

Limitations: Pemeriksaan statis saja. Tes dan gate tidak dijalankan sesuai instruksi.```

## Author dispositions

- F1 (medium) — accepted, fixed. `sheet-sync` Tier: a column change that edits the `@erp/shared` header contract used by the web app is Full; Standard only for one track without a shared contract change. The Tier paragraphs of all five cross-track skills were checked for the same class: `print-report` got the same Full rule for a new shared report schema with a print button; import-pipeline, export-csv, and file-upload already match flow §2.
