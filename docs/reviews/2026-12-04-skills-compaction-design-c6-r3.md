# DESIGN review c6, round 3 (delta)

Reviewed commit: 2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Aturan resend tetap utuh, termasuk kondisi 400 dan sitasi L305. Panduan error masih tumpang tindih, aturan picker baru terlalu luas, dan rujukan refetch masih mengulang aturan pemilik.

Findings:

- id: F1
  severity: medium
  rule: FD03
  path: .agents/skills/frontend-api-client/SKILL.md:152
  evidence: Kalimat “of any status” berbenturan dengan baris 144 untuk akun nonaktif. `apps/web/src/features/auth/auth.bridge.ts:48` mengarahkan browser ke `/login?notice=inactive`. Kalimat berikutnya juga memberi toast atau pesan form untuk query dalam halaman, sementara `.agents/skills/frontend-route/references/errors-and-pending.md:73` mengizinkan `CatchBoundary` atau `isError` di tempat.
  fix: Nyatakan bahwa `errorComponent` menangani kegagalan loader saat rute tetap aktif. Pertahankan redirect sesi dan penanganan error widget. Arahkan rujukan ke bagian `Errors, not found, and loading`.
- id: F2
  severity: medium
  rule: FT05
  path: .agents/skills/frontend-api-client/references/client.md:291
  evidence: Kalimat baru menjadikan pemuatan semua halaman sebagai aturan umum untuk picker. `apps/web/src/features/inventory/rm/components/rm-picker.tsx:72` mengambil halaman pertama lewat pencarian server. Baris 164 meminta pengguna mempersempit pencarian saat hasil masih lebih banyak. Selain itu, `nextListPage` pada contoh channel berhenti di batas pagination ADR 0013.
  fix: Batasi contoh `useActiveChannels` pada katalog channel kecil. Rujuk bagian `One core, three modes` untuk aturan pemuatan baris layar daftar.
- id: F3
  severity: low
  rule: DS-M04
  path: .agents/skills/frontend-route/references/errors-and-pending.md:83
  evidence: Rujukan kini menyebut bagian yang benar. Kalimat “A background refetch keeps the table visible” masih mengulang aturan di `client.md:389`. F3 ronde 2 meminta penggantian kalimat itu dengan rujukan langsung.
  fix: Gunakan rujukan DS-M04 langsung ke `Update a loaded list after a save`.

Coverage: Ketiga file delta c6 pada commit `2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae` cocok dengan diff yang diberikan. Saya memeriksa disposisi ronde 2, AGENTS.md, Writing Standard, Brief, Design, Decisions, Ledger, audit §B C1–C30, flow §2.0 dan §7, serta bagian pemilik dan kode contoh yang dirujuk.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk review delta. Tes dan gate tidak dijalankan.

## Dispositions

F1: accepted — `frontend-api-client/SKILL.md`: a loader error that leaves the route active goes to its `errorComponent`; the session redirects above still apply; pointer to `errors-and-pending.md` → Errors, not found, and loading.
F2: accepted — `client.md` Option lists: a small catalog picker may load every page (`useActiveChannels`); a large-list picker searches on the server and shows the first page (`rm-picker.tsx`); a list screen never auto-loads every row page (pointer to `data-table.md` → One core, three modes).
F3: accepted — `errors-and-pending.md` Pending: the sentence is now a DS-M04 pointer to `client.md` → Update a loaded list after a save.
