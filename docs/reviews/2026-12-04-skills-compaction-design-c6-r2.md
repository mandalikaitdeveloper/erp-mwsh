# DESIGN review c6, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan refetch, contoh `feed`, tujuan `useAllChannels`, dan skeleton sesuai disposisi ronde 1. Rujukan baru untuk penempatan error masih mengarahkan error loader 404 ke kanal yang keliru.

Findings:

- id: F1
  severity: medium
  rule: FD03
  path: .agents/skills/frontend-ui/SKILL.md:126
  evidence: Delta menghapus baris `Route error` dan menunjuk §6 `Error mapping` sebagai pemilik penempatan error. Bagian itu hanya mencantumkan toast atau pesan form untuk 404. `frontend-route/references/errors-and-pending.md:21` menetapkan `RouteError` sebagai default. Rute detail gudang juga menangani 404 dari loader melalui `errorComponent` di `apps/web/src/app/(application)/warehouse/$slug/index.tsx:36`.
  fix: Nyatakan di §6 bahwa error loader masuk ke `errorComponent` rute, dengan `RouteError` sebagai default. Batasi pilihan toast atau pesan form pada konteks yang sesuai.

- id: F2
  severity: low
  rule: "-"
  path: .agents/skills/frontend-api-client/references/client.md:357
  evidence: Penambahan kondisi 400 membuat kalimat deskriptif dari “A 429” hingga “outcome uncertain” menjadi 30 kata. Writing Standard membatasi kalimat deskriptif hingga 25 kata.
  fix: Pecah daftar status menjadi dua kalimat. Pertahankan kondisi bahwa kode 400 berada di luar daftar pasca-replay.

- id: F3
  severity: low
  rule: DS-M04
  path: .agents/skills/frontend-route/references/errors-and-pending.md:83
  evidence: Kalimat baru mengulang aturan refetch dan hanya menyebut `client.md`. Plan mini Design 1 meminta rujukan ke bagian pemilik. Aturan tentang tabel yang tetap terlihat ada di `Update a loaded list after a save`, baris 386.
  fix: Ganti pengulangan aturan refetch dengan rujukan langsung ke bagian `Update a loaded list after a save`.

Coverage: Kelima file delta c6 pada `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0` cocok dengan diff yang diberikan. Saya memeriksa disposisi ronde 1, AGENTS.md dan Writing Standard, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B. Saya juga memeriksa tujuan rujukan, aturan frontend terkait, flow §7, ADR 0015, dan kode contoh yang dirujuk.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk review delta. Tes dan gate tidak dijalankan.

## Dispositions

F1: accepted — `frontend-api-client/SKILL.md` §6 now states that a route loader error of any status goes to the route `errorComponent`, with `RouteError` as the default (`frontend-route/references/errors-and-pending.md`); toast and form message apply to mutations and in-page queries.
F2: accepted — `frontend-api-client/references/client.md` Resend rejections: the status list is split into three short sentences; the 400 outside the post-replay list stays.
F3: accepted — `frontend-route/references/errors-and-pending.md` points to `client.md` → Update a loaded list after a save.
