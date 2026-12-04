# DESIGN review c7a, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta ronde 2 memperbaiki rujukan tes RBAC dan memulihkan contoh HTTP 400 serta risiko key sekali per halaman. Panduan dialog masih memberi dua arahan penutupan, dan tabel validasi belum selaras dengan FF06.

Findings:
- id: F1
  severity: medium
  rule: DS-M07
  path: .agents/skills/frontend-forms/SKILL.md:93
  evidence: Perbaikan ronde 1 F2 membatasi penutupan otomatis pada submit yang berhasil. Bagian §6 yang kini dirujuk masih memerintahkan “Close only after `mutateAsync` resolves” di `references/server-errors-and-dialogs.md:67`. Perintah itu tidak menyebut penutupan otomatis, sedangkan DS-M07 mengizinkan penutupan manual setelah konfirmasi.
  fix: Batasi perintah di §6 pada penutupan otomatis setelah submit berhasil. Sisakan satu rujukan ke §6 di skill utama.
- id: F2
  severity: medium
  rule: FF06
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:45
  evidence: Perbaikan ronde 1 F3 memulihkan pesan form, tetapi tabel masih mengizinkan `errorAtom` untuk detail 400 atau 422 tanpa syarat. `frontend-dev-flow/references/rules.md:94` menetapkan pesan form untuk detail tersebut. DS-M01 mengizinkan toast untuk masalah tanpa field yang juga tidak memerlukan keputusan.
  fix: Selaraskan tabel dan contoh dengan FF06. Jika toast juga berlaku untuk detail tersebut, nyatakan syarat DS-M01 dalam aturan pemilik setelah keputusannya dikonfirmasi.
- id: F3
  severity: low
  rule: FS01
  path: .agents/skills/frontend-auth/SKILL.md:104
  evidence: Setelah rujukan tes dipisah menjadi kalimat baru, “This file belongs to the `fe` track” langsung mengikuti path file tes. Bagian Ownership rules di `feature-plan/SKILL.md:195` secara khusus menetapkan `permission-scopes.ts` sebagai milik `fe`.
  fix: Sebut `permission-scopes.ts` secara eksplisit dalam kalimat kepemilikan.
- id: F4
  severity: low
  rule: FS12
  path: .agents/skills/frontend-api-client/references/client.md:357
  evidence: Penambahan contoh HTTP 400 untuk temuan ronde 1 F4 membuat kalimat deskriptif pada bagian Resend rejections menjadi 30 kata. Batasnya 25 kata.
  fix: Pisahkan contoh HTTP 400 dan alasan untuk `VALIDATION_ERROR` ke kalimat pendek. Pertahankan syarat bahwa hanya kode eksklusif setelah pemeriksaan replay yang membuka form.
- id: F5
  severity: low
  rule: FS10
  path: .agents/skills/frontend-forms/references/form-component.md:118
  evidence: Baris untuk key sekali per halaman dan akibat replay sudah ada di `frontend-dev-flow/references/anti-patterns.md:45`. Rujukan masih hanya menyebut file, sedangkan perbaikan ronde 1 F5 meminta rujukan ke bagian yang memuat aturan itu.
  fix: Sebut baris “Idempotency key created per click or per `mutate` call” dan “Idempotency key made once per page” dalam rujukan.

Coverage: Delta c7a pada `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0` dan seluruh disposisi ronde 1 F1–F8. Saya memeriksa `frontend-auth/SKILL.md`, `frontend-forms/SKILL.md`, `form-component.md`, `server-errors-and-dialogs.md`, serta memastikan `form-hook.md` tidak berubah. Pemeriksaan silang mencakup Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, Writing standard, flow §2.0 dan §7, serta sumber S01, FF06, FS10, FS12, DS-M01, DS-M07, dan tes scope RBAC.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti untuk review tersedia pada commit yang ditetapkan. Pemeriksaan dilakukan secara statis tanpa menjalankan tes atau gate.

## Dispositions

F1: accepted — `server-errors-and-dialogs.md` §6 reads "Close automatically only after `mutateAsync` resolves" and adds that a manual close follows DS-M07 while an outcome is uncertain; `frontend-forms/SKILL.md` keeps one pointer to §6.
F2: accepted — the table row for an unmapped detail path and the code example send it to the form message (FF06); the `errorAtom` toast stays for 409/403/4xx without details, 429, and 5xx, as FF06 and DS-M01 allow.
F3: accepted — `frontend-auth/SKILL.md` names `permission-scopes.ts` in the ownership sentence.
F4: accepted — same fix as c6 F2 (split sentence in `client.md`).
F5: accepted — `form-component.md` pointer names the two `anti-patterns.md` rows.
