# DESIGN review r1 — item issuance mode

Reviewed SHA: 3dbb48f8c · Reviewer: codex:gpt-6-luna, effort high (Orca worker ctx_8c6334325ad9, detached review worktree) · Author: claude:claude-opus-5-5

Verdict: REVISE
Summary: [Certain] Dokumen selaras pada mode gate, eligibility, UI, role editor, serta status import. Satu detail timeout belum didukung untuk skala pekerjaan yang dirancang.

Findings:
- id: F1
  severity: medium
  rule: J05
  path: docs/modules/item/issuance-mode/flow.md:50-53
  evidence: Dokumen menetapkan transaksi tunggal 120 detik untuk seluruh batch sampai 50.000 entri, merujuk nilai dari inventory RM import. Sumber itu menyatakan maksimal 5.000 baris dan 10 chunk, sedangkan item import menerima 50.000 entri. Belum ada dasar bahwa timeout 120 detik cukup untuk beban 10x tersebut.
  fix: Tetapkan timeout berdasarkan batas 50.000 entri dan pastikan transaksi selesai dalam batas worker/DB; dokumentasikan timeout terukur atau strategi batas/pembagian kerja yang tetap menjaga all-or-nothing.
  disposition: accepted. flow.md → RM import worker step 2: timeout 600 s with its basis (100 batches max, fixed query count), a measured 50,000-entry run in T9 that must stay ≤ 300 s (else a design stop), and the execute lock (1,800 s) and BullMQ lock renewal above it. Added the settings-save consequence (Prisma default 5 s, `settings.service.ts:198`) as a stated existing behavior. Fix commit dac125eed.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; dokumen target README, ui.md, api.md, flow.md, delta BR3 dan row PRD; katalog backend/frontend dan DESIGN.md; kode import item, schema status strict, pola worker RM #609, mode gate, RBAC/auth, serta komponen web yang disebut dalam task.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review hanya dokumen diff.

Candidate lessons: copying a limit from a neighbor module needs the neighbor's input bound checked against this module's bound.
