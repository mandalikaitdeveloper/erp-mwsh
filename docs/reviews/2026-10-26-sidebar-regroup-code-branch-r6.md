# Sidebar regroup — CODE review (whole branch) round 6

- Reviewed commit: `d7fba91e` (diff `832bca71..d7fba91e`: icon commit `7acd22ee`, plan N6, ledger rows)
- Extra round by user decision (2026-10-27), outside the Standard cap of 2
- Plan: `docs/plans/2026-10-26-sidebar-regroup.md`
- Reviewer: Codex CLI 0.164.0, model `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session
- Builder: Claude Code (`claude-opus-5-5`); icon commit by the Claude Code session "Ikon sidebar berbeda per menu"

## Reviewer reply

Verdict: REVISE
Summary: **[Certain]** Perbandingan menemukan 52 menu tanpa kehilangan atau penambahan, dan permission per menu sama. Namun, judul “Channel” berubah menjadi “Channel Issuance”, di luar batas bahwa hanya ikon dan pengelompokan boleh berbeda.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/components/layout/sidebar.config.ts:116
  evidence: Output `final-compare/output.txt` mencatat `/inventory/issuance/channels: "Channel" -> "Channel Issuance"`. Plan juga mencatatnya sebagai A2. Perubahan judul tidak termasuk ikon atau pengelompokan.
  fix: Pertahankan judul “Channel” agar sesuai batas perubahan yang ditetapkan.

Coverage: Membaca AGENTS.md; aturan frontend; DESIGN.md §DS-L06; frontend-code-review dan frontend-security-review; OWASP coverage; seluruh `sidebar.config.ts`, `sidebar.permissions.test.ts`, bukti keamanan, serta plan N6 dan ledger; §7 alur; diff dalam irisan maksimal 150 baris; dan `compare.ts` serta output-nya. Memeriksa batas perubahan ikon/import, keunikan ikon dan assertion tes, kelengkapan bukti keamanan, stage ledger, menu dan permission, serta kelas integritas dan seluruh baris OWASP. F1 Satuan UOM diterima sesuai instruksi.

Limitations: Tidak menjalankan git, skrip pembanding, tes, atau gate sesuai instruksi. Hasil gate yang dilaporkan penulis hanya diperiksa sebagai catatan ledger, bukan dijalankan ulang.
## Dispositions

- F1 — **accepted as a conflict for the user.** The rename comes from plan assumption A2 (approved 2026-10-26). The user rule of 2026-10-27 allows only icons and grouping to differ from `main`. Author addition: the branch title "Forecast" → "Forecast FG" (A1) is the same kind of change; it is a branch label, not a menu link, so the leaf comparison did not list it.
  **User decision (2026-10-27): keep both titles** ("Channel Issuance" and "Forecast FG", plan A1 and A2) as an
  exception to the icons-and-grouping-only rule, with no further review round. F1 is closed as accepted by the user.

| Stage | Round | Reviewed commit | Verdict | Later changes |
|---|---|---|---|---|
| CODE (fix-only, user decision) | 5 | `832bca71` | APPROVED | `b4414d2c` record; `7acd22ee` icons; `d7fba91e` N6 |
| CODE (user decision) | 6 | `d7fba91e` | REVISE (F1 medium, accepted by the user as an exception) | none in code |

Merge note: `POLICY.md` → Manual merge rule item 3 needs the PR head to be an approved commit, or later commits
that only add review records and ledger rows. The last APPROVED round is r5 at `832bca71`; `7acd22ee` (code) and
the N6 plan text came after it. Without a later APPROVED round, item 3 fails for this branch.
