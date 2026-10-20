# Review — rust-turbo-flow, DESIGN (workflow docs), round 5 (review cap)

- Reviewed commit: 1c06cd48 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Dua temuan medium masih terbuka. Perbaikan r4 menghapus file frontend dari instruksi contract lock utama, tetapi baris task `sheet-sync` masih menugaskannya ke track contract; beberapa skill frontend juga mewajibkan route backend yang memang belum ada saat review track FE.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/sheet-sync/SKILL.md:118
  evidence: Baris T2 menandai `apps/web/.env.example` sebagai file track `contract`, padahal baris 55–57 menyebut track `fe` yang mengubah file itu setelah lock. Ini bertentangan dengan aturan ownership di `feature-plan` dan membuat task template masih mengarahkan penulisannya saat contract lock.
  fix: Hapus `apps/web/.env.example` dari T2 dan cantumkan pada task FE yang sesuai.

- id: F2
  severity: medium
  rule: -
  path: .agents/skills/frontend-dev-flow/SKILL.md:44-46; .agents/skills/frontend-security-review/SKILL.md:40-53; .agents/skills/frontend-code-review/SKILL.md:61
  evidence: Sebelum track BE merge, route backend belum tersedia, seperti dijelaskan di `feature-plan/SKILL.md:73-75`. Namun skill frontend meminta pembaca memeriksa route tersebut untuk method, permission, dan kecocokan otorisasi tanpa menyediakan fallback. Skenarionya: review keamanan atau kode track FE berhenti sebelum merge karena route yang diminta belum ada.
  fix: Untuk review FE sebelum merge, arahkan pemeriksaan ke `api.md`, plan, dan kontrak bersama; verifikasi route implementasi setelah track BE tersedia. Tambahkan fallback yang sama ke preflight `frontend-dev-flow`.

Coverage: Membaca AGENTS.md, CLAUDE.md, product context, flow, prompt review, delta diff penuh, temuan dan disposisi r4, aturan discovery, OWASP, serta S20–S26. Memeriksa rujukan contract lock dan ketersediaan route di skill dan dokumen workflow; membaca skill lintas-track beserta file terkait; membandingkan beberapa skill ERP lama yang dihapus; dan memeriksa kode terkait di `apps/` serta `packages/shared`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan izin Claude bersifat statis; perilaku prompt izin dan runtime tidak diuji.```

## Author dispositions

- F1 (medium) — accepted, fixed. `sheet-sync` plan row T2 (contract) no longer lists `apps/web/.env.example`; T6 (fe) owns it.
- F2 (medium) — accepted, fixed. `frontend-dev-flow` preflight step 2, `frontend-security-review` (chain read and FS01 item), and `frontend-code-review` FS01 row take the route method and key from `api.md` or the plan before the `be` merge and verify the real route after it. The same fallback was added to `frontend-auth` Checklist B and `frontend-api-client/references/client.md` (same class, not cited by the reviewer).

## Status

Round 5 is the review cap (flow §7). The fixes above have no reviewer verdict yet. The user decides: an extra round, or the PR with these fixes listed as unreviewed.
