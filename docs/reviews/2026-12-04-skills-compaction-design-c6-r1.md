# DESIGN review c6, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/frontend-api-client/SKILL.md
- .agents/skills/frontend-route/SKILL.md
- .agents/skills/frontend-route/references/errors-and-pending.md
- .agents/skills/frontend-route/references/list-modes.md
- .agents/skills/frontend-route/references/search-state.md
- .agents/skills/frontend-route/templates/list-route.md
- .agents/skills/frontend-ui/SKILL.md
- .agents/skills/frontend-ui/references/components.md
- .agents/skills/frontend-ui/references/data-table.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Slice c6 belum memenuhi C6. Panduan refetch kehilangan dua kondisi, dan rujukan baru untuk `feed` mengarah ke contoh katalog dengan kontrak yang berbeda.

Findings:

- id: F1
  severity: medium
  rule: C6
  path: .agents/skills/frontend-route/references/list-modes.md:1
  evidence: Audit §B C6 menetapkan `data-table.md` sebagai pemilik aturan mode daftar dan meminta penghapusan `list-modes.md`. Plan mini Design 1 mengikuti pemilik yang ditetapkan audit. File ini tetap ada dan mengulang aturan URL serta batas `take` yang sudah ada di FD04 dan `data-table.md:55–63`.
  fix: Pindahkan detail yang masih unik ke bagian pemilik. Arahkan ulang semua rujukan sebelum menghapus `list-modes.md`.

- id: F2
  severity: medium
  rule: FD05
  path: .agents/skills/frontend-ui/references/data-table.md:76
  evidence: Diff menghapus dua kondisi refetch dari `list-modes.md`. Cache berisi halaman membatasi jumlah halaman yang dimuat ulang. Cache kosong memulai dari halaman pertama. Pemilik yang ditunjuk hanya menjelaskan penggusuran halaman oleh `maxPages`. Kedua kondisi tercatat sebagai perbaikan yang disetujui pada review tahap pertama s4 ronde 4.
  fix: Pulihkan kedua kondisi di bagian `maxPages`.

- id: F3
  severity: medium
  rule: FD04
  path: .agents/skills/frontend-route/templates/list-route.md:166
  evidence: Contoh yang dihapus menerima `Omit<QueryXDTO, "page" | "take">` dan memakai kunci `[X_KEY, "feed", params]`. Tujuan rujukan, `frontend-api-client/references/client.md:294–306`, hanya menunjukkan `all` untuk katalog channel. Contoh katalog masih menerima `take` sebagai bagian dari parameter kunci, lalu menimpanya saat memanggil layanan.
  fix: Dokumentasikan pola `feed` daftar layar di bagian `Infinite query`. Gunakan `purchase/po/po.queries.ts` sebagai contoh input tanpa `page` dan `take`.

- id: F4
  severity: low
  rule: FT05
  path: .agents/skills/frontend-ui/references/data-table.md:79
  evidence: Pemilik menyebut katalog kecil, tetapi kehilangan tujuan yang membatasi contoh `useAllChannels`, yaitu membentuk kolom pivot rekap. Kedua komponen `issuance/fg/components/rekap.tsx:43` dan `issuance/rm/components/rekap.tsx:51` membentuk `channelCols` dari katalog itu.
  fix: Sebutkan bahwa `useAllChannels` memuat katalog channel untuk kolom pivot rekap.

- id: F5
  severity: low
  rule: FU04
  path: .agents/skills/frontend-ui/SKILL.md:126
  evidence: Kalimat baru menetapkan tabel UI sebagai pemilik lokasi status. Bagian `frontend-api-client` §6 masih menetapkan beberapa lokasi yang sama, termasuk `RouteError` untuk 403 dan field form untuk 400 atau 422 dengan `details`.
  fix: Simpan penempatan yang berulang di satu bagian. Gunakan rujukan pada bagian lain dan pertahankan kondisi khusus setiap respons.

- id: F6
  severity: low
  rule: DS-M04
  path: .agents/skills/frontend-route/templates/list-route.md:111
  evidence: Rujukan baru dari `data-table.md:186` menjadikan template ini contoh utama. Kondisi `isLoading || isFetching` yang sudah ada mengganti tabel dengan skeleton saat refetch latar belakang. `frontend-api-client/references/client.md:373–375` meminta tabel yang sudah terisi tetap terlihat saat revalidasi setelah simpan.
  fix: Batasi skeleton pada pemuatan awal tanpa hasil cache. Selaraskan baris status di `frontend-ui/SKILL.md:131` dan `frontend-route/references/errors-and-pending.md:82`.

Coverage: Seluruh diff c6 pada `9826d9023678392a87af502f8c237de577b16a38` cocok dengan diff lokal. Saya memeriksa sembilan file dalam daftar slice, rujukan baru, dan batas kalimat pada teks baru. Rujukan pembanding mencakup AGENTS.md, Writing Standard, plan mini Brief, Design, Decisions, Ledger, audit §B C1–C30, flow, katalog aturan frontend, ADR 0013, review tahap pertama, dan kode contoh terkait.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk review statis. Tes dan gate tidak dijalankan.

## Dispositions

F1: rejected — `frontend-route/references/list-modes.md` now holds route-side facts only (offset endpoint, mode 1 URL keys and `take` cap, `stripSearchParams(["page", "take"])`, loader `infiniteQuery` prefetch). `data-table.md` does not carry them. Plan Design 5 forbids deleting a reference without a Decision; the file is the route-side owner and points to the table and query owners.
F2: accepted — `frontend-ui/references/data-table.md` `maxPages` bullets restore both refetch conditions (cached pages reload at most those pages; an empty cache starts at the first page).
F3: accepted — `frontend-api-client/references/client.md` → Infinite query documents the list-screen `feed` pattern from `purchase/po/po.queries.ts` (input without `page` and `take`, key under the feature root key, `take` set by the factory).
F4: accepted — `data-table.md` names the purpose of `useAllChannels`: the small channel catalog for the rekap pivot columns.
F5: accepted — `frontend-ui/SKILL.md` States: `frontend-api-client` SKILL §6 owns where each API error shows; the table keeps loading, empty, and success states. The duplicated Route error and Mutation error rows are removed.
F6: accepted — the skeleton shows only on the initial load (`isLoading`); a refetch keeps the table (DS-M04, `client.md` → Update a loaded list after a save). Aligned in `frontend-route/templates/list-route.md` (code and destructuring), `frontend-route/references/errors-and-pending.md`, and the `frontend-ui/SKILL.md` States row.
