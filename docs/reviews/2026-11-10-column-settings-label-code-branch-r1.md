# CODE review r1 — column settings label (whole branch)

Reviewed commit: `aa6e96ed` (base `6aaaa9cc`)
Reviewer: Codex CLI 0.167.0 · Model: `gpt-6.1-sol` · Effort: `high` · Sandbox: `read-only`
Plan: `docs/plans/2026-11-10-column-settings-label.md`
Slices: a (table primitive, F008, tests, forecast), b (other feature column files), c (docs, skills, lesson)

## Slice a — reviewer reply

Verdict: REVISE
Summary: [Certain] Backfill belum lengkap: panel Resep masih menampilkan id mentah. Tiga kelompok label forecast juga berbeda dari teks header.

Findings:
- id: F1
  severity: medium
  rule: FU09; plan T2
  path: apps/web/src/features/forecast/recipe/components/recipe-table.tsx:45
  evidence: Transformasi `{ ...column, header: () => <SortableHeader ... /> }` tidak menambahkan label. Kolom asal `fg_name` hanya mempunyai `meta.getCellClassName`. Pada daftar Resep, header menampilkan “Produk”, tetapi panel menampilkan `fg_name`. F008 melewatkannya karena objek transformasi tidak mempunyai properti langsung `id` atau `accessorKey`.
  fix: Tambahkan `meta.label` pada hasil transformasi. Gunakan teks yang sama dengan `SortableHeader` untuk setiap cabang dan pertahankan metadata sebelumnya.

- id: F2
  severity: medium
  rule: FU09; plan N2
  path: apps/web/src/features/forecast/components/columns.tsx:168
  evidence: Label “Sales History” berbeda dari “Sales History · MoM” pada komponen header (`forecast-sales-history.tsx:32`). Ketidaksesuaian juga terdapat pada `components/columns.tsx:205` dan `others/components/columns.tsx:68`.
  fix: Gunakan “Sales History · MoM” pada ketiga definisi kolom tersebut.

- id: F3
  severity: medium
  rule: FU09; plan N2
  path: apps/web/src/features/forecast/rm/components/columns.tsx:109
  evidence: Dengan `salesHistoryMonths=3`, panel menampilkan “Riwayat Pemakaian”, sedangkan baris pertama header menampilkan “Riwayat Pemakaian (3 bln)” pada baris 112.
  fix: Gunakan label string dinamis `Riwayat Pemakaian (${salesHistoryMonths} bln)`.

- id: F4
  severity: medium
  rule: FU09; plan N2
  path: apps/web/src/features/forecast/rm/components/columns.tsx:306
  evidence: Saat FG Forecast nonaktif dan `safetyWindowMonths=4`, panel menampilkan “Safety Stok (Avg)”. Header menampilkan “Safety Stok (Avg 4Bln)” pada baris 309.
  fix: Gunakan label string dinamis `Safety Stok (Avg ${safetyWindowMonths}Bln)`.

Coverage: Seluruh diff 770 baris dan seluruh 17 file slice a dibaca, termasuk ketiga file tes. Plan dan ledger dibaca lengkap. Konteks mencakup AGENTS.md, CLAUDE.md, product-context, katalog frontend beserta referensi konvensi dan arsitektur, checklist frontend-code-review, DESIGN.md, testing-policy, dan bukti security PASS.

Diperiksa: urutan fallback, kecocokan label, label dinamis, duplikasi dalam tabel, pewarisan metadata, N1–N4/N6, registrasi F008, runner, dan kasus tes. F008 sesuai batas sintaksis N1; celah identifier renderer memang diterima plan. Helper `withMeta` dan `applyForecastRowColors` mempertahankan label. Perubahan label presentasi tidak memerlukan tes unit tambahan menurut testing-policy.

- Idempotency: n/a — diff tidak menambah request atau write.
- Race conditions: n/a — diff tidak menambah write atau operasi asinkron.
- N+1: n/a — diff tidak menambah query atau request.
- A01 Access control / API1 / API5 / API7: n/a — tidak mengubah otorisasi, scope, atau outbound call; tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a — tidak mengubah konfigurasi keamanan.
- A03 Supply chain: n/a — tidak mengubah dependensi.
- A04 Cryptography: n/a — tidak mengubah token atau kriptografi.
- A05 Injection: not found — label dirender sebagai teks React; tidak menambah HTML mentah.
- A06 Insecure design / API6: n/a — tidak mengubah alur bisnis atau otoritas data.
- A07 Authentication / API2: n/a — tidak mengubah autentikasi.
- A08 Data integrity: n/a — tidak mengubah data tersimpan.
- A09 Logging and alerting: n/a — tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found — label yang tidak tersedia mempunyai fallback header string, lalu id.
- API3 Object properties: n/a — tidak mengubah properti request atau response.
- API4 Resource consumption: n/a — tidak menambah request atau pemrosesan data server.
- API9 Inventory: n/a — tidak mengubah endpoint.
- API10 Third-party APIs: n/a — tidak menambah konsumsi API eksternal.

Limitations: Review statis; git, tes, gate, dan browser tidak dijalankan sesuai instruksi. Hasil verifikasi pada ledger merupakan bukti penulis. Slice b dan c tidak ditinjau.

## Slice b — reviewer reply

Verdict: REVISE
Summary: [Certain] Tiga temuan medium masih terbuka. Backfill melewatkan header Prodev dan kandidat PO, serta menghasilkan label outlet yang ambigu ketika namanya kosong.

Findings:
- id: F1
  severity: medium
  rule: FU09; plan T4, N2, N4
  path: apps/web/src/features/prodev/components/list/columns.tsx:20
  evidence: Enam kolom menggunakan `plainHeader(...)` tanpa `meta.label`: group_name, reference_group_name, horizon, member_count, status, dan updated_at. Contohnya, header `plainHeader("Jumlah FG")` menghasilkan label panel `member_count`. F008 melewatkan initializer berupa pemanggilan helper.
  fix: Tambahkan label sesuai argumen plainHeader pada keenam kolom. Pertahankan renderer dan ID kolom.
- id: F2
  severity: medium
  rule: FU09; plan T4, N2, N4
  path: apps/web/src/features/purchase/po/candidates/components/table/columns.tsx:57
  evidence: Sembilan kolom memakai `header(...)` tanpa label: rm, work_order_source, supplier, work_order_quantity, min_buy, unit_price, estimate, work_order_status, dan actions. Contohnya, `header("Bahan Baku / Barcode")` tampil sebagai `rm` dalam panel. F008 juga melewatkan pemanggilan helper ini.
  fix: Tambahkan meta.label sesuai teks masing-masing header. Gabungkan label dengan getCellClassName yang sudah ada pada kolom rm.
- id: F3
  severity: medium
  rule: FU09; plan N2, N3
  path: apps/web/src/features/outlet/view/components/grid-columns.tsx:16
  evidence: Label memakai `${column.outlet_name} · ${column.date}`, sedangkan baris pertama header grup menampilkan kode outlet pada baris 78. Kontrak view.schema.ts:28 mengizinkan outlet_name null. Dua outlet berbeda bernama null pada tanggal sama menghasilkan label identik `null · 2026-04-01`.
  fix: Gunakan `${column.outlet_code} · ${column.date}` agar label mengikuti header grup dan tetap membedakan outlet tanpa nama.

Coverage:
- Membaca penuh diff 1.074 baris, seluruh 23 berkas slice b, dan plan 128 baris beserta ledger.
- Membaca AGENTS.md, CLAUDE.md, product-context.md, katalog frontend, checklist code/security review, DESIGN.md, dan testing-policy.md.
- Membandingkan label dengan JSX, SortableHeader, helper, periode, minggu, dan header grup. Memeriksa pelestarian metadata serta tipe label dinamis.
- Membaca ColumnSettings, implementasi dan registrasi F008, tes F008, tes ColumnSettings, tes grid outlet, serta kontrak grid outlet.
- Tes F008 mencakup kasus positif, negatif, dan registrasi. Celah pemanggilan helper tidak membatalkan kewajiban backfill.
- Perubahan slice berupa label presentasi; kebijakan pengujian tidak mewajibkan tes unit baru untuk setiap berkas.
- Bukti security berstatus PASS tersedia. Ledger mencatat verifikasi penulis; hasil tersebut tidak dijalankan ulang.

- Idempotency: n/a — diff tidak menambah request atau submission.
- Race conditions: n/a — diff tidak menambah operasi tulis atau state bersama.
- N+1: n/a — diff tidak menambah query atau request.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada perubahan akses, scope, redirect, atau outbound call. Isolasi tenant n/a, sesuai S09.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan kredensial atau kriptografi.
- A05 Injection: not found — label dinamis dirender sebagai teks React; tidak ada HTML mentah.
- A06 Insecure design / API6: n/a — tidak ada perubahan alur bisnis atau otoritas data.
- A07 Authentication / API2: n/a — autentikasi dan sesi tidak berubah.
- A08 Data integrity: n/a — diff tidak mengubah data tersimpan.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found — fallback label tetap tersedia; kasus null outlet dilaporkan pada F3.
- API3 Object properties: n/a — tidak ada perubahan properti request atau response.
- API4 Resource consumption: n/a — tidak ada request atau pemrosesan mahal baru.
- API9 Inventory: n/a — tidak ada perubahan route.
- API10 Third-party APIs: n/a — tidak ada perubahan konsumsi API eksternal.

Limitations: Review mencakup slice b dan konteks pendukung yang disebutkan. Sesuai instruksi, tidak ada perubahan berkas, git, tes, gate, atau browser yang dijalankan. Identitas checkout terhadap commit tidak diverifikasi melalui git.

## Slice c — reviewer reply

Verdict: REVISE
Summary: [Certain] Ditemukan satu bug medium pada label Outlet View saat memeriksa konteks. Ada tiga kekurangan low pada panduan dan bukti verifikasi.

Findings:

- id: F1
  severity: medium
  rule: FU09; plan N2–N3
  path: apps/web/src/features/outlet/view/components/grid-columns.tsx:16
  evidence: Label memakai `${column.outlet_name} · ${column.date}`, tetapi baris pertama header grup memakai kode outlet pada baris 78. Kontrak mengizinkan `outlet_name: null` (`packages/shared/src/outlet/view/view.schema.ts:28`). Input kode `O-B`, nama `null`, tanggal `2026-04-01` menghasilkan `null · 2026-04-01`. Tabel menampilkan `O-B` dan tanggal tersebut. Penambahan label dikonfirmasi pada hunk diff slice b.
  fix: Gunakan `${column.outlet_code} · ${column.date}`. Tambahkan regresi untuk nama null dan nama outlet yang sama.

- id: F2
  severity: low
  rule: FU09; F008; T6
  path: .agents/skills/frontend-ui/references/data-table.md:95
  evidence: Contoh `ChargeCategoryColumns` memiliki tiga renderer header tanpa `meta.label`: `name`, `treatment`, dan `actions`. Menyalin contoh tersebut menghasilkan tiga pelanggaran F008. Contoh bertentangan dengan instruksi baru pada baris 118.
  fix: Tambahkan label `NAMA`, `PERLAKUAN`, dan `AKSI` pada metadata contoh.

- id: F3
  severity: low
  rule: T6; L005; FU09; F008
  path: docs/conventions/frontend-architecture-tests.md:10
  evidence: Daftar aktif masih menyebut `Semantic (F001-F005/FS1)`, sehingga F008 belum tercakup. Checklist `frontend-code-review/SKILL.md:79`–`:86` juga tidak menyebut FU09. Pembaruan skill tersebut hanya memperluas rentang ID, tanpa pemeriksaan kesesuaian teks label.
  fix: Perbarui rentang menjadi F001–F008. Tambahkan pemeriksaan FU09 untuk teks header, baris pertama, dan kualifikasi label grup.

- id: F4
  severity: low
  rule: Plan T4; testing-policy — UI verification
  path: docs/plans/2026-11-10-column-settings-label.md:126
  evidence: T4 pada baris 55 meminta `Safety Stock outlet → Kolom`. Ledger memberi `pass` untuk `/inventory/rm` dan `/suppliers`. Tidak ada bukti pemeriksaan Safety Stock outlet dalam ledger.
  fix: Lengkapi bukti skenario Safety Stock outlet. Alternatifnya, catat penggantian skenario yang disetujui beserta alasannya.

Coverage: Seluruh 15 berkas slice c dan diff 503 baris dibaca penuh, termasuk plan, ledger, review r1–r3, dan security evidence. AGENTS.md, CLAUDE.md, product context, katalog frontend, DESIGN.md, testing policy, dan writing standard diperiksa. Daftar aturan aktif ditelusuri per berkas pada `.agents/`, conventions, dan testing docs.

Konteks implementasi mencakup F008, registry, runner, helper checker, ColumnSettings, augmentasi ColumnMeta, serta tes F008 dan ColumnSettings. Pengecualian grup/select, shorthand id, header dinamis, fallback label, dan gap identifier yang disetujui dibandingkan dengan N1–N4/N6. Outlet View, Safety Stock outlet, kontrak nullable, dan tes grid Outlet View juga diperiksa. Slice dokumentasi tidak memerlukan tes aplikasi baru. Prosa baru diperiksa; rekaman historis dan kode mengikuti pengecualian writing standard.

### Coverage (owasp.md)

- Idempotency: n/a; perubahan tidak menambah submission atau request.
- Race conditions: n/a; perubahan tidak menambah write atau alur konkurensi.
- N+1: n/a; perubahan tidak menambah request atau query.
- A01 Access control / API1 / API5 / API7: n/a; tidak ada perubahan otorisasi atau pengambilan URL. Isolasi tenant n/a, S09.
- A02 Misconfiguration / API8: n/a; tidak ada perubahan konfigurasi dalam slice.
- A03 Supply chain: n/a; tidak ada perubahan dependensi dalam slice.
- A04 Cryptography: n/a; tidak ada perubahan token atau kredensial.
- A05 Injection: not found; label pada ColumnSettings dirender sebagai teks React.
- A06 Insecure design / API6: n/a; perubahan hanya menyangkut label tampilan dan panduannya.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: n/a; tidak ada perubahan penyimpanan data bisnis.
- A09 Logging and alerting: n/a; logging dan alerting tidak berubah.
- A10 Exceptional conditions: not found; fallback metadata, header string, dan id diperiksa.
- API3 Object properties: n/a; tidak ada perubahan request atau response API.
- API4 Resource consumption: n/a; tidak ada request tambahan.
- API9 Inventory: n/a; tidak ada perubahan route.
- API10 Third-party APIs: n/a; tidak ada integrasi tambahan.

Limitations: Tidak menjalankan git, tes, gate, browser, atau perintah yang menulis. Hasil eksekusi dinilai dari ledger. Slice a/b tidak ditinjau penuh; hanya konteks terkait dan hunk slice b untuk F1 diperiksa. Kesesuaian checkout dengan SHA tidak diverifikasi secara independen.

## Dispositions

Each finding was checked against the code at `aa6e96ed`. All are accepted. The user gave the go-ahead; fixes are in `16b3944b`, `9703fb13`, and `f294ecc1`.

- a-F1: accepted. `forecast/recipe/components/recipe-table.tsx:45` spreads a column and replaces `header` with a renderer; no label. F008 misses it: the object has no direct `id`.
- a-F2: accepted. `forecast-sales-history.tsx:32` shows "Sales History · MoM"; three labels say "Sales History".
- a-F3: accepted. `forecast/rm/components/columns.tsx` header shows "Riwayat Pemakaian (N bln)"; the label drops the month count.
- a-F4: accepted. Same file: header shows "Safety Stok (Avg NBln)"; the label drops the window.
- b-F1: accepted. `prodev/components/list/columns.tsx` has six `header: plainHeader(...)` columns without a label. F008 misses a helper call.
- b-F2: accepted. `purchase/po/candidates/components/table/columns.tsx` has nine `header: header(...)` columns without a label.
- b-F3 and c-F1 (same defect): accepted. `outlet/view/components/grid-columns.tsx:16` uses `outlet_name`, which the contract allows to be null; the group header shows the outlet code.
- c-F2: accepted. The `data-table.md` example has renderer headers without `meta.label`.
- c-F3: accepted. `docs/conventions/frontend-architecture-tests.md:10` and the `frontend-code-review` checklist do not name F008 and FU09.
- c-F4: accepted. The ledger has no Safety Stock outlet check; T4 names that screen.
- Author finding during the check: `inventory/fg/stock/components/summary-table/columns.tsx` and
  `inventory/rm/stock/components/summary-table/columns.tsx` each have one helper-call header without a label.

Root cause of a-F1, b-F1, b-F2: the backfill scan and F008 matched only an arrow function or a function
expression as `header`, on an object with a direct `id`. A helper call that returns a renderer, and a spread
that replaces `header`, were outside both.

| Slice | Round | Reviewed commit | Verdict | Open high/medium |
|---|---|---|---|---|
| a | 1 | `aa6e96ed` | REVISE | 4 |
| b | 1 | `aa6e96ed` | REVISE | 3 |
| c | 1 | `aa6e96ed` | REVISE | 1 (same as b-F3) |

## Fixes (after the user's go-ahead)

- F008 (`16b3944b`): a helper call counts as a renderer; an object that spreads a column and replaces `header`
  counts as a column. Two RED cases first. The rule then reported 18 columns; all have a label now.
- a-F1: `recipe-table.tsx` sets `meta: { ...column.meta, label }` from the same expression as the header.
- a-F2: three labels now read "Sales History · MoM".
- a-F3, a-F4: the labels are templates with the month count and the window.
- b-F1, b-F2: 6 Prodev and 9 PO candidate columns have `meta.label` from the helper argument.
- b-F3, c-F1: the label uses `outlet_code`; `src/test/outlet/view/grid-columns.test.ts` asserts it with a null name.
- Author finding: both stock summary-table month columns set `meta.label` to the same string as `header`.
- c-F2: the `data-table.md` example has `meta.label` on its three renderer headers.
- c-F3: `frontend-architecture-tests.md` names F001-F008; the `frontend-code-review` checklist has an FU09 row.
- c-F4: not closed in the browser. The signed-in account (Staff Purchasing) has no access to Safety Stock
  outlet and Prodev, and its PO page shows no candidate table. The ledger records the substitution:
  Daftar RM, Suppliers, and Forecast RM passed; the other screens rely on F008 and the unit tests.
