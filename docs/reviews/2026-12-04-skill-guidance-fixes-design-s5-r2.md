# DESIGN review s5, round 2 (delta)

Reviewed commit: d3037ba247839c78b5e010c8337750a818744605 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Panduan bootstrap masih keliru tentang token yang dikembalikan saat sesi berubah dan saat fungsi berjalan di server. Bagian login juga masih menyebut bahwa refresh melewati pemeriksaan status akun.

Findings:

- id: F1
  severity: medium
  rule: FS02
  path: `.agents/skills/frontend-auth/references/files.md:75`
  evidence: Panduan menyatakan bahwa sesi kedaluwarsa mengembalikan `null`. `apps/web/src/features/auth/auth.guard.ts:55–61` mengembalikan isi `effectiveTokenAtom` saat refresh browser menjadi usang. Server mengembalikan `tokens.accessToken`. `auth.refresh-lock.ts:121–125` mencoba refresh sekali lagi ketika sesi berubah.
  fix: Jelaskan percobaan ulang dan nilai kembalian untuk browser serta server. Sebutkan bahwa server tidak menyimpan token ke store.

- id: F2
  severity: medium
  rule: "-"
  path: `.agents/skills/frontend-auth/references/files.md:173`
  evidence: Baris yang ditulis ulang masih menyatakan “refresh does not check the account status”. `apps/api/src/modules/auth/auth.service.ts:250–261` memanggil `assertActiveAccount`. Fungsi itu menolak akun yang statusnya selain `ACTIVE` pada baris 82–87.
  fix: Pertahankan aturan bahwa `notice=inactive` melewati bootstrap dan pengalihan. Hapus alasan tentang refresh yang melewati pemeriksaan status.

- id: F3
  severity: low
  rule: "-"
  path: `.agents/skills/frontend-auth/references/files.md:67`
  evidence: Ringkasan baru menghilangkan langkah `onAccountInactive` yang menghapus sesi. `apps/web/src/features/auth/auth.bridge.ts:48–54` memanggil `clearSessionAtom` sebelum mengalihkan browser. `frontend-api-client/SKILL.md:50` mendokumentasikan kedua tindakan itu.
  fix: Sebutkan bahwa `onAccountInactive` menghapus sesi sebelum mengalihkan browser ke `/login?notice=inactive`.

- id: F4
  severity: low
  rule: "-"
  path: `.agents/skills/frontend-design/references/actions-and-messages.md:21`
  evidence: Panduan menyebut `Batal` dan susunan vertikal sebagai aturan umum. `ux-writing.md:109–112` memakai `Kembali` untuk pembatalan bisnis. `po-filter-dialog.tsx:128–152` mempertahankan footer horizontal pada layar sempit dan menaruh `Reset Semua` di kiri `Batal`.
  fix: Gunakan `Batal` sebagai label bawaan. Jelaskan susunan vertikal sebagai perilaku bawaan `DialogFooter` dan gunakan `ConfirmDialog` sebagai contoh urutan.

- id: F5
  severity: low
  rule: "-"
  path: `.agents/skills/frontend-auth/references/files.md:62`
  evidence: “Read the source; do not copy an older excerpt” memuat dua instruksi dalam satu kalimat. Baris 71 mengulang kalimat itu. `docs/conventions/writing-standard.md:49–50` menetapkan satu instruksi per kalimat.
  fix: Gunakan satu instruksi singkat yang menunjuk ke sumber pada kedua bagian.

Coverage: Delta s5 ronde 2 pada `d3037ba247839c78b5e010c8337750a818744605`, seluruh disposisi F1–F8, keputusan plan mini, audit §A, dan standar penulisan. Pemeriksaan sumber mencakup autentikasi dan login, pencarian resep dan audit PO, footer dialog, FA10, D07, ADR 0016, dan toolbar DS-B02. Pencarian silang mencakup `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: `team:whoami` tidak dapat memverifikasi posisi karena `origin/main` tidak tersedia. Bukti untuk review tersedia. Tes dan gate tidak dijalankan.
## Dispositions

F1: accepted — `frontend-auth/references/files.md` `resolveAuthToken` section cut to the true rule (token or null, 429 throws) and a pointer to `resolveAuthToken` for the browser and server paths.
F2: accepted — the false reason "refresh does not check the account status" is removed (`auth.service.ts` refresh calls `assertActiveAccount`); the line says no refresh and no redirect.
F3: accepted — `onAccountInactive` clears the session, then redirects to `/login?notice=inactive` (`auth.bridge.ts`).
F4: accepted — `frontend-design/references/actions-and-messages.md`: "Batal" is the default label of the negative path; the stacked order is the `DialogFooter` default.
F5: accepted — both bridge and guard sections now say "Read the source, not an older excerpt." (one instruction).
