# CODE review — qc sampling standard — QA fix round 2 (Q16, Q17) — round 1

- Stage: CODE (`git diff cfc484eab..50ed20d36`; QA commit `3d8037238` in between changes only QA records), two slices
- Reviewed commit: 50ed20d36 (branch feature/qc-aql-engine)
- Reviewer: codex:gpt-6-luna (effort medium), `codex exec -s read-only ... </dev/null` (L499), one new session per slice
- Builder: claude:opus (session of Mikael)
- Result: both slices APPROVED, no finding

The replies follow verbatim.

## Slice 1

Files: `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts`, `sampling-standard.schema.test.ts`

Verdict: **APPROVED**

Summary: **[Certain]** `QueryQCSamplingStandardDeleteSchema` now rejects unknown query keys. The web `remove` client passes the typed query directly, and `apiFetch` serializes only its provided entries; it adds no query key.

Findings: None.

Coverage: Reviewed the requested schema and test at HEAD, the service’s `remove` function, `apiFetch` query construction, and the applicable backend and frontend rules. No files changed; no tests or gates run.

Limitations: `bun run team:whoami` could not verify team mode because `origin/staging` was unreachable. This did not prevent the read-only review of the requested commit, `50ed20d36`.

## Slice 2

Files: `apps/api/src/test/qc/sampling-standard/sampling-standard.routes.test.ts`, `docs/plans/2026-12-04-qc-sampling-standard.md`, `docs/modules/qc/sampling-standard/README.md`

Verdict: APPROVED

Summary: [Certain] Perubahan T53.2 menolak kunci query DELETE yang tidak dikenal dengan 422 dan membuktikan data tetap utuh. N6 diperbarui, sementara catatan README historis ditandai sebagai superseded sesuai Q16.

Findings: None.

Coverage: T53.2 dan konteks rute, skema DELETE `z.strictObject`, helper `samplingState` yang mencakup tabel event, baris N6/T53/T54, serta catatan README terkait Q16. Saya tidak menjalankan tes atau gate.

Limitations: `team:whoami` gagal karena `origin/staging` tidak terjangkau. Review ini terbatas pada slice 2 dan tidak memverifikasi hasil eksekusi tes atau gate.
