# CODE review chore/wosa-follow-ups, round 3 fix-only — wosa follow-ups

Reviewed commit: c9398cdf (main checkout, branch chore/wosa-follow-ups) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: `f323517f..c9398cdf` without `docs/reviews/`, 2 files

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] F2 fixed. F3 menangkap kasus round 2, tetapi masih memiliki satu celah low. Tidak ada temuan high atau medium.

Round-2 status:
- F2: fixed — `apps/web/src/test/purchase/po/components/po-editor.test.tsx:266–267` memeriksa seluruh issues kosong dan `result.success === true`.
- F3: partly — `apps/web/src/test/arch/palette.arch.test.ts:26–35` menambahkan pewarisan dasar; regresi round 2 tercakup pada baris 89–91. Deteksi penggantian warna masih terlalu luas.

Findings:
- id: F1
  severity: low
  rule: FU02
  path: apps/web/src/test/arch/palette.arch.test.ts:28
  evidence: `bg-warning text-warning-foreground hover:bg-warning/10 hover:text-sm` menghasilkan `false`. `text-sm` dianggap mengganti warna, sehingga foreground dasar dibuang. Saat hover, ukuran berubah; warna putih tetap berlaku pada tint.
  fix: Bedakan utility warna dari ukuran teks dan properti background lain. Tambahkan regresi contoh tersebut.

Coverage: (apps/web/src/test/arch/palette.arch.test.ts: 93 lines), (apps/web/src/test/purchase/po/components/po-editor.test.tsx: 1964 lines). Konteks dibaca: `AGENTS.md`; `docs/reviews/2026-11-02-wosa-follow-ups-code-r2.md`; `docs/conventions/testing-policy.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/frontend-code-review/SKILL.md`; `.agents/prompt-review.md`; `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`; `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`. Ketiga input dibaca penuh: `/tmp/wosa-fu-review/r3-files.txt`, `/tmp/wosa-fu-review/r3.diff`, `/tmp/wosa-fu-review/r3-spec.md`.

Limitations: Tanpa git, identitas commit mengikuti input penulis. Tes dan gate tidak dijalankan sesuai instruksi. Bukti RED/GREEN mengikuti disposition penulis. `bun.lock` tidak diperlukan; diff tidak mengubah dependensi atau override.
## Disposition (author)

**APPROVED**, no high or medium finding open. The low F1 is fixed in the next commit (a test file only):
- F1 (low, FU02): accepted. A variant now replaces an inherited color only with a color utility (a semantic token);
  `text-sm`, `text-xs`, and `bg-clip-text` no longer count. Two new cases:
  `bg-warning text-warning-foreground hover:bg-warning/10 hover:text-sm` → flagged;
  `bg-warning/10 text-warning hover:text-warning-foreground hover:text-xs` → flagged.
  RED with the old prefix check (`startsWith("bg-")` / `startsWith("text-")`): 1 fail; restored. GREEN 10/10; web check ✓.
