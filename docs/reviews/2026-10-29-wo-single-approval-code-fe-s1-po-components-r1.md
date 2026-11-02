# CODE review fe r1 — wo-single-approval, slice s1-po-components

Reviewed commit: 901e89ff (worktree ERP-FLAMBOYAN-wosa-fe) · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Review `901e89ff`, slice `s1-po-components`: tiga temuan medium dan dua low. Pilihan biaya, CTA penerbitan, dan pemulihan error kelengkapan perlu diperbaiki.

Findings:

- id: F1
  severity: medium
  rule: FF01, FF06; T13
  path: apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx:33
  evidence: "`defaultCharge()` membuat `category_slug: \"\"`, tetapi editor hanya menyediakan label, tipe, dan nilai. Tidak ada pemilih kategori. Menambah ongkir atau PPN lalu menyimpan gagal karena kategori wajib. Error kategori juga tidak dirender. Kekurangan sudah ada pada base, tetapi tetap menghalangi alur kelengkapan baru."
  fix: Gunakan `PoChargeCategorySelect` dan picker yang dipakai amend. Simpan treatment kategori, rekonsiliasi switch saat kategori berubah, dan tampilkan error kategori.

- id: F2
  severity: medium
  rule: FS01; BR9, AC21
  path: apps/web/src/features/purchase/po/components/po-detail-actions.tsx:80
  evidence: "`showDraftOrder = isDraft && canOrder`; label baris 100 selalu \"Ajukan Persetujuan\". Saat flag off, detail tetap menawarkan approval. Pengguna tanpa `publish` juga tetap melihat CTA tersebut; penolakan UX baru muncul setelah dialog dibuka."
  fix: Teruskan flag dan izin publish ke aksi detail. Saat flag off, tampilkan `Terbitkan PO` hanya dengan `order` dan `publish`. Tampilkan catatan akses pada detail bila izin kurang.

- id: F3
  severity: medium
  rule: FF06, FD05; AC35
  path: apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx:59
  evidence: "`PO_INCOMPLETE` hanya memanggil `setServerMissing(keys)`. Error tidak diteruskan ke editor atau memuat ulang detail. Contoh: qty 70 awalnya sama dengan WO terbuka 70; PO lain melepas reservasi 30. Submit mengembalikan alasan wajib. Editor masih membaca `wo_open_qty=70`, sehingga field alasan tetap tersembunyi pada `po-line-editor.tsx:331`. Handler editor baris 251 hanya menangkap error penyimpanan draft."
  fix: Muat ulang detail saat menerima `PO_INCOMPLETE`, lalu teruskan missing keys ke editor berdasarkan slug. Pastikan error alasan dapat menampilkan field meskipun hint lokal masih menyatakan lengkap. Tambahkan tes alur submit gagal → buka editor → perbaiki.

- id: F4
  severity: low
  rule: FF06
  path: apps/web/src/features/purchase/po/components/form/po-editor.tsx:279
  evidence: "`if (formPath)` membuang key yang gagal dipetakan tanpa pesan pengganti. `destination_warehouse` dipetakan menjadi `destination_warehouse_slug`, tetapi scalar allowlist pada `po-form-path.ts:5` tidak memuatnya. Gudang yang sudah masuk trash tidak mendapat error field. Key `vat` dan `charges` juga dibuang."
  fix: Tambahkan path gudang ke allowlist. Tampilkan pesan form atau bagian terkait untuk key tanpa field, termasuk key yang belum dikenal.

- id: F5
  severity: low
  rule: FT06
  path: apps/web/src/features/purchase/po/components/charge-flag-switches.tsx:9
  evidence: Komponen baru mendeklarasikan props sebagai object type inline. FT06 mewajibkan named Props type atau interface.
  fix: Deklarasikan `PoChargeFlagSwitchesProps`, lalu gunakan pada parameter komponen.

Coverage: Seluruh 19 file target dibaca penuh: `actions/{amend-charges,amend-drawer,amend-form,approve-dialog,submit-dialog}`, `charge-flag-switches`, `form/{po-charges-editor,po-editor-defaults,po-editor,po-form-payload,po-line-editor,po-line-reason,po.form.schema}`, `po-detail-actions`, `po-detail`, `po-lines-table`, `po-print`, `po-timeline`, dan `po-amend-payload`. Diff tersimpan, AGENTS.md, CLAUDE.md, product context, lima module docs, plan, DESIGN, testing policy, tiga checklist, dan security evidence dibaca. Konteks tambahan: hooks, queries, services terkait, permission mapping, shared schemas terkait, caller detail, serta tes switch, submit, editor, alasan, defaults, dan amend flags.

Idempotency: key dikirim kedua dialog; reuse/reset ditelusuri statis. Race conditions: perubahan reservasi diperiksa pada F3. N+1: tidak ditemukan panggilan per baris baru dalam slice. A01/API1/API5/API7: F2 pada gating UX; otorisasi server belum diverifikasi. A02/API8, A03, A04, A07/API2: tidak ada perubahan konfigurasi, dependency, kriptografi, atau autentikasi dalam slice. A05: alasan print di-escape; teks React aman. A06/API6 dan A08: payload serta batas amend diperiksa statis. A09: tidak ada logging baru. A10: F3–F4. API3: tidak ditemukan authority field baru. API4, API9, API10: endpoint, inventory API, dan konsumsi pihak ketiga di luar slice.

Limitations: Tidak menjalankan git, tes, gate, atau browser; tidak mengubah file. Binding commit mengikuti diff yang diberikan. Backend baru belum tergabung; pemeriksaan route harus diulang setelah integrasi. Review lengkap slice s2/s3 tidak termasuk verdict ini. `RTK.md` tidak ditemukan.


## Dispositions

All findings checked against the code; all accepted. Fix dispatch to the fe owner (`claude:sonnet`).
- F1: confirmed pre-existing (base `po-editor-defaults.ts:16` sets `category_slug: ""` and the draft editor has no picker; `po-charge-category-select.tsx` exists and amend uses it). Accepted in scope: the gate makes the charge choice mandatory, so a draft charge must be savable.
