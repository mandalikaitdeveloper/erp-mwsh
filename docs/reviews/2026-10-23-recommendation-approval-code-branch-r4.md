# CODE review r4 — grouped header pinning (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `95240438` (round 3: `954cf8bf`). Round 4 runs past the cap of 3 by user decision. Diff: `/tmp/recommendation-approval/review-95240438-fix.diff`.

Verdict: REVISE
Summary: [Certain] F1 ronde 3 belum tertutup sepenuhnya pada `95240438`. Semua leaf dipin satu sisi sudah benar; satu leaf dipin kanan masih menghasilkan grup campuran tanpa sticky.

Findings:
- id: F1
  severity: medium
  rule: "-"
  path: apps/web/src/components/ui/table/data-table-grid.tsx:26
  evidence: Pin hanya `work_order_review` ke kanan. Grup WO berada terakhir (`recommendation-columns.tsx:215`), sehingga leaf tengah dan kanan tetap bersebelahan. TanStack `core/headers.ts:291–294` menggabungkan urutan left/center/right; baris 548–553 menggabungkan header berdasarkan parent sama, tanpa memeriksa sisi pin. Akibatnya satu header mencakup ketiga leaf. `headerPin` mengembalikan `false` karena sisi bercampur; header grup bergeser saat leaf Status WO tetap sticky. Tes baru hanya memeriksa satu leaf dipin kiri dengan kolom tengah sebagai pemisah.
  fix: Pecah header berdasarkan sisi pin sebelum menentukan anchor. Gunakan header groups per sisi atau pemisahan setara. Tambahkan regresi satu leaf kanan yang bersebelahan dengan sibling tengah.

Coverage: Seluruh empat file fix dibaca, termasuk tes; juga `column-pinning.ts`, `data.tsx`, `column-pin-control.tsx`, outlet view, dan implementasi TanStack lokal.
- Semua kiri setelah kolom lain: anchor leaf pertama; offset mencakup kolom kiri sebelumnya.
- Semua kanan: anchor leaf terakhir; offset dihitung dari kanan.
- Satu leaf: split kiri yang diuji benar; kasus kanan bersebelahan gagal sebagaimana F1.
- Tanpa pin: grup tetap tanpa sticky.
- `rowSpan`: placeholder diganti leaf sebelum `headerPin`; pin leaf sendiri tetap dipakai.
- `stickyFirstColumn`: jalur lama tetap; outlet FG memakai `rowSpan` dan `left-0`.
- `select`: normalisasi tetap memasangnya pertama di kiri; offset nol, tanpa kontrol pin.
- Tabel tanpa grup: `headerPin` langsung mengembalikan pin leaf sendiri.
- Outlet: `enablePinning: false` tetap; tidak ada regresi baru teridentifikasi.
- Pengukuran: widths tetap berdasarkan `data-column-id`; offset hanya menjumlahkan ID leaf pinned. Lebar header grup tidak ikut dijumlahkan.
- Tes baru gagal tanpa fix secara inspeksi: anchor hilang, offset `120px` tidak terpasang, segmen tengah salah sticky. Assertion CSS offset memeriksa hasil; assertion anchor memeriksa penghubung internal. Cakupan belum menangkap F1 tersisa.

Limitations: Tanpa git, tes, gate, browser, atau perubahan file sesuai instruksi. Binding commit mengikuti diff yang diberikan. Hasil 139 UI pass, 18 logic pass, check/arch/tsc/security berasal dari author. Memory hanya membantu prosedur review.


  Disposition: accepted. Root cause: `table.getHeaderGroups()` builds one header row over the ordered leaves (left, center, right) and merges adjacent siblings with the same parent, so a group cell could span leaves of two pin sides. `data-table-grid.tsx` now builds each header row from `getLeftHeaderGroups()`, `getCenterHeaderGroups()`, and `getRightHeaderGroups()` at the same depth, so a group splits at every pin side. Test first: `data-table-grid.test.tsx` "a group whose last leaf is pinned right next to its center siblings splits by pin side" (RED: one merged cell; GREEN: center segment colspan 2 not sticky, right segment colspan 1 sticky right with anchor `state`). The all-pinned case (empty center) keeps both header rows and the rowSpan of ungrouped headers.

Author re-check: full `test:ui` → 158/159 files, 1150 pass, 1 fail `qc/handover/handover-receive-dialog.test.tsx` (pre-existing parallel-run flake, L027; untouched); `test:logic` components/table → 18 pass; `apps/web check` → 0 error, arch 9, tsc 0.
