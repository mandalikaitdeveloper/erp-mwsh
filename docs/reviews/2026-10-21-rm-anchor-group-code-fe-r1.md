# CODE review r1 — track fe — forecast anchor groups

- Reviewed commit: `dd481a2dceb1d1af2eb46cf1c88445a6e8db09dd` (feature/rm-paper-tester-fe)
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Builder: agy:gemini-3.8-flash-high

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review `dd481a2dceb1d1af2eb46cf1c88445a6e8db09dd` menemukan 9 temuan medium dan 5 low. Gating CRUD tersedia, tetapi error handling, URL state, paginasi, presisi, dependensi izin, dan invalidasi cache perlu diperbaiki.

Findings:
- id: C1
  severity: medium
  rule: FD04
  path: apps/web/src/features/forecast/settings/components/anchor-group-section.tsx:22
  evidence: `page` dan `searchInput` memakai state lokal. URL `?section=anchor&search=kertas&page=2` tetap meminta halaman 1 tanpa pencarian. Reload dan perpindahan section menghilangkan pilihan.
  fix: Tambahkan TableState hook berbasis shared query schema dan `useDebouncedUrlInput`. Simpan page, take, dan search dalam URL; uji deep link serta navigasi kembali.

- id: C2
  severity: medium
  rule: FU04
  path: apps/web/src/features/forecast/settings/components/anchor-group-section.tsx:224
  evidence: Pagination hanya muncul ketika `total > 20`. Dengan 21 grup, hapus satu-satunya grup pada halaman 2: total menjadi 20, daftar kosong, tombol Sebelumnya hilang.
  fix: Setelah penghapusan, pindahkan halaman yang melewati batas. Pertahankan kontrol kembali ketika page > 1; tambah tes kasus tersebut.

- id: C3
  severity: medium
  rule: FD03, FF06, FT03
  path: apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx:99
  evidence: Catch hanya menampilkan validasi 400/422 yang terpetakan atau konflik 409. Respons 403, 404, 500, kegagalan jaringan, dan issue tanpa path tertelan. Hook create/update tidak memiliki fallback `onError`. Body 409 juga langsung di-cast tanpa narrowing.
  fix: Tampilkan error tak terpetakan melalui root form atau `errorAtom`. Gunakan `onUnmappedIssue`, validasi struktur details, dan uji error nonvalidasi serta root-level issue.

- id: C4
  severity: medium
  rule: FD08; ui.md Preview; AC1
  path: apps/web/src/features/forecast/settings/components/anchor-group-preview-dialog.tsx:151
  evidence: `formatNumber` membuang seluruh desimal (`lib/utils/index.ts:53`). Contoh AC1 tampil sebagai 2.197 lembar, 22 pack, 785 KG, bukan 2.197,27 / 21,97 / 784,74. Section juga menampilkan konversi 0,357142857 sebagai 0 pada baris 149.
  fix: Gunakan `formatQuantity` dengan presisi sesuai nilai: dua desimal untuk hasil preview, sampai sembilan untuk konversi. Tambah tes angka pecahan.

- id: C5
  severity: medium
  rule: FS01; frontend-auth Checklist B
  path: apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx:156
  evidence: Kedua `RmPicker` memakai query inventory default. Picker memanggil `/inventory/rm`, yang membutuhkan `inventory:rm:read` (`apps/api/src/modules/application/inventory/rm/rm.route.ts:88`). Pengguna dengan `forecast:read` dan `forecast:rm:anchor-groups` melihat Tambah Grup tetapi gagal memilih RM. Tes mengganti picker dengan input sehingga kasus ini tidak tercakup.
  fix: Sediakan sumber opsi RM dengan izin Forecast yang disepakati. Jika izin inventory memang prasyarat, dokumentasikan dan gate akses tersebut secara konsisten. Uji dengan pengguna nonsistem tanpa izin inventory.

- id: C6
  severity: medium
  rule: FD05; BR13
  path: apps/web/src/features/forecast/settings/use.anchor-group.ts:87
  evidence: Create, update, dan delete hanya menginvalidasi `ANCHOR_GROUP_KEY`. Cache `forecastRmKeys` tetap fresh selama 15 menit. Setelah mengubah yield atau menghapus grup, kembali ke Recommendation dapat menampilkan kebutuhan dan keanggotaan lama.
  fix: Invalidasi seluruh query planning RM yang terdampak setelah ketiga mutasi. Uji cache Recommendation yang sudah terisi sebelum mutasi.

- id: C7
  severity: medium
  rule: FT02, FD01, FF02
  path: apps/web/src/features/forecast/settings/anchor-group-form.schema.ts:17
  evidence: `MemberFormSchema` mendefinisikan ulang slug dan aturan yield. Batas anggota, konversi, dan presisi numerik juga disalin dari shared schema. Converter bertipe DTO tidak mendeteksi perubahan refinement shared.
  fix: Turunkan member form dari shared member schema. Validasi angka hasil konversi melalui field/schema shared; pertahankan hanya representasi input string pada FE.

- id: C8
  severity: medium
  rule: FU01; docs/DESIGN.md canonical Data table
  path: apps/web/src/features/forecast/settings/components/anchor-group-section.tsx:92
  evidence: Daftar server yang dipaginasi dibangun dengan `Table` dan pagination manual. FU01 mewajibkan `DataTable`. Sel juga tidak memiliki border kolom yang diwajibkan desain.
  fix: Gunakan `DataTable`, kolom terdefinisi, `getRowId`, dan pagination server. Terapkan border serta alignment numerik kanonis.

- id: C9
  severity: low
  rule: FD09
  path: apps/web/src/features/forecast/settings/components/anchor-group-preview-dialog.tsx:153
  evidence: `stock_unit_need` selalu diberi label `KG`. Form dan shared request menerima anchor RM tanpa pembatasan UOM; anchor bersatuan lain akan dilabeli salah.
  fix: Gunakan UOM anchor dari kontrak/data RM. Sampai tersedia, gunakan label netral “satuan stok RM”.

- id: C10
  severity: low
  rule: ui.md List loading mode
  path: apps/web/src/features/forecast/settings/anchor-group.queries.ts:20
  evidence: Query list tidak menetapkan `staleTime: 30_000` sebagaimana ui.md:65. Nilai aktual diwarisi dari query client: 15 menit.
  fix: Tetapkan staleTime 30 detik pada factory list dan assert konfigurasi dalam tes query.

- id: C11
  severity: low
  rule: ui.md States
  path: apps/web/src/features/forecast/settings/components/anchor-group-section.tsx:165
  evidence: Alasan grup tidak valid dirender langsung dengan `join(", ")`. Desain mewajibkan alasan dalam popover; banyak alasan memperlebar tabel.
  fix: Tampilkan alasan melalui Popover dengan trigger yang dapat diakses keyboard.

- id: C12
  severity: low
  rule: FU05, DS-A02
  path: apps/web/src/features/forecast/settings/components/anchor-group-preview-dialog.tsx:55
  evidence: Teks Bulan/Tahun memakai span tanpa hubungan label ke SelectTrigger pada baris 60 dan 79. Input pencarian section:67 juga hanya memiliki placeholder.
  fix: Hubungkan Label melalui id/htmlFor atau aria-labelledby. Berikan nama aksesibel pada pencarian; tambah assertion berbasis role dan nama.

- id: C13
  severity: medium
  rule: FU04; testing-policy — real state transitions
  path: apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx:121
  evidence: Dialog meneruskan `onOpenChange` tanpa memeriksa pending. Saat simpan A berlangsung, pengguna dapat menutup lewat Escape/X lalu membuka B. Resolusi request A menjalankan `onOpenChange(false)` pada baris 98 dan menutup form B.
  fix: Cegah penutupan/pergantian dialog selama pending, atau ikat callback penyelesaian ke sesi dialog asal. Uji memakai promise tertunda.

- id: C14
  severity: low
  rule: FU07
  path: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:84
  evidence: Label role memakai ternary inline; pola sama disalin pada `planning-columns.tsx:45`. Penambahan enum role shared akan otomatis dilabeli Member tanpa kegagalan typecheck.
  fix: Gunakan satu mapping label bertipe `Record<RmAnchorRoleDTO, string>` dalam file labels feature.

Coverage: Seluruh diff 2.581 baris dan 28 file berubah dibaca, termasuk 12 file tes. Seluruh blob worktree cocok dengan hash sisi akhir diff. Diperiksa: AGENTS.md, CLAUDE.md, product context, README/api/ui modul, seluruh plan termasuk T13–T15 dan ownership FE, security evidence, rule catalog frontend, DESIGN, testing policy, serta checklist code-review/security/auth. AC10 CRUD gating, endpoint/method/body, shared DTO, skipToken, effects, keys, pending state, native controls, token warna, ukuran komponen, explicit any, dan batas mock diperiksa.


## Dispositions

All 14 accepted.
- C1–C4, C6–C14: fe fix dispatch.
- C5: the RM options for the group form must come from a Forecast-scoped endpoint, not `/inventory/rm` (needs `inventory:rm:read`). Owner be: add `GET /forecast/rm/anchor-groups/lookup/materials` (`requirePerm("forecast:rm:anchor-groups")`, regular non-deleted RM, search, paged, same response shape as the recipe material lookup `forecast/recipe/recipe.route.ts:35`). Then fe passes `queryOptions` to `RmPicker`, as `forecast/recipe/components/recipe-item-row.tsx:41` does.
