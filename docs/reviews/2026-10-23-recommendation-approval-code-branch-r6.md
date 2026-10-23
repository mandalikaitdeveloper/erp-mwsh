# CODE review r6 — header drag, legend, PDF, gap (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `dbd834bc` (round 5: `015a51c7`). Round 6 runs past the cap of 3 by user decision. Diff: `/tmp/recommendation-approval/review-dbd834bc.diff`.

Verdict: REVISE
Summary: [Certain] Dua finding medium terbuka pada `dbd834bc`: benturan identitas segmen grup dan remount header saat reorder. Perubahan legend, kolom PDF, serta padding sesuai permintaan.

Findings:

- id: F1
  severity: medium
  rule: "-"
  path: apps/web/src/components/ui/table/data-table-grid.tsx:170
  evidence: Identitas drag memakai `header.column.id`, padahal beberapa segmen header dapat mewakili kolom grup sama. Pin `fix` dalam grup `wo=[qty,fix,state]`: segmen pinned dan center sama-sama ber-ID `wo`. Segmen center memasukkan `wo` ke `draggable`; baris 193 kemudian mengaktifkan drag segmen pinned juga. Framer `registerItem` menggabungkan kedua item karena nilainya sama. Kasus lain: saved order `[qty,code,fix,state]` menghasilkan items `[wo,code,wo]`. `byValue` pada `column-order.ts:13` menimpa segmen pertama; panjang hasil menjadi lima, sehingga guard baris 20 menolak reorder atas empat leaf. Urutan tersebut bisa dibuat melalui ColumnSettings. Tes baru hanya memasang pin pada kolom di luar grup.
  fix: Gunakan `header.id` sebagai identitas segmen secara konsisten pada items, draggable lookup, dan `Reorder.Item.value`. Pertahankan `parentId` sebagai batas grup. Tambahkan regresi partial pin serta grup terpecah oleh saved order.

- id: F2
  severity: medium
  rule: FT08
  path: apps/web/src/components/ui/table/data-table-grid.tsx:191
  evidence: Penggantian `flatMap` menjadi `map` masih mengembalikan `[<ColumnHeader key={header.id}>]`. Hasilnya array bertingkat dengan fragment luar tanpa key. React mencocokkan fragment berdasarkan posisi; key header hanya berlaku di dalam fragment tersebut. Swap `[a,b,c] → [b,a,c]` membongkar dan membuat ulang header `a` serta `b`, termasuk `Reorder.Item` dan MotionValue-nya. Gesture aktif kehilangan elemen visual semula setelah swap. Ini juga mengenai tabel tanpa grup. Tes UI baru memeriksa `cursor-grab`, tanpa memicu reorder atau memeriksa identitas DOM.
  fix: Kembalikan satu `<ColumnHeader>` langsung dari `map`, atau gunakan `flatMap`. Tambahkan regresi yang memicu onReorder dan memastikan node header tetap sama setelah swap.

Coverage:

- Membaca diff, seluruh enam file terkait, `data.tsx`, plan, rekaman r5, serta implementasi lokal TanStack, Framer, dan rekonsiliasi React.
- Helper: single-row swap, perpindahan grup, leaf dalam grup, penolakan lintas grup, hidden/pinned slots, `select`, dan ID bukan current leaves. Jalur normal sesuai; benturan identitas tercatat pada F1.
- Persistence: `updateColumnOrder`, `savedOrder`, `withSelectFirst`, dan projection tetap tersambung.
- Header: `rowSpan`/`spanned` setara; sudut memakai indeks cells yang dirender. Pin classes dan `stickyFirstColumn` dipertahankan. `enableReorder=false` menghasilkan plain `th`.
- Legend dihapus; PDF mengecualikan `recommendation_correction`; CSV mempertahankannya. Padding bawah nol berlaku sebelum dan sesudah breakpoint `md`.
- Assertion legend/PDF akan gagal pada kode lama. Tes helper mencakup transformasi dasar. Tes drag belum membuktikan callback, partial pin, atau kelangsungan gesture.

- Idempotency: n/a — tidak mengubah mutasi bisnis.
- Race conditions: n/a — tidak mengubah transaksi.
- N+1: not found — tidak menambah panggilan API.
- A01 Access control / API1 / API5 / API7: n/a — tidak mengubah akses, scope, atau URL tujuan.
- A02 Misconfiguration / API8: n/a — tanpa perubahan konfigurasi.
- A03 Supply chain: n/a — tanpa perubahan dependensi.
- A04 Cryptography: n/a — tanpa perubahan kriptografi.
- A05 Injection: not found — perubahan hanya memilih ID kolom; tanpa interpolasi HTML baru.
- A06 Insecure design / API6: n/a — tanpa perubahan alur bisnis sensitif.
- A07 Authentication / API2: n/a — autentikasi tetap.
- A08 Data integrity: n/a — tanpa perubahan data bisnis.
- A09 Logging and alerting: n/a — tanpa perubahan logging.
- A10 Exceptional conditions: not found — tanpa error internal baru yang ditampilkan.
- API3 Object properties: n/a — kontrak tetap.
- API4 Resource consumption: not found — tanpa request tambahan.
- API9 Inventory: n/a — endpoint tetap.
- API10 Third-party APIs: n/a — tanpa integrasi baru.

Limitations: Tidak menjalankan git, tes, gate, atau browser; tidak mengubah file. Finding berdasarkan penelusuran statis. Hasil pengujian berasal dari author. Binding commit mengikuti diff yang diberikan.
  Disposition F1: accepted. The drag identity is now the header id (unique per segment), in the items, the draggable lookup, and `Reorder.Item.value`. The group boundary of a leaf is its parent header segment (`parentSegment`), not the parent column id, so two segments of one split group never merge. Tests: `column-order.test.ts` "two segments of one split group are separate items"; `data-table-grid.test.tsx` "a partly pinned group: only the unpinned segment drags" (RED: the pinned segment was draggable).

  Disposition F2: accepted. The header row `map` returns one `<ColumnHeader key={header.id}>` per cell, no nested array, so a swap keeps the header nodes. Test: `data-table-grid-identity.test.tsx` "a column order swap keeps the same header DOM nodes" (RED: node replaced).

Author re-check: `test:ui` components/table + forecast/rm + outlet → 24 files, 143 pass; `test:logic` components/table → 24 pass; web tsc 0.
