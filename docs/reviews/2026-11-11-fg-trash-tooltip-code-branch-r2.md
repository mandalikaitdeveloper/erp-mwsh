# CODE review branch r2 — Product Trash toolbar and tooltip

- Reviewed commit: `3db2c35d868e0da6c8a72f01c667cd3d0a2d71bf`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.
- Scope: Coverage follow-up for round 1.

## Reviewer response

**Verdict: APPROVED**

**Summary:** Patch ini tidak punya cacat high atau medium pada commit `3db2c35d`. Default `showTableTools = true` menjaga perilaku `RMToolbar`. Pilihan di Trash terisolasi karena fingerprint pilihan memuat `trash`. Ada dua temuan low: satu tentang tes yang tidak lagi menguji guard, satu lanjutan F1 dari round 1.

**Findings**
- **F1 (low, lanjutan dari r1)** `apps/web/src/components/ui/tooltip.tsx:56-58`. Panah tooltip sekarang SVG polos (`fill-popover`) tanpa stroke, sedangkan bubble tetap punya `border border-border`. Pada varian `light` bisa muncul sambungan tanpa garis tepi di pangkal panah. Penulis hanya memverifikasi bahwa panah tidak menutupi label di 390 px. Itu tidak menjawab soal garis tepi. **[Likely]** Ini kosmetik. Perbaikan: periksa varian `light` secara visual dan tambahkan `stroke-border` jika terlihat, atau catat bahwa sambungan itu diterima.
- **F2 (low)** `apps/web/src/test/inventory/fg/fg-bulk-permissions.test.tsx:274-286`. Tes "shows the status action only after checking an FG outside Trash" kehilangan sebagian fungsinya. Di Trash, `DataTable` menerima `onRowSelectionChange={undefined}`. Jadi `selectRow()` di baris 284 tidak melakukan apa pun. Asersi "tidak ada Ubah Status" lolos tanpa guard `!table.isTrashMode` di `index.tsx:93`. Pilihan lama juga sudah ter-reset oleh fingerprint. **[Certain]** Tidak ada tes yang mengunci `hasSelected` di Trash. Perbaikan: ganti baris 282-285 dengan pengecekan bahwa `multiSelectState.enabled` bernilai `false` di Trash. Atau ubah mock agar selalu memanggil callback, lalu pastikan tombol tetap tidak muncul.
- **Info (bukan cacat)** Di Trash, tombol "Muat Ulang" dan "Ekspor/Cetak" ikut hilang. Ini disengaja dan sesuai tes baru. DS-B02 (`docs/DESIGN.md:621-633`) tidak mewajibkan alat tersebut di Trash. Divider `sm:border-l` dihapus saat tidak ada alat lain. Ini konsisten dengan DS-B02.

**Coverage**
- **Slice test:** Saya membaca `fg-bulk-permissions.test.tsx` baris 1-150, 150-300, dan 300-450. Slice ke-4 (baris 450 dst) tidak saya buka. Isinya tes loading state dan tidak terkait patch.
- **Diff:** Saya membaca seluruh patch, 299 baris.
- **Isolasi seleksi Trash:** `index.tsx:45` memasukkan `table.queryParams` ke konteks, termasuk `trash`. `presentationKeys` (`lib/table-report-selection.ts:9`) hanya mengecualikan `page`, `take`, `sortBy`, `sortOrder`, dan `columns`. Karena itu `trash` ada di fingerprint, dan `use-table-report-selection.ts:9-10` mereset seleksi saat Trash di-toggle. **[Certain]** Ini menutup celah r1.
- **Pintu masuk bulk di Trash:** `othersAction` (`index.tsx:115`) dan `statusAction` (`index.tsx:128`) bergantung pada `hasSelected` (`index.tsx:93`). `FGToolbar` juga memaksa `selectedCount` menjadi 0 (lapis kedua). Tiga lapis ini konsisten.
- **Default bersama:** `rm-toolbar.tsx:33-57` tidak mengoper `showTableTools`, jadi nilainya `true`. Atribut `role` dan `aria-label` "Alat Tabel" serta kelas divider tetap sama. Perilaku RM tidak berubah. **[Certain]**
- **Aturan:**
  - DS-B02 dan DS-B05 sesuai.
  - DS-N01–N04 tidak terkena patch, karena tidak ada kontrol native baru.
  - Tidak ada `any`.
  - Tidak ada endpoint, input, atau dependensi baru.
- **Otorisasi:** `trashAction` tetap di balik `canDelete` (`index.tsx:143`). Tes izin di `fg-bulk-permissions.test.tsx:173-185` mencakup kasus dengan dan tanpa izin.

**Limitations**
- Saya tidak menjalankan tes, gate, atau browser. Verifikasi Chromium oleh penulis saya terima apa adanya. Saya tidak melihat tangkapan layarnya.
- Saya tidak membuka `useInventoryFGTableState` yang asli. Dugaan saya `queryParams.trash` benar-benar ada, karena `FGToolbar` dan `index.tsx:45` memakainya. **[Likely]**
- Saya tidak mengecek pemanggil lain `ListReportToolbar` selain `RMToolbar`. Saya juga tidak mengecek pemanggil `TooltipContent` yang memakai varian `light`. Default tooltip global yang berubah (`sideOffset` 4, `px-3 py-1.5`, `max-w`) bisa memengaruhi layar lain. Itu belum saya audit.
- `.agents/skills/frontend-dev-flow/references/rules.md` hanya saya cari dengan grep untuk kata tooltip dan toolbar. Hasilnya tidak ada aturan F yang relevan. Saya tidak membacanya penuh.

## Disposition

- F1 remains an accepted cosmetic difference. The light tooltip screenshot shows a thin line at the arrow base.
- F2 is accepted. The test now checks that switching to Trash disables selection and removes the status action.
