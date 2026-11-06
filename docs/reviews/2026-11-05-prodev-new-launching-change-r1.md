# Change review r1 (DESIGN + PLAN, scope: change-only) — Prodev New Launching

- scope: change-only (user mockup review 2026-11-05: reference-first Projection modal)
- Reviewed commit: 6fb97e0d (diff f096d72d..6fb97e0d -- docs/modules/prodev docs/plans)
- Reviewer: AGY CLI (agy 1.4.3), model `gemini-3.8-flash-high` (user choice), `agy --mode plan --print`, no-shell rule (L068)
- Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perubahan urutan modal Proyeksi New Launching (Step 1 = grup & referensi, Step 2 = pemetaan FG baru per baris member referensi) telah sesuai dengan kebutuhan pengguna secara garis besar, namun menyisakan satu masalah berbobot high dan empat masalah medium. Ditemukan pembatasan tombol "+ Tambah FG" yang memblokir penambahan varian FG dengan role yang sudah ada di referensi, inkonsistensi deskripsi dan error code endpoint di `api.md`, data preview penjualan Step 1 yang belum didukung kontrak API, serta ketidaksinkronan verifikasi T5 pada plan.

Findings:
- id: F1
  severity: high
  rule: BR1
  path: /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/README.md:123
  evidence:
    Di [`docs/modules/prodev/README.md:123`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/README.md#L123) (BR1) tertulis: *"The user changes the FG of a row, skips a row, or adds an FG whose role the reference lacks, with a manual reference."* Hal ini juga tercantum pada [`docs/modules/prodev/ui.md:47`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/ui.md#L47): `+ Tambah FG (role not in the reference; pick its reference FG)`.
    **Skenario edge case:** Grup referensi memiliki 1 member dengan role `MAIN_BOTTLE` (misal SERENITY 100). Lini produk `NEW_LAUNCHING` memiliki 2 FG dengan role `MAIN_BOTTLE` (misal AURORA 100 ukuran 100ml dan AURORA 110 ukuran 110ml, atau varian EDP dan EXT). Keduanya memiliki nama ternormalisasi sama ("AURORA") dan role sama (`MAIN_BOTTLE`).
    1. Step 2 hanya membentuk 1 baris untuk `MAIN_BOTTLE`. BR1 tidak memiliki aturan deterministik (tie-breaker seperti urutan kode produk atau ukuran) untuk menentukan FG mana yang otomatis mengisi baris tersebut.
    2. FG kedua (`AURORA 110`) terblokir dan tidak dapat dimasukkan ke dalam Proyeksi sama sekali, karena tombol `+ Tambah FG` dibatasi hanya untuk *"role not in the reference"*. Karena role `MAIN_BOTTLE` sudah ada di referensi, sistem menolak penambahan FG botol kedua tersebut.
  fix:
    Hapus batasan *"whose role the reference lacks"* pada BR1 dan `ui.md:47`. Perbolehkan `+ Tambah FG` untuk menambahkan FG `NEW_LAUNCHING` apa pun (baik role baru maupun varian tambahan dari role yang sudah ada) dengan memilih FG referensinya secara manual. Definisikan pula aturan deterministik (misalnya urutan kode FG atau ukuran) saat beberapa FG baru cocok dengan satu role referensi.

- id: F2
  severity: medium
  rule: H05
  path: /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/api.md:17
  evidence:
    1. Pada [`docs/modules/prodev/api.md:19`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/api.md#L19), endpoint `GET /reference-groups/:id/members` masih dideskripsikan: *"Members with role, paged (take ≤ 100), to fill step 2 (BR2)"*. Padahal pada urutan modal baru, endpoint ini dipanggil di Step 1 untuk preview referensi ([`flow.md:34`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/flow.md#L34), [`ui.md:39-40`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/ui.md#L39-L40)), sedangkan baris Step 2 diisi melalui `GET /fg-options?group_name&reference_group_id` ([`flow.md:35`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/flow.md#L35)).
    2. Pada [`docs/modules/prodev/api.md:17`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/api.md#L17), `GET /fg-options` sekarang menerima query parameter `group_name` dan `reference_group_id`. Namun kolom `Errors` hanya mencatat `401, 403`, tanpa status `422` (untuk query validation error seperti UUID tidak valid) atau `404` (bila `reference_group_id` tidak ditemukan).
  fix:
    Perbarui deskripsi pada `api.md:19` menjadi *"to fill step 1 (BR1 reference preview)"*. Tambahkan status `422` (dan `404`) pada kolom error `GET /fg-options` di `api.md:17`.

- id: F3
  severity: medium
  rule: T07
  path: /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/plans/2026-11-05-prodev-new-launching.md:31
  evidence:
    Pada [`docs/plans/2026-11-05-prodev-new-launching.md:31`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/plans/2026-11-05-prodev-new-launching.md#L31) kolom Verification task T5 masih tertulis:
    `bun run --cwd apps/api test src/test/prodev/projection (fails first: ... BR2 per-member reference override, a member without role and without reference → 400 and full rollback; ...)`
    Pada commit ini, `README.md:124` (BR2) telah menghapus klausa *"A member without a role gets no automatic reference"* dan konsep override per-member. Aturan BR2 yang baru adalah setiap member tanpa referensi memblokir simpan (400) tanpa membedakan apakah member tersebut memiliki role atau tidak. Verifikasi T5 tidak disinkronkan dengan perubahan BR2.
  fix:
    Ubah teks verifikasi T5 pada plan menjadi: *"BR2 member without reference → 400 and full rollback; mapping from step-2 rows and manually added FG"*.

- id: F4
  severity: medium
  rule: FD04
  path: /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/ui.md:40
  evidence:
    Pada wireframe Step 1 ([`docs/modules/prodev/ui.md:40`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/ui.md#L40)), tabel preview referensi menampilkan kolom:
    `Table @table (read-only): FG referensi | Role | Status | Penjualan 6 bln`
    Namun kontrak endpoint `GET /reference-groups/:id/members` pada [`docs/modules/prodev/api.md:19`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/api.md#L19) hanya mengembalikan member dengan role. Tidak ada field atau endpoint yang menyediakan agregasi angka penjualan 6 bulan terakhir bagi member referensi pada fase awal pembuatan proyeksi ini, dan task T4 di plan tidak memuat kalkulasi tersebut.
  fix:
    Pilih salah satu: (a) jika kolom `Penjualan 6 bln` memang dibutuhkan pengguna di Step 1, perbarui kontrak `GET /reference-groups/:id/members` di `api.md` dan verifikasi T4 di plan untuk menyertakan field `sales_6m_qty`; atau (b) hapus kolom `Penjualan 6 bln` dari wireframe `ui.md:40` bila data historis baru dihitung saat penyalinan penjualan di backend (BR3).

- id: F5
  severity: medium
  rule: D07
  path: /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/ui.md:46
  evidence:
    Pada [`docs/modules/prodev/data.md:65`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/data.md#L65), tabel `ProdevProjectionMember` memiliki batasan unik `fg_id UK` (satu FG hanya dapat terdaftar satu kali dalam sebuah proyeksi).
    **Skenario edge case:** Grup referensi memiliki 2 member dengan role `SINGLE` (misal SERENITY 30 dan SERENITY 50), sedangkan new launching hanya memiliki 1 FG dengan role `SINGLE` (`AURORA 30`). Jika auto-match di backend atau pilihan user di frontend memasukkan `AURORA 30` ke kedua baris tersebut dan keduanya dicentang `Ikut`, payload simpan akan mengirimkan `fg_id` duplikat yang memicu database unique constraint error.
    Baik `ui.md:46`, skema validasi form Step 2, maupun task T19 di plan belum mensyaratkan validasi keunikan `fg_id` antar-baris di frontend.
  fix:
    Tambahkan aturan pada Step 2 (`ui.md:46`) dan verifikasi form task T19 di plan: auto-match backend wajib 1-ke-1 (tidak mengisi FG baru yang sama ke lebih dari satu baris referensi), dan skema form frontend memvalidasi bahwa setiap FG baru hanya boleh dipilih satu kali di seluruh baris.

- id: F6
  severity: low
  rule: BR1
  path: /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/README.md:123
  evidence:
    Pada [`apps/api/prisma/schema.prisma:427`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/prisma/schema.prisma#L427), `FinishGoodForecastParam.forecast_role` bernilai nullable (`ForecastRole?`). Member grup referensi di database dapat memiliki role `null`.
    Fungsi `resolveRole` pada [`settings.bootstrap.engine.ts:123-184`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts#L123-L184) selalu mengembalikan salah satu enum (`MAIN_BOTTLE`, `VIAL`, `ATOMIZER`, `SINGLE`), tidak pernah `null`.
    Akibatnya, member referensi dengan role `null` tidak akan pernah cocok dengan FG baru apa pun dan otomatis berstatus skipped. Jika user secara manual memilih FG baru pada baris referensi tersebut, dokumen belum mendefinisikan role apa yang akan diberikan kepada FG baru saat disimpan ke `FinishGoodForecastParam`.
  fix:
    Dokumentasikan di BR1 bahwa jika baris referensi ber-role `null` dipilih secara manual oleh pengguna, FG baru tersebut menggunakan role hasil kalkulasi `resolveRole(new_fg)`.

Coverage:
- Diff commit 6fb97e0d: [`/tmp/prodev-new-launching/review-6fb97e0d.diff`](file:///tmp/prodev-new-launching/review-6fb97e0d.diff#L1-L137) (seluruh baris 1–137)
- Dokumen modul Prodev:
  - [`docs/modules/prodev/README.md`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/README.md#L100-L200) (BR1, BR2, BR3, BR15, AC14, AC17, AC18)
  - [`docs/modules/prodev/api.md`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/api.md#L10-L55) (daftar endpoint `/fg-options`, `/reference-groups`, penanganan error)
  - [`docs/modules/prodev/ui.md`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/ui.md#L30-L115) (wireframe Step 1–4 modal proyeksi, pemetaan form)
  - [`docs/modules/prodev/flow.md`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/flow.md#L25-L55) (sequence diagram modal)
  - [`docs/modules/prodev/data.md`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/data.md#L20-L75) (batasan model `ProdevProjectionMember`, `ProdevSalesCopy`)
- Plan target:
  - [`docs/plans/2026-11-05-prodev-new-launching.md`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/plans/2026-11-05-prodev-new-launching.md#L25-L50) (task T4, T5, T19)
- Logika kode & skema acuan:
  - [`apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts#L75-L240) (`resolveRole`, `normalizeForecastGroupName`, `suggestForecastGroups`)
  - [`apps/api/prisma/schema.prisma`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/prisma/schema.prisma#L418-L438) (`FinishGoodForecastParam`, `forecast_role`)

Limitations:
- Review berjalan headless dalam mode plan tanpa eksekusi shell command atau test runner sesuai aturan tugas.
- Pengujian interaksi UI secara langsung di browser tidak dilakukan karena kode implementasi frontend dan backend belum dibuat.

## Dispositions (author)

- F1 (high) — accepted. "+ Tambah FG" takes any `NEW_LAUNCHING` FG; several matches: lowest code fills the row, others get extra rows with the same reference FG (BR1, ui.md).
- F2 — accepted. api.md: members endpoint serves the step-1 preview; `fg-options` errors add 404 and 422.
- F3 — accepted. T5 Verification follows the new BR2.
- F4 — accepted, option (a): the members endpoint returns the sales of the last `sales_history_months` closed months (api.md, T4).
- F5 — accepted. One FG per row and per Projection: 400 server side, blocked by the form schema (BR1, T5, T19).
- F6 (low) — accepted. A reference member without role matches nothing; a picked FG takes `resolveRole` (BR1).
