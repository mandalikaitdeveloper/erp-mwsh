# CODE review r1 — back-merge of list search loading into staging (#799)

- Stage: CODE, round 1. Scope A: the conflict resolution of merge commit `d5acc9e47`. Scope B: the staging-only fix `d5acc9e47..0e2698c61` (four item stock route loaders use `startQuery`; user decision 2026-12-07 to include it in #799)
- Reviewed commit: `0e2698c61`; base `origin/staging`
- Reviewer: Codex CLI via Orca (dispatch `ctx_c27b161443de`), model `gpt-6-luna`, effort `high`; read-only detached worktree, `git status` clean before and after
- Builder of scope B: claude:sonnet (Orca `ctx_a37ed32a4d97`); RED 8 of 16 loader cases failed before the route change, GREEN after

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan cacat pada dua cakupan review; key query, guard, status screen, test, dan renumbering pelajaran sesuai. Tidak ada temuan.

Findings:
- None.

Coverage: Periksa konflik route Satuan dan parser search, key hook/factory, FD04/FD05 lesson text, ID dan citations L502–L504, mock test (tidak berubah dari base), empat loader fix, early returns dan permission guards, screen loading/error/retry, query key, test baru dan perubahan vi.waitFor, BR1–BR4, FT01, FD05, FD07, DS-M04, serta security evidence.
Limitations: Tidak menjalankan tests atau gates sesuai instruksi; hanya pemeriksaan baca. Status git bersih sebelum dan sesudah.

## Dispositions

No findings. Verification on `0e2698c61` (orchestrator): web gate exit 0 (618 files, 6150 logic tests); test:ui 442 files, 4977 tests; build exit 0; verify-greps no hit (2811 lines); `check:security` PASS (126 files); parity 0/0; check:workflow 0 error; commit-msg 60 subjects ok.
