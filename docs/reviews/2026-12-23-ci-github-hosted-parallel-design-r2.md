# DESIGN review r2 — CI on GitHub-hosted runners in parallel shards

Reviewed commit: `c4c6b6b6db` (delta `8d7bc7acb2..c4c6b6b6db`)
Reviewer: Codex CLI through Orca workers, model gpt-6-luna, effort high, the round 1 sessions
Result: APPROVED (C1, C2)

### Slice C1, round 2 (ctx_d4f64924e572) — delta 8d7bc7acb2..c4c6b6b6db

Verdict: APPROVED
Summary: [Certain] Delta workflow benar: Prisma generate dilewati hanya untuk leg `@erp/shared`, sedangkan leg API/web dan setiap shard backend tetap memiliki generate yang diperlukan.

Findings: none

Coverage: Delta `sop-gate.yml` pada commit `c4c6b6b6db`, kondisi generate pada job `sop-gate`, seluruh job `backend-integration` termasuk `test:setup`, dan perubahan Rules pada `docs/testing/ci.md`.
Limitations: Tidak menjalankan test atau gate sesuai instruksi review.

### Slice C2, round 2 (ctx_992e141609d2)

Verdict: APPROVED
Summary: The round 2 delta fixes C2-F1 for the shared SOP gate leg while preserving Prisma generation where API typechecking or build dependencies need it. The new CI rule matches the stated runner decision.

Findings: none

Coverage: Round 2 delta in `.github/workflows/sop-gate.yml` and `docs/testing/ci.md`; Prisma step condition and parity step in the workflow; new runner rule and updated `sop-gate` job row in the documentation.
Limitations: I did not run workflow validation or tests; this was a read-only delta review.
