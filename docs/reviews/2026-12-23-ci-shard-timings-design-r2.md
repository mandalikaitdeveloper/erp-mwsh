# DESIGN review r2 — balance the backend-integration shards by test time

Reviewed commit: `6f1e7ee155` (delta `16d6600cfd..6f1e7ee155`)
Reviewer: Codex CLI through Orca workers, model gpt-6-luna, effort high, the round 1 sessions
Result: APPROVED (T1, T2)

### Slice T1, round 2 (ctx_091f15de1a6c) — delta 16d6600cfd..6f1e7ee155

Verdict: APPROVED
Summary: Delta menutup temuan putaran pertama: refresh timings kini mensyaratkan nol kegagalan dan menjelaskan penanganan kegagalan yang hanya muncul pada run penuh. Kalimat tambahan telah dipecah; saya tidak menemukan cacat baru.

Findings: none

Coverage: Membaca seluruh delta, bagian Brief dan Design pada plan, serta bagian terkait docs/testing/ci.md di commit 6f1e7ee155. Memastikan prosedur refresh mensyaratkan 0 fail, menyebut database _test worktree, dan mengarahkan pengukuran ulang file yang gagal hanya pada run penuh.
Limitations: Tidak menjalankan tes atau gate; review ini hanya mencakup delta dokumentasi.

### Slice T2, round 2 (ctx_bf199cfaa6d0)

Verdict: APPROVED
Summary: [Certain] The delta fixes both findings from round 1. It adds no defect in the reviewed slice.

Findings: none

Coverage: Checked the full delta and the changed passages in `docs/testing/ci.md` and `docs/plans/2026-12-23-ci-shard-timings.md` at commit `6f1e7ee155`. Confirmed the refresh rule requires zero failures, includes the single-file replacement procedure, and splits the identified long sentences.
Limitations: Did not recheck unchanged workflow or package files; this was a delta-only review.
