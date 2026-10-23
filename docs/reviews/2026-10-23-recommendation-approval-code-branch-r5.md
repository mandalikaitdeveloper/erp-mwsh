# CODE review r5 — grouped header pinning (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `015a51c7` (round 4: `95240438`). Round 5 runs past the cap of 3 by user decision. Diffs: `/tmp/recommendation-approval/review-015a51c7-pin.diff`, `/tmp/recommendation-approval/review-954cf8bf-fix.diff`.

Verdict: APPROVED
Summary: [Certain] F1 ronde 3 dan ronde 4 tertutup pada `015a51c7`. Pemisahan header per sisi mencegah grup campuran; anchor leaf memberi offset yang sesuai. Tidak ditemukan finding baru dalam scope.

Findings:
- Tidak ada.

Coverage:
- Membaca kedua rekaman beserta dispositions, kedua diff, lima file implementasi, kedua file tes, serta TanStack lokal.
- `data-table-grid.tsx:140–145` merakit setiap baris dalam urutan left → center → right. `headerPin` pada baris 22–27 menentukan sisi dan anchor dari leaf segmen.
- Semua leaf grup kiri setelah kolom pinned lain: anchor leaf pertama; offset menjumlahkan lebar kolom sebelumnya (`column-pinning.ts:24–35`, `use-column-pinning.ts:64–69`).
- Semua leaf grup kanan: anchor leaf terakhir; offset dihitung dari kanan.
- Satu leaf kiri dengan kolom center sebagai pemisah: segmen kiri sticky; segmen center tanpa sticky.
- Leaf terakhir kanan bersebelahan dengan sibling center: terpisah menjadi colspan 2/1. Segmen kanan memakai anchor `state`.
- Leaf pertama kiri bersebelahan dengan sibling center: panggilan header groups terpisah tetap memutus grup pada batas sisi.
- Tanpa leaf pinned: satu grup center tanpa sticky horizontal.
- Semua kolom pinned, center kosong: kedalaman tetap sama. TanStack memakai `allColumns` untuk `maxDepth` dan tetap membuat baris kosong (`headers.js:147–229`).
- Placeholder → leaf, `rowSpan`, dan `spanned` tetap mempertahankan header ungrouped tanpa duplikasi. Header grup membawa side family dalam ID; ID leaf unik lintas sisi.
- `rounded-tl` / `rounded-tr` memakai indeks gabungan, sehingga batas sisi tidak mendapat sudut tambahan. Jalur `stickyFirstColumn` tetap; `select` tetap pertama kiri, offset nol, tanpa kontrol pin.
- `canDrag` tetap hanya aktif untuk satu baris header. Tabel tanpa grup mempertahankan urutan lama left → center → right.
- Outlet view: `enablePinning: false`, header FG rowspan 2, sticky FG, dan footer tetap sesuai.
- Tes regresi kanan (`data-table-grid.test.tsx:86–109`) memeriksa jumlah segmen, colspan, sisi, anchor, dan center tanpa sticky. Tanpa pemisahan sisi, assertion dua segmen gagal.
- Tes offset (`use-column-pinning.test.ts:70–80`) memeriksa hasil CSS `120px`. Tanpa pembacaan anchor, assertion gagal. Tes lain mencakup preferensi tersimpan, semua kiri/kanan, sebagian kiri, serta empty center.

Limitations: Tanpa git, perubahan file, tes, gate, atau browser sesuai instruksi. Binding commit mengikuti diff yang diberikan. Kasus leaf pertama kiri bersebelahan diperiksa statis; belum memiliki tes khusus. Bukti UI 1150 pass dengan satu flake L027, logic 18 pass, check/arch/tsc, dan security PASS berasal dari author. Memory hanya membantu prosedur review.

