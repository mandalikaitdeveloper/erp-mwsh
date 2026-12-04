# DESIGN review s4, round 1

Reviewed commit: 0e02f00240898b20e802aa4ff46b4a62296976d4 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5
Slice files: see `/tmp/skill-guidance-fixes/files-s4.txt` (listed below)

- .agents/skills/frontend-api-client/SKILL.md
- .agents/skills/frontend-api-client/references/client.md
- .agents/skills/frontend-route/SKILL.md
- .agents/skills/frontend-route/references/list-modes.md
- .agents/skills/frontend-route/references/search-state.md
- .agents/skills/frontend-route/templates/form-routes.md
- .agents/skills/frontend-route/templates/list-route.md
- .agents/skills/frontend-ui/references/data-table.md
- .agents/skills/frontend-dev-flow/references/architecture.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Checklist `DataTable` masih bertentangan dengan keputusan `maxPages`. Template rute dan contoh pencarian juga masih memberi panduan yang berbeda dari aturan atau kode pada commit yang ditinjau.

Findings:
- id: F1
  severity: medium
  rule: audit F2
  path: .agents/skills/frontend-ui/references/data-table.md:261
  evidence: Checklist masih mengatakan “set no `maxPages`”. Bagian utama di baris 76 menyatakan opsi itu boleh dipakai, sesuai Decisions di plan. `stock-opname.queries.ts:14` dan `:40` menetapkan batas 10.
  fix: Minta reviewer memastikan pilihan `maxPages` tercatat di `ui.md`, termasuk pilihan tanpa batas.

- id: F2
  severity: medium
  rule: FD04
  path: .agents/skills/frontend-route/templates/list-route.md:142
  evidence: Contoh hanya membuang `page` dan `take` dari input query. Baris 19 tetap memakai skema pencarian yang sama tanpa middleware. FD04 mewajibkan penghapusan kedua key dari URL. Rute PO memakai `stripSearchParams(["page", "take"] as never)` di `apps/web/src/app/(application)/purchase/po/index.tsx:14`.
  fix: Tambahkan konfigurasi pencarian mode 2 dan 3 yang membuang kedua key. Sebutkan `page` dan `take` di checklist template dan `frontend-route/SKILL.md:179`.

- id: F3
  severity: medium
  rule: audit F5, FD04, FT05
  path: .agents/skills/frontend-route/references/search-state.md:84
  evidence: “Still have this code” mengaitkan dua file dengan efek yang selalu mereset halaman saat mount. `forecast/recipe/use.recipe.ts:108`–`:120` menyinkronkan input dari URL dan hanya memproses perubahan pengguna. `purchase/po/components/po-deletion-audit-page.tsx:37` dan `:54` memakai state lokal dan tombol `Cari`, tanpa debounce atau efek commit.
  fix: Jelaskan perilaku masing-masing contoh. Bedakan migrasi helper debounce dari perubahan alur pencarian yang saat ini memakai tombol. Selaraskan `frontend-dev-flow/references/anti-patterns.md:20`.

- id: F4
  severity: low
  rule: FD10
  path: .agents/skills/frontend-api-client/references/client.md:187
  evidence: “One of the two queries is always on `skipToken`” dapat dibaca sebagai tepat satu query nonaktif. Pada `use.charge-category.ts:17`–`:27`, kedua query memakai `skipToken` saat kedua argumen kosong atau saat `params` dan ID valid diberikan bersamaan.
  fix: Nyatakan bahwa paling banyak satu query aktif. Jelaskan bahwa `refetch` tidak melakukan apa pun jika keduanya nonaktif.

- id: F5
  severity: low
  rule: FT05
  path: .agents/skills/frontend-route/references/list-modes.md:41
  evidence: `useAllChannels` disebut sebagai picker. Pemanggilnya di `fg/components/rekap.tsx:43`–`:59` dan `rm/components/rekap.tsx:51`–`:67` memakai katalog channel untuk membentuk kolom pivot. `useActiveChannels` yang menghasilkan opsi picker, seperti terlihat di `fg/use.issuance.ts:94`–`:107`.
  fix: Pakai `useActiveChannels` sebagai contoh picker, atau jelaskan bahwa `useAllChannels` memuat katalog untuk kolom rekap.

- id: F6
  severity: low
  rule: FD05
  path: .agents/skills/frontend-route/references/list-modes.md:43
  evidence: Klaim “every loaded page refetches after an invalidation” terlalu mutlak. Pada Query Core 5.104.0, `queryClient.ts:478`–`:485` mengizinkan invalidasi tanpa refetch. `infiniteQueryBehavior.ts:94`–`:107` juga berhenti lebih awal jika halaman berikutnya sudah tidak tersedia.
  fix: Nyatakan bahwa saat query melakukan refetch, jumlah halaman dalam cache membatasi jumlah halaman yang dimuat ulang.

- id: F7
  severity: low
  rule: FU04
  path: .agents/skills/frontend-api-client/references/client.md:307
  evidence: Panduan menyebut `DataTable.loadMore` sebagai mekanisme untuk semua layar mode 2 atau 3. Daftar dokumen PO pada desktop memakai prop itu. Pada mobile, `po-infinite-lists.tsx:65`–`:83` merender kartu dan `CardListLoadMore`, sesuai pengecualian di `data-table.md:74`–`:75`.
  fix: Batasi instruksi `DataTable.loadMore` pada varian tabel. Sebutkan `LoadMoreStatus` dan `useLoadMoreSentinel` untuk varian kartu.

- id: F8
  severity: low
  rule: FT05
  path: .agents/skills/frontend-route/templates/list-route.md:153
  evidence: Template baru menghitung `rows` dengan `useMemo` di komponen, sesuai `po-infinite-lists.tsx:53` dan `:107`. `frontend-ui/references/data-table.md:66` menginstruksikan agar langkah yang sama dilakukan di hook fitur.
  fix: Selaraskan kedua skill dengan mengizinkan `useMemo` di komponen atau hook fitur yang menggunakan hasilnya.

- id: F9
  severity: low
  rule: audit F8, FA09
  path: .agents/skills/frontend-dev-flow/references/architecture.md:119
  evidence: `projection.queries.ts` dipakai sebagai contoh file widget. Factory `list` dan `detail` di file itu dipakai langsung oleh loader utama Prodev di `app/(application)/prodev/index.tsx:15` dan `app/(application)/prodev/$id.tsx:14`.
  fix: Gunakan `features/prodev/option.queries.ts` sebagai contoh. Hook picker RM memakai `optionQueries.rmOptions` di `use.option.ts:77`–`:81`.

- id: F10
  severity: low
  rule: audit F8
  path: .agents/skills/frontend-route/templates/form-routes.md:18
  evidence: Bentuk rute diberi label “Redirect route”. `purchase/po/new/index.tsx:9`–`:13` merender wizard. Guard hanya mengalihkan ke kategori pertama yang diizinkan ketika URL belum memuat kategori, sesuai `po-capability-guard.tsx:101`–`:113`.
  fix: Sebutkan rute wizard dengan guard izin dan jelaskan kondisi pengalihannya.

- id: F11
  severity: low
  rule: audit F11, DS-W01, DS-W03
  path: .agents/skills/frontend-api-client/references/client.md:216
  evidence: Contoh toast sudah mengikuti standar, tetapi bagian itu merujuk ke `use.charge-category.ts`, yang masih memakai “berhasil” di baris 51 dan 59. `data-table.md:142` juga memakai “Ubah”, sedangkan contoh sumbernya merender “Edit” di `components/table/columns.tsx:80`.
  fix: Tandai kedua cuplikan sebagai contoh yang diadaptasi untuk mengikuti standar penulisan UI. Pertahankan wording baru.

- id: F12
  severity: low
  rule: Writing standard 6–8
  path: .agents/skills/frontend-route/templates/list-route.md:165
  evidence: Kalimat yang dimulai dengan “`loadMore` renders” berisi 28 kata jika rujukan dalam kurung dihitung. Di `data-table.md:76`–`:77`, kalimat prosedural “Set it only…” berisi 21 kata dan menggabungkan instruksi dengan contoh PO.
  fix: Pisahkan penjelasan footer dari perilaku sentinel. Tulis instruksi `maxPages` dan contoh PO dalam kalimat terpisah.

Coverage: Kesembilan file dalam diff s4 pada commit `0e02f00240898b20e802aa4ff46b4a62296976d4`, seluruh source yang diminta, serta pemanggil terkait. Saya memeriksa Writing standard, Backend rules, dan Frontend rules di `AGENTS.md`, plan mini, audit §A, serta rujukan silang di `.agents`, `docs/conventions`, dan flow §2 serta §7.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk menilai slice ini. Tidak ada file yang diubah dan tidak ada tes atau gate yang dijalankan.
## Dispositions

F1: accepted — data-table.md checklist no longer says "set no maxPages"; it asks ui.md to record the maxPages choice, also "none".
F2: accepted — list-route.md adds `search: { middlewares: [stripSearchParams(["page", "take"] as never)] }` (as purchase/po/index.tsx), the URL-search table row, and the checklist; frontend-route/SKILL.md checklist names stripSearchParams for page and take.
F3: accepted — search-state.md and anti-patterns.md: use.recipe.ts keeps a guarded manual debounce (follows the URL, patches only after user input); po-deletion-audit-page.tsx commits on a "Cari" button, so the rule does not apply.
F4: accepted — client.md: at most one of the two queries is active; both are on skipToken when neither argument is valid.
F5: accepted — list-modes.md and data-table.md: useAllChannels loads the small channel catalog for the rekap pivot columns, not a picker.
F6: accepted — list-modes.md: when the query refetches, the number of cached pages sets how many pages reload.
F7: accepted — client.md: a table uses the DataTable loadMore prop; a card list (PO lists on mobile) uses LoadMoreStatus and useLoadMoreSentinel.
F8: accepted — data-table.md: flatten in useMemo, in the feature hook or the component that uses the rows (matches po-infinite-lists.tsx).
F9: accepted — architecture.md example is now features/prodev/option.queries.ts.
F10: accepted — form-routes.md row: wizard route with a permission guard; requireManualDraftCategory sends a URL without a category to the first allowed one.
F11: accepted — client.md marks the mutation snippet as adapted (source still says "berhasil"); data-table.md marks the "Ubah" label as adapted (source still says "Edit").
F12: accepted — list-route.md splits the loadMore sentence; data-table.md splits the maxPages instruction into three short lines.
