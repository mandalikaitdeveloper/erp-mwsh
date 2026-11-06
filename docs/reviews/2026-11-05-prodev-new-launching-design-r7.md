# DESIGN review r7 (scope: change-only) — Prodev New Launching

- scope: change-only (user change request after r6 approval: 4-step modal, role suggestion,
  Prodev-owned BOM, horizon confirmed)
- Reviewed commit: bbc95c4b (diff 44ae65a2..bbc95c4b -- docs/modules/prodev)
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Empat permintaan pengguna sudah tercakup secara umum, termasuk horizon sejak bulan launch dan satu request penyimpanan. Masih ada tiga masalah medium pada akses lookup RM, batas pembacaan BOM referensi, dan aturan pengisian BOM saat edit.

Findings:
- id: F1
  severity: medium
  rule: S01, FS01
  path: docs/modules/prodev/ui.md:55
  evidence: Step 3 menyediakan combobox RM dan “Tambah RM”, tetapi api.md tidak menetapkan endpoint lookup RM untuk `prodev:manage`. Lookup Recipe yang tersedia memerlukan `forecast:recipe:write` (`apps/api/src/modules/application/forecast/recipe/recipe.route.ts:35–38`). Pengguna dengan permission Prodev saja belum memiliki jalur lookup yang ditetapkan.
  fix: Tetapkan lookup RM dengan permission `prodev:manage`, filter RM valid, pencarian, dan pagination. Catat endpoint serta permission dalam api.md.

- id: F2
  severity: medium
  rule: S22, D10
  path: docs/modules/prodev/api.md:19
  evidence: Endpoint baru mengembalikan seluruh anggota grup beserta BOM tanpa batas atau pagination. Grup referensi tidak dibatasi jumlah anggotanya (`packages/shared/src/forecast/settings/group.schema.ts:55`). Recipe juga tidak membatasi jumlah item (`packages/shared/src/forecast/recipe/recipe.schema.ts:17–18`). Batas 20 anggota dan 200 item pada penyimpanan Prodev tidak membatasi pembacaan ini.
  fix: Tetapkan batas pembacaan anggota dan BOM. Gunakan pagination atau batch FG terpilih, serta perilaku eksplisit untuk BOM referensi melebihi 200 item. Jangan memotong BOM secara diam-diam.

- id: F3
  severity: medium
  rule: BR15, AC18
  path: docs/modules/prodev/README.md:159
  evidence: AC18 menetapkan BOM disalin “when step 3 opens”, tanpa pengecualian. Namun ui.md:33–34 menetapkan edit memakai nilai tersimpan dan membuka langsung step 3. Skenario: pengguna menyimpan quantity 2, sementara referensi quantity 1; kedua ketentuan menghasilkan nilai awal edit yang berbeda.
  fix: Batasi penyalinan otomatis pada anggota baru atau inisialisasi yang ditentukan. Pertahankan BOM tersimpan saat edit dan navigasi kembali. Tetapkan perilaku perubahan referensi dan tombol “Salin ulang”, termasuk perlindungan perubahan pengguna.

- id: F4
  severity: low
  rule: S01
  path: docs/modules/prodev/api.md:18
  evidence: Baris `/reference-groups` berhenti setelah kolom Purpose. Perubahan menghapus permission `prodev:manage`, success `200`, errors `401, 403`, dan status `planned` dari kontrak sebelumnya.
  fix: Pulihkan seluruh kolom endpoint tersebut.

- id: F5
  severity: low
  rule: FU08
  path: docs/modules/prodev/ui.md:55
  evidence: Label baru “Size calc” merupakan teks UI berbahasa Inggris. Aturan frontend mewajibkan teks pengguna dalam bahasa Indonesia.
  fix: Gunakan label Indonesia, misalnya “Hitung berdasarkan ukuran”.

- id: F6
  severity: low
  rule: BR1, AC17
  path: docs/modules/prodev/README.md:158
  evidence: AC17 hanya memberikan kode FG, kategori atomizer, dan status. Pencocokan memakai nama FG, bukan kode (`settings.bootstrap.engine.ts:77–83`, serta pemanggilan dengan `item.fg_name`). Tanpa nama FG, hasil ketiga FG terpilih belum dapat ditentukan.
  fix: Tambahkan `fg_name` setiap FG dan hasil normalisasinya ke prasyarat AC17.

Coverage: Seluruh diff 313 baris dibaca dalam potongan maksimal 150 baris. Kelima dokumen modul diperiksa terhadap empat permintaan pengguna dan persetujuan r6. Penelusuran penulis BOM mencakup Recipe upsert/delete, import bulk/worker, dan FG builder. Builder membuat FG baru; tidak ditemukan jalur tambahan yang dapat menulis BOM anggota OPEN. BR19 sudah mencakup pemeriksaan membership setelah lock FG untuk Recipe dan import. Pemindahan helper murni sesuai A02/A08; lokasi stepper bersama sesuai arah DS-N04.

- Idempotency: not found — perubahan BOM memakai transaksi dan version edit; tidak menambah efek stok atau uang.
- Race conditions: not found — protokol lock FG bersama diperiksa pada desain dan penulis BOM terkait.
- N+1: not found — desain menyediakan pembacaan BOM per grup; implementasi belum tersedia.
- A01 Access control / API1 / API5 / API7: found — F1, F4; tenant n/a.
- A02 Misconfiguration / API8: not found — batas body 512 KiB ditetapkan untuk create/edit.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi.
- A05 Injection: n/a — diff tidak menambah SQL atau rendering HTML.
- A06 Insecure design / API6: found — F3.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F3; kepemilikan BOM dan penolakan Recipe sudah ditetapkan.
- A09 Logging and alerting: not found — flow create/edit tetap mencantumkan activity log.
- A10 Exceptional conditions: not found — pemetaan 400/409/413/422 diperiksa.
- API3 Object properties: not found — aturan item mengikuti shared schema; actor tetap dari server.
- API4 Resource consumption: found — F2; batas body dan item penyimpanan sudah ditetapkan.
- API9 Inventory: found — F4, kelengkapan inventaris endpoint.
- API10 Third-party APIs: n/a — tidak ada integrasi baru.

Limitations: Review DESIGN terbatas pada perubahan `44ae65a2..bbc95c4b`; teks lain diperiksa hanya sebagai konteks konflik. Implementasi dan perilaku runtime belum diverifikasi. Tidak ada file diubah; tes dan gate tidak dijalankan.
## Dispositions (author)

- F1 — accepted. New `GET /rm-options` for `prodev:manage`, paged, valid RM only (`api.md`).
- F2 — accepted. Reference members are paged (`/reference-groups/:id/members`); the BOM is read
  per reference FG (`/reference-fg/:fg_slug/bom`), 400 with the line count over 200 lines; nothing
  is cut (BR15).
- F3 — accepted. The copy runs only for an empty BOM in the form; edit and "Kembali" keep saved
  lines; re-copy and a changed reference ask a `ConfirmDialog` (BR15, AC18, `ui.md`).
- F4 — accepted. The `/reference-groups` row has every column again.
- F5 — accepted. Label "Hitung per ukuran".
- F6 — accepted. AC17 names each FG and its normalized name.
