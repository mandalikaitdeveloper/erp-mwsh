# RBAC Struktur Organisasi — Divisi Bertingkat, Posisi, Jabatan

Tanggal: 2026-10-16. Branch: `feature/rbac-org-structure`. Base/PR target: `main`.
Issue: #109 (milestone "RBAC Org Structure"). Depends on: #108.
Status: spec disetujui user 2026-10-16 setelah 7 ronde review Codex
(`docs/superpowers/reviews/2026-10-16-rbac-org-structure-spec-review-r1.md`…`-r7.md`).
Belum ada implementasi. Executor: `orchestrated-pipeline`.

## 1. Tujuan dan keputusan user

Model RBAC sekarang datar: Divisi → Posisi, dan permission ada di Posisi. User menilai
model ini membingungkan. Nama Posisi juga harus diketik ulang di setiap Divisi. Fitur
ini mengganti model itu dengan struktur organisasi bertingkat.

Istilah (satu istilah, satu arti):

| Istilah UI | Model code | Arti |
|---|---|---|
| Divisi | `Division` | Unit organisasi. Bisa punya induk (sub-divisi). |
| Posisi | `Position` | Level jabatan yang dipakai ulang (C-Level, Manager, Kepala Unit, Staff). Punya rank. |
| Jabatan | `Role` | Pasangan Divisi × Posisi. Menyimpan permission. Account ditetapkan ke Jabatan. |

Keputusan user:

- Posisi adalah master yang dibuat satu kali. Form Jabatan: pilih Divisi, lalu pilih
  atau buat Posisi (creatable select), lalu atur permission.
- Posisi punya rank 1..n (1 = tertinggi). User mengubah urutan dengan drag-and-drop
  (`@dnd-kit`). Posisi baru masuk di urutan terakhir.
- Posisi punya flag `is_cross_division` (lintas divisi).
- Divisi bertingkat tanpa batas kedalaman. Contoh struktur user: Supply Chain → PPIC →
  IC, PP, QC, Manufacture, Gudang RM, Gudang FG; Supply Chain → Purchase → FFO, EXIM.
- Satu Posisi boleh dipakai di beberapa level pohon (Kepala Unit PPIC dan Kepala Unit QC).
- Jabatan `is_system` (Super Admin, Developer) tidak memakai daftar permission. UI
  menampilkan "Akses penuh (otomatis)".
- Pendekatan A: rename `positions` → `roles`, buat master `positions` baru.
- Seeder RBAC khusus, generik, aman untuk production.
- Fitur "Salin permission dari Jabatan lain" masuk spec ini (dipindah dari #111).
- Layout B: org chart adalah layar kerja utama. Edit lewat sheet. Daftar pohon di HP.
- Urutan rank disimpan dengan tombol "Simpan urutan" dan konfirmasi.
- Pindah induk Divisi lewat field "Induk" di sheet, bukan drag di kanvas.
- Struktur, urutan rank dan flag harus bisa diatur sendiri oleh user lewat UI.
- Aturan delegasi (§8) disetujui user setelah review spec ronde 1.

Di luar scope (issue sendiri):

- Aturan atasan dan guard approval PO berbasis hierarki: #110. Spec ini hanya menyimpan
  data yang dibutuhkan (pohon Divisi, rank, flag lintas divisi).
- Level akses per fitur, dependensi otomatis, matriks akses: #111.
- Perbaikan celah `PATCH /rbac/accounts/:id/position`: #108. Spec ini memakai hasilnya.
- Batas akses data per Divisi (data scoping). Product-context mewajibkan spec tersendiri.

## 2. Fakta yang menjadi dasar

Diverifikasi pada `main` @ `787097ed`.

- `positions` menyimpan `division_id`, `name`, `slug`, `permissions String[]`,
  `is_system`, `deleted_at`. `accounts.position_id` menunjuk ke `positions`.
- Nama Position unik global (case-insensitive) di `position.service.ts`.
- Token PASETO membawa `role = position.slug`, `perms`, `is_system`
  (`auth.service.ts:98-114`). Refresh membaca Position terbaru dari DB.
- Bypass `is_system` ada di `requirePerm`, `requireAnyPerm`, `hasPerm`,
  `po.service.ts:146`, `isSuperAdminAtom`, `require-permission.ts:41`. Daftar
  permission Jabatan system tidak dibaca di jalur mana pun.
- `system:position:manage` sekarang mengatur Posisi dan isi permission sekaligus.
- FE: halaman `/settings` (`RbacSettingsPage`), editor `PermissionsDialog`, gate
  `SYSTEM_ADMIN_PERMS`. Belum ada library drag-and-drop.

Data production (dibaca read-only 2026-10-16): 6 Divisi, 13 Position (1 soft-deleted,
0 Account), 12 Account ACTIVE. Tidak ada Account yang menunjuk Position soft-deleted.
Super Admin menyimpan 105 key, Developer 121 key. Data ini hanya dasar desain. Spec
tidak menulis data production ke code.

## 3. Model data (Prisma)

```prisma
model Division {
  id         String     @id @default(uuid())
  name       String     @db.VarChar(100)
  slug       String     @unique @db.VarChar(100)
  parent_id  String?
  parent     Division?  @relation("DivisionTree", fields: [parent_id], references: [id])
  children   Division[] @relation("DivisionTree")
  roles      Role[]
  created_at DateTime   @default(now())
  updated_at DateTime   @updatedAt
  deleted_at DateTime?

  @@index([parent_id])
  @@index([deleted_at])
  @@map("divisions")
}

model Position {
  id                String   @id @default(uuid())
  name              String   @db.VarChar(100)
  slug              String   @unique @db.VarChar(100)
  rank              Int?
  is_cross_division Boolean  @default(false)
  is_system         Boolean  @default(false)
  roles             Role[]
  created_at        DateTime @default(now())
  updated_at        DateTime @updatedAt

  @@index([rank])
  @@map("positions")
}

model Role {
  id          String    @id @default(uuid())
  slug        String    @unique @db.VarChar(200)
  division_id String
  division    Division  @relation(fields: [division_id], references: [id])
  position_id String
  position    Position  @relation(fields: [position_id], references: [id])
  permissions String[]
  accounts    Account[]
  created_at  DateTime  @default(now())
  updated_at  DateTime  @updatedAt

  @@unique([division_id, position_id])
  @@index([position_id])
  @@map("roles")
}

model Account {
  // ...
  role_id String
  role    Role   @relation(fields: [role_id], references: [id])
  @@index([role_id])
}
```

Aturan model:

1. `is_system` ada di `Position` saja. Jabatan system = Jabatan dengan Posisi system.
2. Posisi system punya `rank = null`. Posisi non-system selalu punya `rank`.
3. Nama Jabatan tidak disimpan. Nama tampilan = `<nama Divisi> · <nama Posisi>`.
4. Slug Jabatan baru = `<slug Divisi>-<slug Posisi>`. Jika sudah dipakai, tambah
   akhiran `-2`, `-3`. Slug tidak berubah setelah dibuat.
5. Nama Posisi unik (case-insensitive). Nama Divisi unik di antara saudara dengan induk
   yang sama (case-insensitive). Dua Divisi di induk berbeda boleh bernama sama, jadi
   slug Divisi baru memakai aturan akhiran yang sama dengan slug Jabatan.
6. `Role` dan `Position` tidak punya soft delete. `Division` tetap punya hide/show.
7. `rank` tidak unik di DB. Reorder menulis ulang 1..n dalam satu transaksi.

## 4. Migrasi (tidak destruktif)

Satu migration Prisma dengan SQL manual. Urutan:

1. Gagalkan migrasi jika ada Account yang menunjuk Position soft-deleted. Pesan error
   menyebut slug Position itu.
2. Hapus Position soft-deleted yang tidak punya Account.
3. Rename tabel `positions` → `roles`. Rename `accounts.position_id` → `role_id`,
   beserta index dan FK. Id dan slug tetap.
4. Buat tabel `positions` baru. Untuk setiap baris `roles`, buat satu Position dengan
   `name` dan `is_system` yang sama. Slug Position = slug lama. Rank non-system diisi
   1..n menurut nama (alfabetis). Rank system = null.
5. Isi `roles.position_id`. Buang kolom `roles.name`, `roles.is_system`,
   `roles.deleted_at`. Tambah unique `(division_id, position_id)`.
6. Tambah `divisions.parent_id` (null untuk semua Divisi lama).
7. Set `permissions = '{}'` untuk Jabatan system.
8. Tambah `system:role:manage` ke setiap Jabatan yang memegang `system:position:manage`.

Hasil: setiap Account memegang permission yang sama seperti sebelum deploy. Slug token
`role` tidak berubah, jadi token aktif tetap valid.

Unique `(division_id, position_id)` aman karena langkah 4 membuat satu Position untuk
setiap baris lama.

### 4.1 Transisi sesi saat deploy

- Access token yang dibuat sebelum deploy tetap membawa `perms` lama sampai kedaluwarsa
  (`ACCESS_TOKEN_TTL_SEC`, default 900 detik). Klaim `role` dan `is_system` tetap benar
  karena slug tidak berubah dan `is_system` dipindah 1:1.
- Selama jeda itu, pemegang `system:position:manage` mendapat 403 pada endpoint
  Jabatan karena token lama belum membawa `system:role:manage`. Jeda ini diterima.
- Refresh membaca permission dari DB (`auth.service.ts`). Refresh pertama setelah
  deploy memberi `perms` baru, termasuk `system:role:manage`. Tidak ada logout paksa.
- Bentuk `user` di respons auth tidak berubah (§7), jadi session lama di browser tetap
  terbaca tanpa langkah khusus.
- Catatan deploy di PR menyebut jeda maksimum ini.

## 5. Seeder RBAC

File baru `apps/api/prisma/seed-rbac.ts`. Script `db:seed:rbac`.

- Idempotent dan create-only. Seeder tidak mengubah baris yang sudah ada dan tidak
  menyentuh Account.
- Seeder melewati sebuah Posisi jika slug atau nama (case-insensitive) sudah ada.
  Aturan yang sama berlaku untuk Divisi dan Jabatan (slug, atau pasangan Divisi ×
  Posisi).
- Isi:

| Jenis | Data |
|---|---|
| Divisi | `System` (slug `system`) |
| Posisi system | Super Admin (`superadmin`), Developer (`developer`); `is_system`, rank null |
| Posisi level | C-Level (lintas divisi), Manager, Kepala Unit, Staff; rank menyambung setelah rank terbesar yang ada |
| Jabatan | System · Super Admin (slug `superadmin`), System · Developer (slug `developer`); `permissions: []` |

- Seeder tidak berisi struktur organisasi deployment. Product-context melarang data
  deployment di code.
- `seed.ts` (data dev lokal) memanggil `seed-rbac.ts`, lalu membuat fixture dev:
  Divisi `Purchasing` dengan Jabatan Purchasing · Staff dan Purchasing · Manager.
  Permission fixture sama dengan `staff-purchasing` dan `kepala-purchasing` sekarang.
  Akun dev diarahkan ke Jabatan baru.

Perapian data production dilakukan lewat UI setelah deploy. Checklist ada di #109.

## 6. Permission key

| Key | Mengatur | Status |
|---|---|---|
| `system:division:manage` | Pohon Divisi | tetap |
| `system:position:manage` | Master Posisi, urutan rank, flag lintas divisi | arti dipersempit; deskripsi diubah menjadi "Kelola posisi & urutan rank" |
| `system:role:manage` | Jabatan dan permission-nya | baru |
| `system:account:assign` | Assign Account ke Jabatan | tetap; aturan dari #108 |

## 7. Kontrak `@erp/shared`

Folder `packages/shared/src/rbac/`:

- `division/division.schema.ts`: tambah `parent_id` (uuid, nullable, optional) ke
  `RequestDivisionSchema`. Tambah `ResponseDivisionTreeNodeSchema` (rekursif via
  `z.lazy`) dengan `roles` dan `account_count`.
- `position/position.schema.ts`: diganti. `RequestPositionSchema` = `{ name,
  is_cross_division? }`. `ResponsePositionSchema` = `{ id, name, slug, rank,
  is_cross_division, is_system, role_count, created_at, updated_at }`. Tambah
  `RequestPositionOrderSchema` = `{ ids: uuid[] (min 1, unik) }`.
- `role/role.schema.ts` (baru): `RequestRoleSchema` = `{ division_id, position_id }`,
  `RequestRolePermissionSchema` = `{ permissions: string[] }`, `ResponseRoleSchema`
  = `{ id, slug, name, division: {id,name,slug}, position: {id,name,slug,rank,
  is_system}, permissions, account_count }`, `QueryRoleSchema`, `ParamRoleSchema`.
  Respons Jabatan tidak memuat data Account (email, nama). Daftar Account hanya
  tersedia lewat `GET /rbac/accounts` dengan gate `account:assign`.
- `account/account.schema.ts` (baru, folder `rbac/account/`): `QueryRbacAccountSchema`
  = `{ search?, role_id?, page?, take? }`, `ResponseRbacAccountSchema` = `{ id, email,
  first_name, last_name, role: { id, slug, name, is_system } }`, `ParamRbacAccountSchema`,
  `RequestRbacAccountRoleSchema` = `{ role_id }`.
- `role/role-options.schema.ts`: ganti `position-options.schema.ts`.
- `user/user.schema.ts`: `position_id` → `role_id`; `position` → `role: { id, slug,
  name, is_system }`.
- Respons auth: `POST /api/auth/login` mengembalikan `{ user, ...token }`;
  `POST /api/auth/refresh` hanya mengembalikan token; `GET /api/auth/me` mengembalikan
  `{ account }`. Key di `user` dan `account` tidak berubah: `role` tetap slug Jabatan
  (string), `position` = `{ name, slug }` dari Posisi master, `division` = `{ name, slug }`
  dari Divisi, `permissions`, `is_system`, `profile`. Session lama di browser tetap
  terbaca. Nama tampilan dibangun FE: `<division.name> · <position.name>`.
- `GET /api/app/me` (`me/me.schema.ts`): `account.position` diganti `account.role:
  { slug, name, division: { name, slug }, position: { name, slug } }`.

Semua schema mengikuti 4 pasang (R005), tanpa `z.coerce` (R009). Response date memakai
`zDate`.

## 8. Backend

Folder `apps/api/src/modules/application/rbac/{division,position,role,permission}/`.
Semua route di bawah `authenticate`. Setiap route memakai `requirePerm` atau
`requireAnyPerm` sendiri. Setiap mutasi memanggil `logActivity`.

`READ_ANY` = `requireAnyPerm(division:manage, position:manage, role:manage, account:assign)`.
Endpoint baca dengan gate ini tidak memuat data pribadi Account (§7). Pemegang
`account:assign` saja bisa membuka pohon dan Jabatan untuk alur assign.

| Method & path | Gate | Aturan dan error |
|---|---|---|
| `GET /divisions` | `READ_ANY` | Daftar datar (picker). Filter `parent_id`, `search`. |
| `GET /divisions/tree` | `READ_ANY` | Pohon Divisi aktif dengan Jabatan dan `account_count`. Satu query per tabel, dirakit di memori. |
| `POST /divisions` | `division:manage` | Induk harus ada dan tidak tersembunyi (404). Nama unik di antara saudara (409). |
| `PATCH /divisions/:id` | `division:manage` | Induk baru (jika `parent_id` diisi) harus ada dan tidak tersembunyi (404). Pindah induk ditolak jika induk baru = diri sendiri atau keturunannya (409 `DIVISION_CYCLE`). Nama unik di antara saudara di induk baru (409). Divisi `system` tidak bisa pindah induk (409). |
| `PATCH /divisions/:id/visibility` | `division:manage` | Hide ditolak jika ada sub-divisi aktif atau Account di Jabatan Divisi itu (409). Divisi `system` tidak bisa disembunyikan (409). |
| `DELETE /divisions/:id/hard` | `division:manage` | Ditolak jika ada sub-divisi atau Jabatan (409). Divisi `system` tidak bisa dihapus. |
| `GET /positions` | `READ_ANY` | Urut menurut rank. Posisi system disembunyikan, kecuali `include_system=true`. |
| `POST /positions` | `requireAnyPerm(position:manage, role:manage)` | Nama unik (409). Rank = rank terbesar + 1. |
| `PATCH /positions/:id` | `position:manage` | Ubah `name`, `is_cross_division`. Posisi system ditolak (403). |
| `PUT /positions/order` | `position:manage` | `ids` harus sama persis dengan set Posisi non-system saat ini, jika tidak 409 `POSITION_ORDER_STALE`. Tulis ulang rank 1..n dalam satu transaksi. |
| `DELETE /positions/:id` | `position:manage` | Ditolak jika dipakai Jabatan (409). Posisi system ditolak (403). |
| `GET /roles` | `READ_ANY` | Filter `division_id`, `position_id`, `search`. |
| `GET /roles/:id` | `READ_ANY` | Detail dengan permission dan `account_count`, tanpa data Account. Dipakai juga untuk salin permission. |
| `GET /accounts` | `account:assign` | Daftar Account per Jabatan (`role_id`) di sheet Jabatan dan picker untuk tombol "Assign Account". Filter `search` (email/nama), `role_id`; paginasi `GetPagination`. Field sesuai `ResponseRbacAccountSchema`; tanpa password, token, atau status internal lain. |
| `POST /roles` | `role:manage` | Divisi harus aktif (404). Posisi system ditolak (403). Pasangan sudah ada (409). |
| `PUT /roles/:id/permissions` | `role:manage` | Key harus ada di registry (422). Jabatan system ditolak (422, "akses penuh otomatis"). Aturan delegasi berlaku (di bawah). |
| `DELETE /roles/:id` | `role:manage` | Ditolak jika masih ada Account (409). Jabatan system ditolak (403). |
| `GET /permissions` | `READ_ANY` | Katalog registry. |
| `PATCH /accounts/:id/role` | `account:assign` | Jabatan tujuan harus ada (404) dan Divisinya tidak tersembunyi (409 `ROLE_DIVISION_HIDDEN`). Aturan proteksi assign dan aturan delegasi (di bawah). Revoke refresh token target dalam transaksi yang sama. |

Aturan proteksi assign dan delegasi berlaku di **setiap** jalur yang menetapkan
Jabatan ke Account:

| Endpoint | Gate route |
|---|---|
| `PATCH /rbac/accounts/:id/role` | `system:account:assign` |
| `PATCH /users/:id/role` | `user:update` |
| `POST /users` (field `role_id`) | `user:create` |

Satu helper `src/lib/rbac/role-assignment.ts` menjalankan aturan di bawah. Ketiga
service memanggil helper ini di dalam `$transaction` mereka. Helper menerima
`tx: Prisma.TransactionClient` dan tidak mengimpor `src/modules/**` (B1).

**Sumber data aktor.** Permission dan `is_system` aktor dibaca dari DB (Account aktor →
Jabatan → Posisi) di dalam transaksi yang sama, bukan dari klaim token. Key yang sudah
dicabut di DB tidak bisa didelegasikan, walaupun token lama masih membawanya. Klaim
token tetap dipakai hanya untuk gate route (`requirePerm`).

Aturan proteksi assign (sama dengan perbaikan #108):

1. Aktor tidak boleh mengubah Account miliknya sendiri → 403.
2. Aktor non-system tidak boleh menetapkan Account ke Jabatan system (Posisi
   `is_system`) → 403. Aturan ini dicek **sebelum** aturan delegasi, karena Jabatan
   system punya `permissions: []` dan akan lolos cek subset.
3. Aktor non-system tidak boleh mengubah Account yang sedang memegang Jabatan system
   → 403.
4. Baris Account target dikunci (`SELECT ... FOR UPDATE`) di dalam `$transaction`.
   Jabatan saat ini dibaca, aturan dicek, Account di-update, dan refresh token dicabut
   di bawah kunci yang sama. `POST /users` tidak punya baris target yang perlu dikunci.
5. Hanya aktor `is_system` (menurut DB) yang boleh menetapkan atau mengubah Jabatan
   system lewat endpoint RBAC. Modul User tetap menolak Jabatan system untuk semua aktor
   (aturan yang sudah ada).

Aturan delegasi (aktor non-system menurut DB):

- `PUT /roles/:id/permissions`: setiap key yang **ditambahkan** (ada di daftar baru,
  tidak ada di daftar lama) harus ada di permission aktor saat ini di DB. Jika tidak,
  403 dengan daftar key itu. Menghapus key tidak dibatasi. Baris Jabatan target dikunci
  `FOR UPDATE` agar daftar lama dan daftar baru dibandingkan pada versi yang sama.
- Ketiga endpoint assign: semua permission Jabatan tujuan harus ada di permission aktor
  saat ini di DB. Jika tidak, 403.
- Hasilnya: pemegang `role:manage`, `account:assign`, `user:create` atau `user:update`
  tidak bisa memberi diri sendiri atau orang lain akses yang lebih besar dari akses
  aktor saat ini.

Konkurensi:

- `POST /positions`, `PUT /positions/order` dan `DELETE /positions/:id` mengambil
  satu kunci global `pg_advisory_xact_lock(<konstanta POSITION_ORDER>)` di awal
  `$transaction`. Kunci ini tetap ada walaupun belum ada Posisi non-system, jadi dua
  create serentak tidak bisa sama-sama mendapat rank 1. Rank terbesar dan set id
  dibaca setelah kunci didapat.
- Setiap mutasi struktur Divisi (`POST /divisions`, `PATCH /divisions/:id`,
  `PATCH /divisions/:id/visibility`, `DELETE /divisions/:id/hard`) mengambil satu
  kunci global `pg_advisory_xact_lock(<konstanta DIVISION_TREE>)` di awal
  `$transaction`. Pohon dibaca dan siklus dicek setelah kunci didapat. Dua pemindahan
  serentak (A ke bawah D dan C ke bawah B) jadi berurutan; yang kedua ditolak 409.
- Setiap transaksi yang bisa memberi akses mengambil satu kunci global
  `pg_advisory_xact_lock(<konstanta RBAC_GRANT>)` di awal: `PUT /roles/:id/permissions`,
  `DELETE /roles/:id`, hide Divisi (setelah kunci `DIVISION_TREE`), `PATCH /rbac/accounts/:id/role`, `PATCH /users/:id/role`, dan
  `POST /users`. Permission aktor, Jabatan tujuan dan Jabatan target dibaca setelah
  kunci didapat. Perubahan permission dan assign serentak jadi berurutan, jadi assign
  tidak bisa membaca permission Jabatan tujuan yang sedang berubah. Aksi ini jarang,
  jadi antrean kecil.
- Pasangan Jabatan duplikat ditangkap lewat P2002 → 409.

Auth dan modul lain:

- `auth.service.ts` membaca `account.role` beserta `position.is_system` dan
  `division`. Klaim token: `role = role.slug`, `is_system = role.position.is_system`.
- Modul user: `PATCH /users/:id/position` → `/users/:id/role`;
  `GET /users/position-options` → `/users/role-options`. Proteksi Jabatan system tetap.
  `role-options` dan `PATCH /users/:id/role` mengecualikan Jabatan di Divisi tersembunyi
  (409 `ROLE_DIVISION_HIDDEN`), sama dengan endpoint RBAC. `POST /users` dan
  `PATCH /users/:id/role` memanggil helper `src/lib/rbac/role-assignment.ts` (§8).
- Modul `master/user` dan `me` mengikuti relasi baru.
- Middleware `requireSystem` tidak dipakai di spec ini.

## 9. Frontend

Rute tetap `/settings`. Judul halaman dan label sidebar menjadi "Struktur Organisasi".
`SYSTEM_ADMIN_PERMS` = division, position, role manage, account assign (any-of), sama
dengan `READ_ANY` di BE. Guard halaman dan sidebar memakai daftar ini. Folder
`apps/web/src/features/rbac/{division,position,role,permission,components}`.

Tab halaman:

1. **Bagan** (default).
   - Kanvas org chart atas-ke-bawah. Setiap kotak = satu Divisi dengan daftar Jabatan
     dan jumlah Account. Garis menghubungkan induk dan sub-divisi.
   - Toolbar: zoom (CSS `scale`), "Pas layar", "Lipat semua", pencarian Divisi,
     Jabatan dan Account, tombol "Divisi puncak".
   - Kanvas di dalam area scroll. Drag latar untuk pan. Tanpa library chart.
   - Klik header Divisi → sheet Divisi: nama, induk (select, tanpa diri sendiri dan
     keturunan; hanya Divisi aktif), tambah Jabatan (creatable select Posisi), tambah sub-divisi,
     sembunyikan, hapus.
   - Klik Jabatan → sheet Jabatan: path Divisi, Posisi dan rank, jumlah Account,
     ringkasan hak akses, "Atur hak akses", "Salin dari Jabatan…", hapus.
   - Daftar Account dan tombol "Assign Account" di sheet Jabatan dibungkus
     `<Can perm={PERMISSIONS.system.accountAssign}>`. Daftar diambil dari
     `GET /rbac/accounts?role_id=`. Tombol membuka picker (Command + search) dari
     `GET /rbac/accounts?search=`, lalu memanggil `PATCH /rbac/accounts/:id/role`.
     Error 403/409 tampil sebagai toast. Tanpa key itu, sheet hanya menampilkan jumlah
     Account.
   - Di bawah breakpoint `md`, kanvas diganti daftar pohon yang bisa dilipat. Sheet
     sama.
2. **Posisi & Rank**.
   - Daftar sortable (`@dnd-kit/core` + `@dnd-kit/sortable`) dengan dukungan keyboard.
   - Badge lintas divisi dan jumlah Jabatan. Posisi system tidak tampil.
   - "Simpan urutan" membuka konfirmasi: "Urutan rank memengaruhi wewenang approval."
   - Error 409 `POSITION_ORDER_STALE` → toast, lalu muat ulang daftar.

Editor hak akses:

- `PermissionsDialog` dipakai ulang untuk Jabatan.
- "Salin dari Jabatan…": pilih Jabatan lain, lalu pilihan editor diganti dengan
  permission Jabatan itu. Ringkasan perubahan tampil. Data baru tersimpan setelah
  user menekan simpan. Tidak ada endpoint baru.
- Jabatan system: tombol editor diganti badge "Akses penuh (otomatis)".

Gating FE: setiap tombol mutasi dibungkus `<Can>` dengan key yang sesuai. Tab Bagan
tampil jika user punya salah satu key `READ_ANY`. Tab Posisi & Rank tampil untuk
`position:manage` atau `role:manage`. Pemegang `account:assign` saja melihat Bagan
read-only dengan daftar Account dan tombol "Assign Account".

Modul lain: form user memakai select Jabatan (`role-options`). Halaman `me` menampilkan
nama Jabatan dari `account.role`. Sidebar dan topbar menampilkan nama Jabatan dari
`position` dan `division` di session; session lama tetap terbaca (§7).

## 10. Pengujian dan verifikasi

Backend (TDD wajib, `bun test`, DB test real):

- Divisi: create dengan induk, nama saudara duplikat 409, siklus 409, hide/hapus
  ditolak jika punya anak/Jabatan/Account, `GET /tree` membentuk pohon benar.
- Posisi: dua create serentak saat belum ada Posisi non-system → rank 1 dan 2, tidak ada
  rank ganda.
- Divisi: `PATCH` ke induk tersembunyi atau tidak ada → 404; UI tidak menampilkan induk
  tersembunyi.
- Assign ke Jabatan di Divisi tersembunyi → 409 (`PATCH /accounts/:id/role` dan
  `PATCH /users/:id/role`); `role-options` tidak memuat Jabatan itu.
- `GET /roles` dan `GET /roles/:id` tidak memuat email/nama Account; `GET /accounts`
  403 untuk pemegang `role:manage` tanpa `account:assign`; `GET /accounts` 401 dan tidak
  memuat field sensitif.
- Posisi: create menaruh rank terakhir, order dengan set beda 409, order sukses menulis
  1..n, hapus ditolak jika dipakai, Posisi system 403.
- Jabatan: pasangan duplikat 409, Posisi system 403, permission key tidak valid 422,
  Jabatan system 422, hapus ditolak jika ada Account.
- Auth: klaim `is_system` dari Posisi; login/me mengembalikan bentuk `role` baru.
- Setiap route: 401 tanpa token; 403 dengan token `is_system: false` tanpa key.
- Seeder: dijalankan dua kali tanpa perubahan data kedua kali.
- Proteksi assign: aktor non-system → Jabatan system 403; aktor non-system → Account
  ber-Jabatan system 403; akun sendiri 403; aktor system → Jabatan system 200; lock
  baris diuji dengan transaksi paralel yang menetapkan Jabatan system lebih dulu → 403.
- Grant serentak: `PUT /roles/:id/permissions` yang menambah key X ke Jabatan tujuan ‖
  assign Account ke Jabatan itu oleh aktor tanpa X → assign tidak pernah sukses dengan
  Jabatan yang sudah memuat X (403 atau assign selesai sebelum X ditambahkan).
- Akses baca: token dengan `account:assign` saja → 200 pada `GET /divisions/tree`,
  `GET /roles`; 403 pada semua endpoint mutasi Divisi/Posisi/Jabatan.
- Delegasi dari DB: token dibuat dengan key X, lalu X dicabut dari Jabatan aktor di DB;
  aktor menambah X ke Jabatan lain → 403; aktor assign Account ke Jabatan yang memuat X → 403.
- Ketiga jalur assign (`PATCH /rbac/accounts/:id/role`, `PATCH /users/:id/role`,
  `POST /users`): Jabatan dengan key di luar akses aktor → 403; Jabatan system dari aktor
  non-system → 403.
- Delegasi: aktor non-system menambah key yang tidak ia pegang → 403; menghapus key → 200;
  assign Account ke Jabatan dengan key yang tidak dipegang aktor → 403; aktor system → 200.
- Pohon serentak: dua `PATCH /divisions/:id` paralel yang akan membentuk siklus →
  tepat satu 200 dan satu 409; tidak ada siklus di DB.
- Transisi sesi: Account dengan Jabatan yang memegang `system:position:manage` sebelum
  migrasi mendapat `system:role:manage` di `perms` setelah satu refresh.
- Migrasi: verifikasi pada DB lokal yang di-restore dari dump production. Bandingkan
  per Account: permission efektif dan `is_system` sebelum dan sesudah harus sama.
  Dump diambil oleh user. Dump tidak masuk repo.

Shared: test schema (parent_id nullable, order ids unik, tree node rekursif).

Frontend:

- TDD untuk service, queries/hooks (invalidation setelah mutasi, order mutation),
  helper pohon (bangun pohon, filter pencarian, daftar induk yang valid tanpa
  keturunan), helper salin permission.
- Komponen presentasi: verifikasi browser. Cek kanvas, zoom, lipat, sheet, drag
  dengan mouse dan keyboard, tampilan HP, state loading/kosong/error.

Gate: `bun run gate` di `apps/api` dan `apps/web`, typecheck `packages/shared`.

## 11. Risiko dan hal terbuka

| Risiko | Mitigasi |
|---|---|
| Kontrak breaking (`position` → `role`) di sekitar 60 file | Satu PR BE+FE+shared. Plan mendaftar consumer lewat CodeGraph. |
| Migrasi gagal di production | Verifikasi pada dump production lokal. Langkah 1 gagal lebih awal dengan pesan jelas. |
| Session FE lama | Bentuk `user` di respons auth tidak berubah (§7); session lama tetap terbaca. |
| Reorder rank mengubah wewenang approval setelah #110 | Konfirmasi UI, activity log, key `position:manage` terpisah. |
| Pemegang `role:manage` / `account:assign` memberi akses lebih besar dari aksesnya sendiri | Aturan delegasi (§8): hanya key yang dipegang aktor yang boleh ditambahkan atau diberikan lewat assign. Aktor system dikecualikan. |
| Jeda akses setelah deploy | Maksimum `ACCESS_TOKEN_TTL_SEC`; refresh memberi `perms` baru (§4.1). |
| `@dnd-kit` dependency baru | Library kecil, mendukung aksesibilitas. Persetujuan user 2026-10-16. |

## 12. SOP Compliance — Backend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | Semua schema di `packages/shared/src/rbac/**`; file schema BE hanya re-export. |
| Schema 4-pair + Iron Law (R005) | yes | Request/Response/Query/Param per fitur; varian lewat `.partial()`/`.pick()`. Order dan tree node adalah schema request/response tambahan yang tetap berpasangan DTO. |
| Mutation handler logActivity (R002) | yes | Semua POST/PATCH/PUT/DELETE Divisi, Posisi, Jabatan, assign. |
| ≥2 mutations → $transaction (R003) | yes | Order rank, create Posisi dengan kunci, pindah induk, assign + revoke token. |
| Single mutation try/catch (R007) | yes | P2002/P2025 dipetakan via `prisma-errors.ts`. |
| ApiResponse not c.json (R004) | yes | `sendSuccess`. |
| Route default export (R006) | yes | Setiap `*.route.ts`. |
| DB-isolation — only service touches prisma (D1) | yes | Query hanya di service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Sub-folder `role/` baru mengikuti pola. Helper pohon Divisi di service Divisi. Aturan assign/delegasi bersama ada di `src/lib/rbac/role-assignment.ts` (menerima `tx`, tidak mengimpor `src/modules/**`), jadi modul RBAC dan User tidak saling mengimpor service. |
| Index design (backend-database) | yes | `divisions.parent_id`, `positions.rank`, `roles.position_id`, unique `(division_id, position_id)`, `accounts.role_id`. |
| Raw SQL safety (backend-service §B) | yes | `FOR UPDATE` dan update rank via tagged template + `unnest`, row type eksplisit. SQL migrasi ada di file migration. |
| HTTP status codes (backend-controller-routes) | yes | 200/201; 409 untuk konflik state/duplikat pasangan (pola `ConflictError` RBAC yang ada); 403 Posisi/Jabatan system; 422 key tidak valid. |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | DTO dan `Prisma.TransactionClient`. |
| No z.coerce.* (R009/F007) | yes | `zQueryBool` untuk `include_system`, `zDate` untuk tanggal. |
| Testing — unit + integration (backend-testing) | yes | §10. |
| Import pipeline (backend-import-pipeline) | N/A | Tidak ada import file. |
| Export CSV (backend-export-csv) | N/A | Tidak ada export. |

## 13. SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety (F001) | yes | DTO dari `@erp/shared`; tipe node pohon dari schema. |
| Return type `unknown` (F006) | yes | Service mengembalikan DTO hasil parse. |
| Mutation-hook naming (F002) | yes | `useFormRole`, `useActionPositionOrder`, dan seterusnya. |
| Component ≤400 lines (F003, advisory) | yes | Kanvas, node, sheet Divisi, sheet Jabatan, daftar rank, pohon HP dipecah per file. |
| useMutation explicit generic (F004) | yes | `<ResponseDTO, ApiClientError, RequestDTO>`. |
| No schema mirror (F005, BLOCKING) | yes | Import langsung dari `@erp/shared/rbac/**`. `auth.schema.ts` lokal yang menyentuh `division` diperbarui ke bentuk `role`; mirror lama tidak diperluas. |
| No z.coerce.* (F007, BLOCKING) | yes | Tidak ada coerce. |
| No cross-feature .service.ts import (FS1) | yes | Form user memakai queries `role-options`, bukan service RBAC. |
| Layer direction (FL1-FL3) | yes | schema → service → queries → hooks → components. |
| Leaf-prefix naming (FN1) | yes | `features/rbac/role/role.service.ts`, bukan `rbac.role.service.ts`. |

Design system: komponen dari `apps/web/src/components/ui/` (Sheet, Tabs, Command untuk
creatable select, ScrollArea, Button). Tidak ada kontrol native browser (DS-N01–N04).
Warna dari token `styles.css`.

## 14. Acceptance criteria

- [ ] Migrasi pada dump production lokal: permission efektif dan `is_system` setiap
      Account sama sebelum dan sesudah.
- [ ] Admin bisa membuat struktur Supply Chain → PPIC → IC/PP/QC dan Purchase → FFO/EXIM
      lewat UI, tanpa mengetik nama Posisi lebih dari satu kali.
- [ ] Admin bisa mengubah urutan rank dengan drag-and-drop dan keyboard, lalu menyimpan.
- [ ] Jabatan system tidak menampilkan editor permission; BE menolak update permission-nya.
- [ ] "Salin dari Jabatan…" mengisi editor dan menampilkan ringkasan sebelum simpan.
- [ ] Siklus Divisi ditolak di BE dan tidak bisa dipilih di UI.
- [ ] Semua route punya test 401 dan 403 (`is_system: false`).
- [ ] Aturan delegasi diuji untuk update permission dan ketiga jalur assign Account,
      dengan permission aktor dibaca dari DB (termasuk kasus key yang sudah dicabut).
- [ ] Dua pemindahan Divisi serentak tidak bisa membentuk siklus.
- [ ] Perubahan permission dan assign serentak tidak bisa memberi akses di luar
      kewenangan aktor.
- [ ] Pemegang `system:account:assign` saja bisa membuka halaman dan assign Account.
- [ ] `seed-rbac.ts` idempotent.
- [ ] Sheet Jabatan: daftar Account dan "Assign Account" hanya tampil dengan
      `system:account:assign`; tanpa key itu hanya jumlah Account.
- [ ] Bukti browser untuk kanvas, sheet, rank DnD, dan tampilan HP.
