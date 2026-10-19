# Code review FE r1 — QC incoming

- Reviewed commit: `a869471a` (diff `c2946324..a869471a -- apps/web`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Disposition: F1–F4 accepted. F3 is an additive shared-contract change: QC list response schemas in `@erp/shared` (stock neighbor pattern).

```text
Verdict: REVISE
Ringkasan: Review statis commit a869471a menemukan tiga temuan medium dan satu low. Transport, idempotency, invalidasi utama, permission, serta escaping print telah diperiksa.

Findings:
- id: F1
  severity: medium
  path: apps/web/src/features/qc/handover/components/handover-receive-dialog.tsx:37
  evidence: Konfirmasi `matches` hanya direset saat dialog dibuka. Setelah 409 memuat revision baru, checkbox tetap tercentang. Submit berikutnya memakai revision dan jumlah terbaru pada baris 49–57. Konfirmasi fisik revision lama dapat digunakan untuk menerima revision berbeda, bertentangan dengan QC-18.
  fix: Ikat konfirmasi fisik pada revision dan rincian barang yang diperiksa. Hapus konfirmasi jika revision, lot, tujuan, atau jumlah berubah. Tambahkan test perubahan revision setelah 409.

- id: F2
  severity: medium
  path: apps/web/src/features/qc/handover/components/handover-receive-dialog.tsx:33
  evidence: Hook selalu menerima `search: ""`. `use.handover.ts:42` hanya mengambil 100 akun pertama. Pencarian `SelectForm` menyaring opsi lokal (`components/ui/form/select.tsx:70`). Dengan 101 akun aktif, petugas di halaman berikutnya tidak dapat dipilih meskipun pengguna memiliki `user:read`. Penerimaan terblokir atau identitas penyerah menjadi keliru.
  fix: Hubungkan pencarian ke query pengguna dan sediakan pagination atau pemuatan lanjutan. Tambahkan test pemilihan petugas di luar 100 hasil pertama.

- id: F3
  severity: medium
  path: apps/web/src/features/qc/incoming/qc-response.ts:12
  evidence: `qcPageSchema` mendefinisikan response wire lokal melalui `z.object({ items, total, page, take, query })`. Ketiga service list QC menggunakannya. Ini melanggar F005 yang mewajibkan seluruh schema response berasal dari `@erp/shared`. Pembekuan ownership shared menjelaskan penundaan builder, tetapi tidak menghapus aturan tersebut.
  fix: Sediakan factory pagination kanonis di `@erp/shared`, lalu impor pada service QC. Koordinasikan perubahan kontrak dan pemeriksaan consumer yang terdampak.

- id: F4
  severity: low
  path: apps/web/src/features/qc/attachment/components/attachment-upload-dialog.tsx:63
  evidence: Callback sukses selalu memanggil `onOpenChange(false)`, sementara tombol Batal tetap aktif selama upload. Skenario: unggah file → tutup dialog → buka Hitung Kuantitas → upload selesai. Callback `close` pada Incoming menutup dialog Hitung Kuantitas yang sedang terbuka.
  fix: Batasi callback penutupan pada sesi dialog yang memulai request. Tambahkan test upload lambat setelah pengguna berpindah dialog.

Coverage: Dokumen wajib, spec QC-01–QC-25 sisi UI, kontrak QC §7–§13, serta plan Q13–Q16R dan perubahan R1/R2 yang tercatat. Seluruh file pada diff FE dibuka, termasuk enam route, sidebar, perubahan PO, service/query/hook/form/komponen QC, attachment, print, routeTree, dan test terkait. Pemeriksaan mencakup method/path/body/query, parsing shared, error mapping, retry key, 409, invalidasi QC/PO/stok RM, permission, noValidate, DS-N01–N04, serta lima posisi TTD. Test QC mengimpor modul produksi dan memeriksa perilaku; tidak ditemukan assertion yang hanya memeriksa typeof.

Limitations: Tidak menjalankan test, gate, browser, atau mutasi. Keyboard, responsive, pagination print, dan Network nyata belum diverifikasi. Hasil test builder dibaca sebagai evidence, bukan dijalankan ulang. Perubahan BE setelah versi pasangan worktree tetap berada pada review whole-branch.```
