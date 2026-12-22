# CODE review of the receive form layout and the Q1 test fix, round 1

- Reviewed commit: `f24795b17` (delta `1f6cf46fd..f24795b17`)
- Reviewer: codex (Codex CLI 0.179.0, `codex exec -s read-only`, detached review worktree), model `gpt-6.3-astra`, effort high (user, 2026-12-22)
- Builder: AGY CLI (`4f2efe364`, layout); Claude Code (claude-opus-5-6) (`b774150bb`, `f24795b17`)
- Review worktree `git status --short`: empty after the run

## Reply

Verdict: REVISE
Summary: [Certain] Pengecualian tata letak DS-L07 dan DS-O01 sudah tercatat dalam kedua dokumen. Namun, grid masih berisiko meluap pada layar kecil dan pada 768 px dengan satuan panjang. Komponen bersama juga mengubah tampilan `Ubah Terima Fisik`, di luar cakupan rencana.

Findings:
- id: F1
  severity: medium
  rule: FU03, DS-L02
  path: apps/web/src/features/qc/incoming/components/receive-item.tsx:114–126
  evidence: [Certain] Pada layar 360 px, lebar baris tersedia 252 px. Setiap kolom mendapat 121 px setelah gap 10 px. Dengan dua baris box, `= 100.000 Pcs` membutuhkan sekitar 95,5 px, tombol hapus 44 px, dan gap 4 px. Totalnya 143,5 px. `whitespace-nowrap` dan `justify-end` membuat total melampaui batas kiri kolom sebesar 22,5 px. Label `Tidak ada batch` beserta checkbox membutuhkan sekitar 123 px. Kedua kelompok bertabrakan.
  fix: Izinkan total membungkus atau pindahkan kelompok total dan hapus ke baris penuh ketika ruang tidak cukup. Pertahankan ukuran tombol dan urutan fokus.

- id: F2
  severity: medium
  rule: FU03, DS-L02
  path: apps/web/src/features/qc/incoming/components/receive-item.tsx:114–126
  evidence: [Certain] Pada 768 px, lebar baris tersedia 692 px. Dua kolom tetap memakai 216 px, empat gap 40 px, dan kelompok checkbox sekitar 123 px. Dengan `= 10.000 Meter Persegi` dan tombol hapus, kolom terakhir membutuhkan sekitar 195 px. Kolom batch tersisa 118 px. Badge `Tanpa batch supplier` membutuhkan sekitar 148 px dan memakai `whitespace-nowrap shrink-0` di `apps/web/src/components/ui/badge.tsx:8`. Badge melampaui kolomnya sekitar 30 px. Nama satuan tersebut valid menurut `packages/shared/src/master/unit/unit.schema.ts:31`.
  fix: Sediakan lebar minimum yang cukup untuk batch. Izinkan total atau badge membungkus jika diperlukan. Gunakan susunan alternatif ketika lima kolom tidak muat.

- id: F3
  severity: medium
  rule: -
  path: apps/web/src/features/qc/incoming/components/internal-batch-number.tsx:22–26,51–59
  evidence: [Certain] Rencana `docs/plans/2026-12-22-qc-receive-form-layout.md:10` mengecualikan perubahan `Ubah Terima Fisik`. Dialog tersebut memakai `InternalBatchNumber` dan `InternalBatchText` di `incoming-batch-dialog.tsx:309,338`. Perubahan bersama membatasi lebar input menjadi 320 px, memindahkan petunjuk ke samping, serta mengubah padding dan tinggi teks pada kedua dialog.
  fix: Terapkan tata letak ringkas hanya pada pemanggil `Terima Fisik`. Pertahankan tampilan sebelumnya untuk pemanggil `Ubah Terima Fisik`.

- id: F4
  severity: low
  rule: FQ02, FU05
  path: apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx:1505–1518
  evidence: [Certain] Tes baru memeriksa kelas grid dan urutan empat kontrol. Input `Batch supplier` pada baris tanpa tanda tidak masuk dalam `order`. Memindahkan input tersebut setelah checkbox tetap meluluskan pemeriksaan urutan. Tes juga tidak membuktikan bahwa batch memakai dua kolom pada layar kecil.
  fix: Masukkan textbox batch dalam pemeriksaan urutan untuk baris pertama. Periksa susunan responsif melalui bukti visual setelah mendapat izin.

- id: F5
  severity: low
  rule: docs/conventions/testing-policy.md §UI verification
  path: docs/plans/2026-12-22-qc-receive-form-layout.md:25,45–47,62
  evidence: [Certain] T1 meminta verifikasi visual desktop dan mobile. Ledger mencatat hasil tes dan pemeriksaan statis. Record menyatakan pemeriksaan browser dilewati. Tidak ada bukti visual untuk tata letak baru dalam materi yang diberikan.
  fix: Catat verifikasi visual sebagai pekerjaan tertunda. Setelah mendapat izin, sertakan bukti baris bertanda dan tanpa tanda dengan tombol hapus serta total panjang.

Coverage: [Certain] Saya memeriksa diff `1f6cf46fd..f24795b1788ff867f03a775f6f866698974785b3`, rencana Fast, ledger perubahan sebelumnya, dan laporan keamanan FE. Saya membaca ketiga komponen secara lengkap, tes UI yang berubah beserta tetangganya, serta seluruh tes migrasi.

Saya memeriksa `AGENTS.md`, `CLAUDE.md`, konteks produk, katalog FE, aturan T01–T13, kebijakan pengujian, checklist review FE dan keamanan, serta temuan sebelumnya F10 dan F5.

**Perhitungan lebar**

Asumsi menggunakan root 16 px, metrik Poppins dari paket lokal versi 5.3.0, dan tanpa pengurangan scrollbar. Padding dan border dialog memakai 50 px. Fieldset item memakai 26 px.

| Viewport | Dialog | Baris tersedia | Susunan | Hasil untuk `500 Pcs` dengan hapus |
|---|---:|---:|---|---|
| 640 px | 640 px | 564 px | 2 × 277 px | Muat |
| 768 px | 768 px | 692 px | 5 kolom, batch sekitar 181 px | Muat |
| 1024 px | 896 px | 820 px | 5 kolom, batch sekitar 309 px | Muat |

Pada 768 px, contoh satuan panjang di F2 melampaui kolom batch. Pada 1024 px, contoh yang sama menyisakan sekitar 246 px untuk batch.

**Dokumentasi dan perilaku**

- `ui.md:105–134,338–346` dan `DESIGN.md:912–913` mencatat pengecualian, breakpoint, alasan, serta persetujuan pengguna. Pengecualian DS-F04 sudah tercatat sebelumnya.
- Label, `aria-label`, hubungan checkbox dengan label, urutan DOM aktual, dan mekanisme pengembalian fokus tetap tersedia.
- Tombol hapus menjadi 44 px di bawah 640 px dan tetap 32 px mulai 640 px. Target umum 44 px pada `DESIGN.md:824–835` belum menjadi aturan wajib.
- Perubahan SQLSTATE di `shipment-arrival.migration.test.ts:12–13,263–268` tetap memeriksa nama constraint secara tepat. Regex hanya menerima `23001` atau `23503`. Perubahan konsisten dengan L358 dan pola tes migrasi lain. Saya tidak menemukan pelanggaran T05.
- Tidak ada perubahan pada validasi, perhitungan kuantitas, pengelompokan batch, payload, atau penanganan penolakan server dalam diff.

### Coverage (owasp.md)
- Idempotency: not found — `useCommandOutcome`, kunci percobaan, penguncian form, dan pengiriman ulang dengan payload identik tetap dipertahankan.
- Race conditions: not found — pemeriksaan versi, konfirmasi 110%, `STALE_VERSION`, dan pemulihan fokus tidak berubah.
- N+1: not found — tidak ada panggilan HTTP atau query baru dalam perulangan item dan box. Pemeriksaan dilakukan secara statis.
- A01 Access control / API1 / API5 / API7: not found — guard halaman, sidebar, izin penerimaan, `requirePerm`, dan pemeriksaan kategori tetap tersedia. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi, CORS, header, dan batas request tidak berubah.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — token, cookie, dan pengelolaan rahasia tidak berubah.
- A05 Injection: not found — nilai batch dan nama gudang tetap dirender sebagai teks React. Tidak ada jalur HTML atau SQL produksi baru.
- A06 Insecure design / API6: not found — perubahan hanya menyentuh presentasi total. Otoritas penyimpanan tidak berubah.
- A07 Authentication / API2: n/a — autentikasi dan refresh tidak berubah.
- A08 Data integrity: not found — pemetaan request, validasi, dan constraint migrasi tetap diperiksa.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found — pesan kesalahan, penolakan nomor batch, dan kondisi hasil simpan belum pasti tetap tersedia.
- API3 Object properties: not found — tidak ada perubahan properti request atau response.
- API4 Resource consumption: not found — batas 20 baris box, batas lot, dan pembatasan multipart tetap tersedia.
- API9 Inventory: n/a — tidak ada endpoint baru atau yang dihapus.
- API10 Third-party APIs: n/a — tidak ada perubahan integrasi eksternal.

Limitations: [Certain] Review dilakukan secara baca-saja. Saya tidak menjalankan tes, gate, browser, atau E2E sesuai instruksi. Perhitungan lebar menggunakan metrik font dan aturan CSS, sehingga hasil rendering aktual belum terkonfirmasi. Bukti RED/GREEN PostgreSQL berasal dari laporan yang diberikan. `team:whoami` gagal menjangkau `origin/main`, sehingga posisi tim tidak dapat diverifikasi.

## Dispositions (FE, 2026-12-22)

- F1 (medium): accepted, fixed in `dd2db3eaa`. Below 640px "Tidak ada batch" and the total each take a full row.
- F2 (medium): accepted, fixed in `dd2db3eaa`. The batch column keeps 10rem from `md`, and a long total wraps.
- F3 (medium): accepted, fixed in `dd2db3eaa`. The compact layout is a prop that only `Terima Fisik` sets. New test `internal-batch-number.test.tsx`.
- F4 (low): accepted, fixed in `dd2db3eaa`. The order check covers the batch input or its text, and the total.
- F5 (low): accepted as open. The user has not approved a browser run. Issue #1043 tracks the visual check; the plan ledger says so.
- RED before the fix: 2 failed, 92 passed. GREEN: 94 passed. No new lesson.
