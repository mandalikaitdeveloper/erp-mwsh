# CODE review r3 — grouped Work Order header (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `954cf8bf` (change after round 2: one "Work Order" group header). Diff: `/tmp/recommendation-approval/review-954cf8bf-fix.diff`.

Verdict: REVISE
Summary: [Certain] Pengelompokan header dan ID ekspor benar pada konfigurasi default. Ada satu regresi medium pada pinning leaf Work Order.

Findings:

- id: F1
  severity: medium
  rule: "-"
  path: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:215
  evidence: Grup baru `work_order` mewarisi hasil `getIsPinned()` dari leaf. `data-table-grid.tsx:184` memasang sticky berdasarkan hasil tersebut. Namun, `use-column-pinning.ts:64–73` menghitung offset hanya untuk ID leaf tersimpan. Skenario: ketiga leaf WO dipin kiri setelah `rm_name`; header grup memakai `left: 0px`, sedangkan leaf memakai offset setelah selection dan Material. Saat scroll horizontal, grup menimpa header kiri. Jika hanya satu leaf dipin, TanStack memecah grup; semua segmen tetap dianggap pinned karena memakai parent column yang sama.
  fix: Hitung sisi pin dan offset per segmen header dari leaf segmen tersebut. Tambahkan verifikasi preferensi tersimpan untuk sebagian dan seluruh leaf WO dipin.

Coverage: Seluruh tujuh file diff dibaca. Diperiksa `data-table-grid.tsx`, `data.tsx`, `column-settings.tsx`, helper pinning, implementasi TanStack lokal, `planning-report.ts`, dan `index.tsx`. Grup hanya memiliki metadata header; callback tint/strip tetap mencapai semua leaf. Persistensi tetap memakai ID leaf. Tes integrasi memeriksa colspan 3, rowspan 1/2, serta ekspor tanpa `work_order`; assertion header gagal tanpa perubahan. Kehilangan drag pada header diterima sebagai trade-off tercatat; reorder melalui pengaturan kolom tetap tersedia. Diff tidak menambah request, mutation, atau perubahan keamanan.

Limitations: Tanpa git, perubahan file, tes, gate, atau browser sesuai instruksi. Binding `954cf8bf` mengikuti diff yang diberikan. Bukti 113 pass dan gate berasal dari author. Regresi pinning disimpulkan melalui kode; tes baru belum mencakup skenario tersebut. Memory hanya membantu prosedur review.


  Disposition: accepted, fixed in the shared DataTable (user decision: keep pinning on the three Work Order columns). `data-table-grid.tsx` `headerPin` computes the pin side of a header cell from the leaves of its own segment: sticky only when every leaf of the segment is pinned on one side, with `data-pin-anchor` = the first leaf (left) or the last leaf (right). `use-column-pinning.ts` gives a cell with `data-pin-anchor` the offset of that leaf. A split group (one leaf pinned) keeps its center segment non-sticky. Tests first: `data-table-grid.test.tsx` "a pinned group header takes its side and offset anchor from the leaves of its own segment" (all left, all right, one leaf) and `use-column-pinning.test.ts` "a group header cell takes the offset of its anchor leaf" (both RED, then GREEN).

Author re-check: `test:ui` forecast/rm + components/table + outlet → 23 files, 139 pass; `test:logic` components/table → 18 pass; `apps/web check` → 0 error (1 pre-existing F003 warn), arch 9 pass, tsc 0; `check:security` PASS (43 files).
