# DESIGN review c7a, round 3 (delta)

Reviewed commit: 2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Dua temuan ronde 2 masih terbuka. Checklist dialog masih membatasi penutupan manual, dan contoh penanganan error masih bertentangan dengan FF06. Rujukan RBAC, contoh HTTP 400, dan kedua rujukan idempotensi sudah benar.

Findings:

- id: F1
  severity: medium
  rule: DS-M07
  path: .agents/skills/frontend-forms/SKILL.md:93
  evidence: §6 kini membedakan penutupan otomatis dan manual. Checklist pada baris 123 masih menyebut `close only after success`, padahal `docs/DESIGN.md:679` mengizinkan penutupan manual saat hasil belum pasti setelah konfirmasi.
  fix: Ganti aturan penutupan di checklist dengan rujukan ke §6. Pertahankan keberhasilan simpan sebagai syarat penutupan otomatis di §6.

- id: F2
  severity: medium
  rule: FF06
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:36
  evidence: Contoh kini mengirim detail tanpa field ke pesan form. Namun, fallback pada baris 38 juga mengirim 429 dan 5xx biasa ke pesan form. FF06 dan tabel pada baris 47–48 mengarahkan kasus tersebut ke `errorAtom`, dengan pengecualian outcome layer untuk write S11. Diagram pada `frontend-forms/SKILL.md:16` masih menawarkan toast untuk detail tanpa field.
  fix: Arahkan fallback contoh dan baris 46 ke `errorAtom` sesuai FF06. Pertahankan pengecualian S11. Selaraskan diagram dengan pesan form untuk detail tanpa field.

- id: F3
  severity: low
  rule: "-"
  path: .agents/skills/frontend-forms/references/form-component.md:118
  evidence: Kalimat rujukan baru berisi 29 kata tanpa menghitung simbol panah. Batas kalimat deskriptif adalah 25 kata.
  fix: Pisahkan rujukan ke kedua baris `anti-patterns.md`. Pertahankan nama persis setiap baris.

Coverage: Delta c7a pada `2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae` dan kelima disposisi ronde 2. Saya memeriksa `frontend-auth/SKILL.md`, `frontend-forms/SKILL.md`, `form-component.md`, `server-errors-and-dialogs.md`, serta memastikan `form-hook.md` tidak berubah. Saya memeriksa perubahan `Resend rejections` di `client.md` langsung dari commit. Pemeriksaan silang mencakup Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, Writing standard, flow §2.0, §6.3, dan §7, serta sumber aturan, tes RBAC, dan indeks L305.

Limitations: `team:whoami` gagal membaca `origin/main`. Bukti review tersedia secara lokal. Pemeriksaan bersifat statis tanpa menjalankan tes atau gate.

## Dispositions

F1: accepted — `frontend-forms/SKILL.md` checklist: "Dialog: reset on open; close as §6 says".
F2: accepted — `server-errors-and-dialogs.md`: the example fallback goes to the `errorAtom` toast (FF06), and the 409/403/4xx-without-details row reads `errorAtom` toast (FF06); the SKILL diagram reads "unmapped detail → form message │ other → errorAtom toast". The S11 outcome-layer exception stays in the 5xx row.
F3: accepted — `form-component.md`: the pointer sentence is split in two.
