# FG Issuance Import UI Design

## Goal

Menyelaraskan halaman Import Pengeluaran FG dengan wizard Import Finished Goods yang sudah menjadi pola hidup di `apps/web`, tanpa mengubah kontrak API, schema, permission, atau perilaku pemrosesan backend.

## Scope

- Ubah presentasi import menjadi wizard empat tahap: Upload, Preview, Proses, Selesai.
- Pertahankan alur preview dan execute yang sekarang, termasuk pemilihan periode dan channel.
- Pertahankan polling status dan invalidasi query issuance setelah import selesai.
- Tambahkan state UI yang lengkap untuk loading, error, failed, unknown, warning, retry, dan restart.
- Perbarui test komponen untuk perilaku wizard dan aksesibilitas utama.

## Out Of Scope

- Perubahan endpoint import atau payload request/response.
- Perubahan shared schema.
- Perubahan worker, queue, atau proses import backend.
- Refactor halaman import lain.
- Penambahan import mode karena kontrak FG Issuance tidak memilikinya.

## Information Architecture

Halaman memakai struktur full-width dan mobile-first:

1. Header berisi tombol `Kembali` menuju daftar Pengeluaran FG dan judul `Import Pengeluaran FG`.
2. Step indicator menampilkan Upload, Preview, Proses, dan Selesai.
3. Area konten hanya menampilkan satu tahap aktif.

Status tahap disimpan lokal oleh komponen wizard. `importId` dan data preview tetap menjadi state lokal karena hanya dipakai selama sesi halaman tersebut.

## Wizard States

### Upload

- Drop zone menerima file CSV melalui drag-and-drop atau file picker.
- File input memiliki label yang dapat diakses dan hanya menerima CSV.
- Ekstensi non-CSV ditolak sebelum request dengan pesan Bahasa Indonesia.
- Saat preview dikirim, tombol dan input dinonaktifkan serta indikator loading ditampilkan.
- Error request tetap terlihat dan pengguna dapat memilih ulang file yang sama.

### Preview

- Ringkasan menampilkan badge Total, Valid, dan Invalid.
- Tabel memakai header sticky dan menandai setiap row valid atau invalid.
- Kode memakai font mono, qty rata kanan, dan error tampil per baris.
- Form execute tetap memakai shared `<Form>`, `MonthPicker`, dan `SelectForm`.
- Tombol `Jalankan Import` nonaktif bila tidak ada row valid atau mutation sedang berjalan.
- Tombol `Ganti File` mereset preview dan kembali ke Upload.
- Error execute non-field tampil sebagai alert lokal. Error validasi field tetap dipetakan melalui `handleApiFormError`.

### Proses

- Progress import menampilkan status polling dan persentase aktual.
- Loading awal menampilkan indikator yang jelas.
- Query error menampilkan pesan dan tombol `Coba Lagi`.
- State failed menampilkan alasan kegagalan serta aksi `Mulai Import Baru`.
- State unknown menampilkan peringatan dan aksi pemulihan.
- Tahap berpindah ke Selesai ketika status backend menjadi completed.

### Selesai

- Ringkasan menampilkan jumlah Diterapkan dan Dilewati.
- Seluruh warning backend ditampilkan dalam panel amber yang dapat di-scroll bila panjang.
- Tombol `Mulai Import Baru` mereset seluruh state wizard.
- Tombol kembali menuju daftar Pengeluaran FG tersedia sebagai penyelesaian alur.

## Components

- `components/index.tsx`: orchestration state, navigation, step indicator, dan transisi tahap.
- `components/upload-panel.tsx`: drop zone, file selection, validasi ekstensi, dan upload state.
- `components/preview-table.tsx`: preview summary/table serta execute form.
- `components/progress-panel.tsx`: proses, query recovery, failed/unknown, dan hasil selesai.

Komponen dapat diberi nama ulang menjadi section/step bila perubahan tersebut membuat struktur konsisten dengan FG Import. Tidak ada abstraksi shared baru karena kebutuhan FG Issuance berbeda pada form periode dan channel.

## Styling

- Gunakan token design system dan primitive shadcn yang sudah tersedia.
- Card tetap flat: `rounded-md`, border, tanpa elevation shadow.
- Primary/gold untuk tahap aktif dan CTA utama.
- Emerald untuk sukses, red/destructive untuk error, amber untuk warning, slate untuk neutral/loading.
- Heading dan step label mengikuti tipografi Import Finished Goods.
- Layout action berubah menjadi kolom pada mobile dan baris pada breakpoint yang cukup.
- Tidak memakai hardcoded hex, custom CSS module, atau max-width container pada main page.

## Error Handling

- Error file format ditangani sebelum mutation.
- Error upload ditampilkan pada tahap Upload dan tidak memindahkan tahap.
- Error validasi execute dipetakan ke field form.
- Error execute non-validasi ditampilkan sebagai alert dan tahap Preview tetap terbuka.
- Error status menyediakan retry tanpa menghapus `importId`.
- Failed dan unknown menyediakan restart agar pengguna tidak terjebak.

## Data Flow

1. Pengguna memilih CSV.
2. Preview mutation mengembalikan preview dan wizard berpindah ke Preview.
3. Pengguna memilih periode dan channel lalu menjalankan execute mutation.
4. Execute sukses mengembalikan `importId` dan wizard berpindah ke Proses.
5. Status query melakukan polling sampai terminal state.
6. Completed menginvalidasi list dan rekap issuance, lalu menampilkan Selesai.
7. Restart membersihkan preview dan `importId`, lalu kembali ke Upload.

## Testing

Test komponen ditulis atau diperbarui sebelum perubahan production untuk membuktikan perilaku berikut:

- Tahap Upload tampil pertama dengan file input yang memiliki accessible name.
- File CSV melalui picker dan drag-and-drop berpindah ke Preview.
- File non-CSV ditolak tanpa memanggil mutation.
- Preview menampilkan badge ringkasan, status row, periode, channel, dan action responsif.
- Ganti File mereset wizard.
- Execute sukses berpindah ke Proses.
- Loading status, query error, retry, failed, dan unknown dirender dengan benar.
- Completed berpindah ke Selesai dan menampilkan seluruh warning.
- Mulai Import Baru mereset wizard.
- Tombol Kembali menavigasi ke daftar Pengeluaran FG.

Test hook yang sudah membuktikan invalidasi query setelah completion tetap dipertahankan.

## Acceptance Criteria

- Halaman konsisten secara struktur dan visual dengan Import Finished Goods.
- Semua tahap dapat digunakan pada desktop dan mobile tanpa horizontal overflow pada action/header utama.
- Pengguna tidak terjebak pada error upload, execute, polling, failed, atau unknown.
- Semua warning hasil import terlihat.
- Kontrak API dan shared schema tidak berubah.
- Test import FG Issuance, frontend typecheck, conventions check, dan targeted test lulus.
