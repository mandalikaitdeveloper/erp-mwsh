# DESIGN review s4, round 2 (delta)

Reviewed commit: d3037ba247839c78b5e010c8337750a818744605 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Template rute infinite kurang satu impor, dan checklist rute mewajibkan `DataTable` untuk daftar kartu. Panduan pencarian juga menyatakan bahwa bug input tertinggal sudah hilang, padahal riwayat penghapusan PO masih mengalaminya.

Findings:
- id: F1
  severity: medium
  rule: FD04
  path: .agents/skills/frontend-route/templates/list-route.md:143
  evidence: Cuplikan mode 2 memakai `stripSearchParams`. Impor di baris 55 hanya memuat `createFileRoute`. Rute PO mengimpor keduanya dari `@tanstack/react-router` di `apps/web/src/app/(application)/purchase/po/index.tsx:1`.
  fix: Cantumkan impor `stripSearchParams` pada cuplikan mode 2. Mode 3 memakai cuplikan yang sama.
- id: F2
  severity: medium
  rule: FD04, FT05
  path: .agents/skills/frontend-route/references/search-state.md:84
  evidence: “No list screen has this bug now” terlalu luas. Di `po-deletion-audit-page.tsx:37`, input mengambil nilai dari URL saat mount. Setelah dua pencarian lewat tombol `Cari` di baris 54, tombol Kembali mengubah hasil sementara input tetap menampilkan pencarian kedua.
  fix: Hapus klaim menyeluruh. Jelaskan bahwa Recipe menjaga sinkronisasi URL. Jelaskan bahwa riwayat penghapusan PO memakai tombol `Cari` dan dapat menampilkan input lama setelah navigasi riwayat.
- id: F3
  severity: medium
  rule: FU04
  path: .agents/skills/frontend-route/SKILL.md:179
  evidence: Checklist mewajibkan prop `DataTable.loadMore` untuk semua daftar mode 2 dan 3. Daftar dokumen PO versi mobile memakai `CardListLoadMore` di `po-infinite-lists.tsx:78–82`. Komponen itu memakai `LoadMoreStatus` dan `useLoadMoreSentinel` di baris 24–32.
  fix: Batasi pemeriksaan `DataTable.loadMore` pada varian tabel. Cantumkan pemeriksaan padanannya untuk varian kartu.
- id: F4
  severity: low
  rule: FD10
  path: .agents/skills/frontend-api-client/references/client.md:187
  evidence: Teks hanya menyebut kedua query nonaktif ketika kedua argumen tidak valid. Di `use.charge-category.ts:17–27`, memberikan `params` dan ID valid sekaligus juga menonaktifkan keduanya. Dalam kedua kondisi, `refetch` di baris 35–38 tidak menjalankan kueri.
  fix: Nyatakan kedua kondisi yang menonaktifkan semua kueri. Jelaskan hasil `refetch` untuk kondisi tersebut.
- id: F5
  severity: low
  rule: FD05
  path: .agents/skills/frontend-route/references/list-modes.md:44
  evidence: “Sets how many pages reload” menyiratkan jumlah pasti. Query Core 5.104.0 `infiniteQueryBehavior.ts:94–107` berhenti lebih awal jika `getNextPageParam` tidak mengembalikan halaman berikutnya.
  fix: Nyatakan bahwa jumlah halaman dalam cache membatasi jumlah halaman yang dimuat ulang. Sebutkan kondisi berhenti lebih awal.
- id: F6
  severity: low
  rule: audit F8
  path: .agents/skills/frontend-route/templates/form-routes.md:18
  evidence: Contoh menyatakan bahwa URL tanpa kategori selalu dialihkan. `po-capability-guard.tsx:109–113` menunggu data autentikasi dan mengembalikan 403 jika pengguna tidak memiliki kategori dengan izin membuat draf.
  fix: Jelaskan bahwa pengalihan memilih kategori pertama jika pengguna memiliki izin membuat draf pada kategori tersebut.
- id: F7
  severity: low
  rule: Writing standard 7
  path: .agents/skills/frontend-api-client/references/client.md:188
  evidence: Kalimat tentang `refetch()` berisi 29 kata, termasuk rujukan dalam kurung. Batas kalimat deskriptif adalah 25 kata.
  fix: Pisahkan perilaku permintaan, status error kueri, dan perubahan `isError` menjadi kalimat pendek.

Coverage: Delapan file dalam delta s4 pada `d3037ba247839c78b5e010c8337750a818744605`, seluruh disposisi ronde 1, plan mini, audit §A, dan Writing standard. Saya memeriksa sumber Charge Category, PO, Forecast, Issuance, Prodev, Stock Opname, DataTable, serta TanStack Router dan Query. Saya menelusuri rujukan silang di `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`. Catatan s4 menerima seluruh temuan ronde 1.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk menilai delta. Tidak ada file yang diubah dan tidak ada tes atau gate yang dijalankan.
## Dispositions

F1: accepted — `frontend-route/templates/list-route.md` mode 2 snippet imports `createFileRoute` and `stripSearchParams` from `@tanstack/react-router`.
F2: accepted — `frontend-route/references/search-state.md` drops "No list screen has this bug now"; it states that `po-deletion-audit-page.tsx` reads the URL only on mount, so history navigation can leave stale input text.
F3: accepted — `frontend-route/SKILL.md` checklist: a table uses `DataTable` `loadMore`; a card list uses `LoadMoreStatus` with `useLoadMoreSentinel`.
F4: accepted — `frontend-api-client/references/client.md` names `isListActive` and `isDetailActive` instead of listing each inactive case.
F5: accepted — `frontend-route/references/list-modes.md`: "A refetch reloads at most the cached pages."
F6: accepted — `frontend-route/templates/form-routes.md` points to the `requireManualDraftCategory` doc comment for the redirect and 403 cases.
F7: accepted — the `refetch()` passage in `client.md` is split into short sentences.
