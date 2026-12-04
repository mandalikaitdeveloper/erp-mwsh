# DESIGN review c6, round 4 (delta)

Reviewed commit: 06bfcea923eccd8c351bbd83d38de6b89dfe56c8 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta cocok dengan commit `06bfcea923eccd8c351bbd83d38de6b89dfe56c8`. Pengecualian redirect sesi dan judul `Endpoint contract` sudah benar. Panduan error widget dan pemuatan halaman masih perlu diselaraskan dengan aturan pemilik.

Findings:

- id: F1
  severity: medium
  rule: FD03
  path: .agents/skills/frontend-api-client/SKILL.md:154
  evidence: Kalimat baru mengarahkan semua query dalam halaman ke kolom `Surfaces in`. Untuk 5xx, kolom itu hanya mencantumkan toast dan `RouteError`. `frontend-route/references/errors-and-pending.md:73` mengizinkan `CatchBoundary` atau `isError` di widget. `rm-picker.tsx:134` memakai `isError` untuk menampilkan pesan di tempat.
  fix: Pertahankan tabel untuk penempatan error mutasi. Rujuk bagian `Placement` untuk error widget dan query dalam halaman.
- id: F2
  severity: medium
  rule: FT05
  path: .agents/skills/frontend-api-client/references/client.md:291
  evidence: Frasa “A picker over a small catalog may load every page” memberi izin umum dengan contoh `useActiveChannels`. Hook itu memanggil `fetchNextPage()` dari `useEffect` di `inventory/issuance/fg/use.issuance.ts:94`. Daftar pengecualian FT05 di `frontend-dev-flow/references/rules.md:64` tidak mencakup pola tersebut. `nextListPage` juga berhenti pada batas ADR 0013.
  fix: Jelaskan `useActiveChannels` sebagai contoh katalog channel yang sudah ada. Nyatakan bahwa `nextListPage` tetap membatasi halaman yang dapat dimuat.
- id: F3
  severity: low
  rule: "-"
  path: .agents/skills/frontend-api-client/references/client.md:294
  evidence: Kalimat “never auto-loads every row page” menghilangkan kondisi dalam aturan pemilik. `frontend-ui/references/data-table.md:72` mengizinkan sentinel memuat halaman otomatis. Baris 80 melarang pemuatan semua halaman melalui efek. `use-load-more-sentinel.ts:10` menjelaskan bahwa halaman terus dimuat selama sentinel masih terlihat.
  fix: Ganti kalimat dengan rujukan langsung ke `One core, three modes`.
- id: F4
  severity: low
  rule: DS-M04
  path: .agents/skills/frontend-route/references/errors-and-pending.md:83
  evidence: Rujukan baru menghapus kalimat umum tentang refetch latar belakang. Tujuannya memuat aturan tersebut di `frontend-api-client/references/client.md:391`, tetapi baris 384 membatasi pola itu pada pembaruan daftar setelah perubahan terkonfirmasi.
  fix: Tempatkan aturan visibilitas tabel di bagian yang berlaku untuk semua refetch latar belakang. Arahkan bagian `Pending` dan panduan setelah simpan ke aturan itu.

Coverage: Empat file delta c6 dan tiga disposisi ronde 3. Saya memeriksa AGENTS.md, Writing Standard, Brief, Design, Decisions, Ledger, audit §B C1–C30, flow §2.0 dan §7, tujuan rujukan, serta implementasi picker, redirect sesi, sentinel, dan `nextListPage`.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk meninjau delta. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `frontend-api-client/SKILL.md` § error table note: mutation errors use the Surfaces column; a widget or in-page query error follows `frontend-route/references/errors-and-pending.md` → Placement.
F2: accepted — `client.md` picker bullet names `useActiveChannels` as the existing small-catalog case and states that `nextListPage` still bounds its pages; no general permission to load every page.
F3: accepted — `client.md` list-screen bullet now points to `frontend-ui/references/data-table.md` → One core, three modes without restating it (the sentinel auto-load condition stays in the owner).
F4: accepted — the visibility rules (table visible and usable during every background refetch, refresh indicator only on a user-requested refresh) now live in `errors-and-pending.md` → Pending; `client.md` → Update a loaded list after a save points there. The skeleton rule stays in Pending (`isLoading` → `TableSkeleton`).
