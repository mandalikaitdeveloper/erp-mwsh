# CODE review r4 — warehouse ux-flow slice 2, track fe, slice fe-3b (delta)

- Reviewed commit: 4055a7fa4 (delta `git diff cd7b222b0..4055a7fa4`)
- Reviewer: codex:gpt-6-luna, effort medium, cli row `codex exec -s read-only`; exit 0; review worktree clean after
- Round: fe-3b r3 (delta); previous `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r3.md`

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Perubahan route sekarang mendorong entri riwayat, dan tes kedua mencoba memeriksa perilaku Back serta parameter stok. Namun, prop mock yang dibagikan tidak direset antar tes, sehingga tes kedua dapat memakai callback dari router tes pertama dan tidak membuktikan perilaku router yang sedang diuji.

Findings:
- id: F1
  severity: medium
  rule: FD04
  path: apps/web/src/test/warehouse/warehouse-detail-route.test.ts:16
  evidence: `captured.props` tetap menyimpan prop dari tes sebelumnya. Pada tes Back, `renderDetailAt` dapat langsung lolos dari `waitFor` memakai callback lama; pemanggilan itu menavigasi router tes sebelumnya, bukan router lokal. Karena itu tes tidak andal membuktikan Back memulihkan URL sebelumnya.
  fix: Reset `captured.props` sebelum setiap render atau tes, lalu pastikan callback berasal dari render router yang sedang diuji.

Coverage: [Certain] Memeriksa delta pada route dan tes, serta disposisi F2 ronde sebelumnya. Perubahan menghapus `replace: true`; tes memeriksa `opname_page`, parameter stok, dan pemulihan melalui Back.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku runtime di browser.
## Dispositions

- F2 of r2: the route now pushes (the reviewer confirms).
- F1 (medium, test proof): **accepted**. Shared `captured.props` can carry a callback of the previous router. Fix dispatch: reset per test and wait for the props of the router under test.
