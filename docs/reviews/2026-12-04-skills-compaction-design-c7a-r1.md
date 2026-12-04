# DESIGN review c7a, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/frontend-auth/SKILL.md
- .agents/skills/frontend-forms/SKILL.md
- .agents/skills/frontend-forms/references/form-component.md
- .agents/skills/frontend-forms/references/form-hook.md
- .agents/skills/frontend-forms/references/server-errors-and-dialogs.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Rujukan tes RBAC menunjuk ke tes dengan fixture tetap. Ringkasan form juga bertentangan dengan aturan kepemilikan `open` dan jalur penutupan dialog.

Findings:
- id: F1
  severity: medium
  rule: FS01
  path: .agents/skills/frontend-auth/SKILL.md:103
  evidence: Tes yang dirujuk memakai empat fixture tetap (`apps/web/src/test/rbac/permission-scopes.test.ts:55`). Tes di baris 152 membaca registry dan memeriksa bahwa setiap key masuk scope selain `unknown`.
  fix: Rujuk `covers the static registry without falling back to unknown`. Pertahankan perintah `bun run --cwd apps/web test:logic`.
- id: F2
  severity: medium
  rule: DS-M07
  path: .agents/skills/frontend-forms/SKILL.md:93
  evidence: Ringkasan baru menempatkan `open` pada dialog. `references/server-errors-and-dialogs.md:62` menempatkannya pada parent. Kalimat gabungan juga membuat syarat penutupan terdengar mutlak, padahal contoh menyediakan `Batal` dan DS-M07 mengizinkan penutupan setelah konfirmasi.
  fix: Arahkan ringkasan ke `references/server-errors-and-dialogs.md` §6. Nyatakan bahwa keberhasilan adalah syarat penutupan otomatis setelah submit.
- id: F3
  severity: low
  rule: FF06
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:45
  evidence: Tabel yang dihapus mengizinkan `onUnmappedIssue` menampilkan pesan form atau toast. Tabel pemilik hanya menyebut toast, sedangkan `frontend-dev-flow/references/rules.md:94` menetapkan pesan form.
  fix: Cantumkan kedua tujuan `onUnmappedIssue` dalam tabel pemilik.
- id: F4
  severity: low
  rule: FS12
  path: .agents/skills/frontend-api-client/references/client.md:343
  evidence: Tabel yang dihapus menyebut HTTP 400 di luar daftar kode pasca-replay sebagai contoh yang mempertahankan status uncertain. Daftar pemilik melewatkan contoh itu, sementara BR7 di `docs/plans/2026-11-25-mutation-outcome-states.md:151` masih mencantumkannya.
  fix: Tambahkan contoh HTTP 400 di luar daftar kode pasca-replay ke bagian `Resend rejections`.
- id: F5
  severity: low
  rule: FS10
  path: .agents/skills/frontend-forms/references/form-component.md:119
  evidence: Pointer menyebut key sekali per halaman. `frontend-dev-flow/references/anti-patterns.md:44` hanya membahas key per klik atau per pemanggilan `mutate`. Alasan yang dihapus menjelaskan bahwa entri kedua dengan key dan payload yang sama dapat menerima replay entri pertama.
  fix: Tambahkan kasus sekali per halaman beserta akibatnya ke `anti-patterns.md`. Arahkan pointer ke bagian itu.
- id: F6
  severity: low
  rule: S01
  path: .agents/skills/frontend-auth/SKILL.md:114
  evidence: Pointer menjanjikan daftar lookup di `backend-dev-flow/references/rules.md:142`. Baris itu merujuk lagi ke `references/rules/security.md:38`, yang memuat daftar lengkap.
  fix: Arahkan pointer langsung ke `backend-dev-flow/references/rules/security.md` → S01.
- id: F7
  severity: low
  rule: "-"
  path: .agents/skills/frontend-auth/SKILL.md:102
  evidence: Kalimat yang diperbarui berisi 29 kata jika dihitung berdasarkan spasi. `AGENTS.md` menetapkan batas 25 kata untuk kalimat deskriptif.
  fix: Pisahkan akibat key tanpa scope dari rujukan tes dan perintahnya.
- id: F8
  severity: low
  rule: FS12
  path: .agents/skills/frontend-forms/references/form-component.md:117
  evidence: Instruksi baru untuk memakai `use-command-key` dan `use-command-outcome` mengulang baris 99. Plan mini menetapkan satu pemilik aturan dan pointer untuk salinan lainnya.
  fix: Pertahankan satu instruksi pemilihan hook. Letakkan keterangan pola lama di dekat contoh yang menggunakannya.

Coverage: Seluruh diff c7a pada `9826d9023678392a87af502f8c237de577b16a38`. Kelima file diperiksa, yaitu `frontend-auth/SKILL.md`, `frontend-forms/SKILL.md`, dan referensi `form-component.md`, `form-hook.md`, serta `server-errors-and-dialogs.md`. Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini serta audit §B C1–C30. Pemeriksaan silang mencakup Writing standard, `AGENTS.md`, flow §2.0 dan §7, pemilik S01, katalog frontend, `client.md` FS10 dan FS12, anti-pattern idempotensi, DS-M07, dan tes scope RBAC.

Limitations: Pemeriksaan bersifat statis sesuai permintaan. `team:whoami` gagal membaca `origin/main`. Commit, diff, dan sumber aturan tersedia untuk review.

## Dispositions

F1: accepted — `frontend-auth/SKILL.md` cites the registry test "covers the static registry without falling back to unknown" (`permission-scopes.test.ts`). The same stale test name is in `backend-auth/SKILL.md` (Checklist item 7), outside fork D ownership: the parent or the backend fork must change it to the same test name.
F2: accepted — `frontend-forms/SKILL.md` points to `references/server-errors-and-dialogs.md` §6 for dialog state and reset, and states that success is the condition for the automatic close after a submit.
F3: accepted — `server-errors-and-dialogs.md` table: `onUnmappedIssue` → form message or `errorAtom` toast (matches `rules.md` FF06).
F4: accepted — `client.md` → Resend rejections lists a 400 outside the post-replay list as an uncertain-outcome example (BR7 of the mutation-outcome plan).
F5: accepted — `frontend-dev-flow/references/anti-patterns.md` has a row for a key made once per page, with its effect (a second entry with the same key and payload receives the replay of the first).
F6: accepted — the lookup pointer goes to `backend-dev-flow/references/rules/security.md` → S01, which holds the list.
F7: accepted — the sentence is split into three short sentences.
F8: accepted — `form-component.md` keeps the hook choice once (the paragraph before the example); the second instruction is reduced to the legacy note next to the example.
