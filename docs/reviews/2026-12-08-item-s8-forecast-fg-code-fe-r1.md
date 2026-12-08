# CODE review fe track r1 — item S8 Forecast FG on items

Reviewed commit: 2d1f2634c (fork 0942b7d90, track feature/item-s8-forecast-fg-fe)
Reviewer: Codex gpt-6-luna, effort medium. Orca workers stopped without a review (s1, s2 twice; s3 twice; s4 partial with incomplete coverage); every slice was rerun on the `cli` reviewer row `codex exec -s read-only` (L343), same model and effort. Review worktree `git status` clean before and after.
Author: Claude Code (claude sonnet workers)

## Slice s1 — forecast list, Others, Sales Analytics (T20, T21)

Verdict: APPROVED

Summary: [Certain] Saya tidak menemukan bug atau pelanggaran medium/high pada slice S1. Perubahan memakai kontrak `@erp/shared` untuk `item_id`, dan tes mencakup pemetaan request utama serta identitas SKU.

Findings: Tidak ada.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; docs forecast `README.md`, `ui.md`, `api.md`; plan, bagian T20–T26; seluruh 2.373 baris diff; sumber dan tes terkait forecast list, Others, dan Sales Analytics; `frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, serta checklist `frontend-code-review`, `frontend-security-review`, dan `frontend-auth`. Security evidence FE dibaca. Permission keys dan perilaku UI cocok dengan docs; cache selection menggunakan `item_id`; tidak tampak panggilan per baris. OWASP:

### Coverage (owasp.md)
- Idempotency: n/a — mutasi pada slice ini tidak memiliki `idempotency_key` di kontrak yang dibaca.
- Race conditions: not found — perubahan FE tidak menambah alur tulis atau penanganan race baru.
- N+1: not found — service memakai request daftar/report; tidak ada panggilan per baris.
- A01 Access control / API1 / API5 / API7: not found — layar mempertahankan guard yang ada; docs menetapkan permission. Tenant isolation n/a (S09); tidak ada URL buatan pengguna yang di-fetch.
- A02 Misconfiguration / API8: not found — transport/auth tidak berubah.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token atau kriptografi.
- A05 Injection: not found — tidak ada HTML sink baru; nilai cetak memakai renderer yang ada.
- A06 Insecure design / API6: not found — tidak ada alur bisnis baru.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: not found — perubahan hanya memetakan identitas/request di klien; tidak menambah mutasi data.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found — error tetap melalui pola service/hook yang ada.
- API3 Object properties: not found — DTO tetap berasal dari `@erp/shared`; tidak ada authority field baru.
- API4 Resource consumption: not found — tidak ada pola request per item atau kenaikan batas.
- API9 Inventory: n/a — tidak ada perubahan route/API publik.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga.

Limitations: Sesuai instruksi, saya tidak menjalankan tes, gate, git, atau browser. Karena itu, hasil tes dan tampilan visual tidak diverifikasi langsung.

## Slice s2 — Settings (T22)

Verdict: REVISE

Summary: [Certain] Ada satu kegagalan pada test query Settings: test memanggil metode `QueryClient.query` yang tidak tersedia. Temuan ini perlu diperbaiki sebelum persetujuan.

Findings:
- id: F1
  severity: medium
  rule: FQ01
  path: [settings.queries.test.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s8-forecast-fg-review/apps/web/src/test/forecast/settings/settings.queries.test.ts:75)
  evidence: Test memanggil `qc.query(settingsQueries.itemOptions(...))`; test lain pada file yang sama memakai `qc.fetchQuery(...)`. `QueryClient` TanStack Query tidak menyediakan metode `query`.
  fix: Ganti pemanggilan menjadi `qc.fetchQuery(...)`.

Coverage: Berkas yang diperiksa mencakup AGENTS.md, CLAUDE.md, product context, docs modul dan plan, seluruh diff slice S2, aturan frontend, desain, kebijakan testing, checklist frontend code/security/auth, dan bukti security. Tidak menjalankan tes atau gate sesuai instruksi.

### Coverage (owasp.md)
- Idempotency: n/a — slice tidak menambah mutasi dengan `idempotency_key`.
- Race conditions: n/a — slice tidak mengubah alur penulisan atau konkurensi.
- N+1: not found — picker memakai satu query options; tidak ada pemanggilan per anggota.
- A01 Access control / API1 / API5 / API7: not found — komponen memakai `<Can>` untuk kontrol tambah; API mengikuti permission di dokumen; tidak ada URL fetch atau redirect baru. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: n/a — tidak mengubah konfigurasi aplikasi atau transport.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak menyentuh token atau kriptografi.
- A05 Injection: not found — konten item ditampilkan sebagai teks React; tidak ada sink HTML atau query baru dari UI.
- A06 Insecure design / API6: not found — data anggota dikirim memakai `item_id`; tidak ada alur bisnis sensitif baru.
- A07 Authentication / API2: n/a — tidak mengubah autentikasi.
- A08 Data integrity: not found — snapshot lama tetap memakai `fg_slug`, sedangkan snapshot baru memakai `item_id`.
- A09 Logging and alerting: n/a — tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found — tidak menambah penanganan error baru yang membocorkan detail internal.
- API3 Object properties: not found — UI memakai tipe bersama; tidak menambah properti otoritatif dari klien.
- API4 Resource consumption: not found — picker membatasi hasil ke 25 item.
- API9 Inventory: n/a — tidak menambah atau mengubah endpoint publik.
- API10 Third-party APIs: n/a — tidak menambah konsumsi API pihak ketiga.

Limitations: Review bersifat baca-saja. Tes, gate, dan verifikasi visual tidak dijalankan sesuai instruksi.

## Slice s3 — FG item Forecast step, list, import (T23)

Verdict: APPROVED

Summary: [Certain] Saya tidak menemukan bug atau pelanggaran berseverity tinggi atau sedang pada slice S3. Batas 100 grup pada filter berisiko menyembunyikan grup yang tidak termasuk halaman pertama.

Findings:
- id: F1
  severity: low
  rule: FD06 / FQ07
  path: apps/web/src/features/item/components/item-filter-dialog.tsx:65
  evidence: Filter hanya meminta `page: 1, take: 100`, tanpa pencarian atau navigasi halaman. Jika jumlah grup lebih dari 100, grup di halaman berikutnya tidak tersedia untuk dipilih.
  fix: Tambahkan pencarian atau paginasi pada daftar grup filter, atau sediakan opsi server yang mengembalikan seluruh grup yang relevan.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; dokumen modul `README.md`, `ui.md`, `api.md`; tugas T20–T26 dan Ownership pada plan; seluruh berkas dalam diff slice S3, termasuk tes; aturan frontend, `docs/DESIGN.md` (DS-F04, DS-G01, DS-G02), kebijakan tes, checklist frontend-code-review, frontend-security-review, frontend-auth, dan bukti keamanan.

Deviations yang dicatat: filter Grup Forecast tersembunyi tanpa `forecast:read` sesuai kebutuhan akses daftar grup; `fg-builder-form.tsx` melebihi 400 baris adalah advisory; kunci ekspor FG lama tidak diubah dalam slice ini; ID laporan `fg_code`/`fg_name` berada di luar cakupan slice.

### Coverage (owasp.md)
- Idempotency: not found — skema item tidak memakai `idempotency_key`; perubahan grup memakai versi dan alur outcome yang sudah ada.
- Race conditions: not found — perubahan ini tidak menambah jalur tulis atau race baru yang tampak pada diff.
- N+1: not found — pembacaan grup dilakukan lewat hook daftar/detail, tanpa panggilan per baris; satu batas 100 grup dicatat di F1.
- A01 Access control / API1 / API5 / API7: not found — UI memakai key `PERMISSIONS`; builder mewajibkan kedua key; filter dibatasi `forecast:read`. Verifikasi backend ditandai “verify after merge” dalam bukti keamanan. API7 n/a: tidak ada URL dari pengguna yang diambil.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi transport atau keamanan.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi atau pengelolaan token.
- A05 Injection: not found — tidak ada sink HTML baru; nilai ditampilkan sebagai teks React.
- A06 Insecure design / API6: not found — tanpa kedua izin, builder tidak mengirim data forecast.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found — tidak ada perubahan log, histori, atau pekerjaan background.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alert.
- A10 Exceptional conditions: not found — konflik grup menampilkan pesan tetap; kesalahan formulir diteruskan ke pemetaan field.
- API3 Object properties: not found — tidak ada field otoritas baru yang dikirim sebagai sumber kebenaran.
- API4 Resource consumption: not found — permintaan daftar grup dibatasi `take: 100`.
- API9 Inventory: n/a — tidak ada endpoint publik atau integrasi yang berubah pada slice ini.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga yang digunakan.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya juga tidak menjalankan browser; hasil visual dan perilaku runtime belum diverifikasi.

## Slice s4 — old FG master, recipe removal, layout (T24, T25)

Verdict: APPROVED

Summary: [Certain] Tidak ditemukan bug atau regresi terbuka pada slice s4. Penghapusan field forecast dari master FG lama dan route/menu `/forecast/recipe/*` sesuai BR13 dan BR16; route `/production/recipe/*` tetap terdaftar.

Findings:
- Tidak ada.

Coverage: Module docs README BR13/BR16 dan AC19/AC22; `ui.md` Elements dan permission matrix; plan T24–T26; diff s4 dan file sumber serta test yang berubah; file penghapusan resep tidak dibuka sesuai instruksi. Penelusuran referensi aktif tidak menemukan route atau menu `/forecast/recipe/*`; referensi `production/recipe` tetap ada. Perubahan export keys forecast lama sesuai BR13. Filter “Grup Forecast” yang disembunyikan tanpa `forecast:read` membatasi picker ke pengguna yang dapat membaca grup, sesuai izin endpoint lookup.

### Coverage (owasp.md)
- Idempotency: not found: slice ini tidak mengubah mutasi yang memakai `idempotency_key`.
- Race conditions: not found: tidak ada perubahan operasi tulis bersamaan.
- N+1: not found: tidak ada pola panggilan API per baris yang ditambahkan.
- A01 Access control / API1 / API5 / API7: not found: tidak ada layar atau endpoint baru; menu resep lama dihapus. API1, API5, dan API7 n/a: tidak ada perubahan otorisasi objek, aksi API, atau fetch URL pengguna.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi keamanan.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan token, secret, atau kriptografi.
- A05 Injection: not found: tidak ada sink HTML, SQL, atau perubahan print yang ditambahkan.
- A06 Insecure design / API6: not found: tidak ada alur bisnis sensitif baru.
- A07 Authentication / API2: n/a: autentikasi tidak berubah.
- A08 Data integrity: not found: perubahan hanya menghapus field UI dan fitur resep lama; tidak menambah mutasi atau job.
- A09 Logging and alerting: n/a: tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found: tidak ada perubahan penanganan error atau stack trace.
- API3 Object properties: n/a: tidak ada perubahan kontrak atau body API.
- API4 Resource consumption: n/a: tidak ada endpoint atau query baru.
- API9 Inventory: n/a: tidak ada perubahan inventaris endpoint publik.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan test, build, atau gate sesuai instruksi. Bukti security yang tersedia mencatat scope berakhir di `0eeb4ce3c`, sedangkan commit review `2d1f2634c`; saya tidak memverifikasi ulang gate pada commit ini.

## Orca partial reply s4 (discarded)

F1 (medium, `routeTree.gen.ts:53` keeps recipe routes): rejected. The lines name `/production/recipe/*`, the item recipe of module
`production` (S3a), which stays; `/forecast/recipe` has 0 hits in the route tree at 2d1f2634c. The reply also had no OWASP coverage, so
the slice was rerun (cli reply above: APPROVED).

## Dispositions

- s2 F1 (medium, FQ01, `settings.queries.test.ts:75` "QueryClient has no `query`"): rejected with evidence. `@tanstack/query-core` 5.104.0
  (installed, `node_modules/.bun/@tanstack+query-core@5.104.0`) declares `query(options…)` on QueryClient; rule FD05
  (`frontend-dev-flow/references/rules.md`) requires it over `fetchQuery`; 162 test calls use it; the web gate is green (6183 tests).
- s3 F1 (low, FD06/FQ07, `item-filter-dialog.tsx:65` group filter loads only `take: 100`): accepted. Fix dispatch fe fix 2: a searchable,
  paged group picker as in the Builder step (user rule: lows are fixed on the branch).

Candidate lessons: Orca Codex reviewers on large CODE slices stopped without `worker_done` four times in one round; start CODE slices
on the `cli` row when a slice diff is over about 1,000 lines (extends L343).
