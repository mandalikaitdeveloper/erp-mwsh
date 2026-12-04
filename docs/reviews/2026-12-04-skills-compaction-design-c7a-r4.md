# DESIGN review c7a, round 4 (delta)

Reviewed commit: 06bfcea923eccd8c351bbd83d38de6b89dfe56c8 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Rujukan penutupan dialog mengarah ke bagian yang salah. Contoh toast sudah mengikuti FF06 untuk error biasa, tetapi masih mencakup hasil penyimpanan S11 yang belum pasti. Kedua rujukan anti-pattern idempotensi cocok dengan sumbernya.

Findings:
- id: F1
  severity: medium
  rule: DS-M07
  path: .agents/skills/frontend-forms/SKILL.md:123
  evidence: Rujukan `§6` mengarah ke bagian `Destructive actions` pada baris 98. Aturan penutupan otomatis dan manual ada di `references/server-errors-and-dialogs.md:60`, bagian `Forms in dialogs`.
  fix: Sebutkan file dan bagian `Forms in dialogs` secara eksplisit pada checklist.
- id: F2
  severity: medium
  rule: FS12
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:38
  evidence: Contoh mengirim setiap `Error` yang tidak dipetakan ke `errorAtom`. Baris 46 juga mencakup 4xx tanpa body, yang FS12 klasifikasikan sebagai hasil belum pasti untuk write S11. Pengecualian pada baris 48 hanya tercantum untuk 5xx dan gangguan jaringan.
  fix: Batasi contoh dan tabel fallback ke penanganan error biasa. Arahkan write S11 ke `Mutation outcome states` sebelum memilih pesan atau toast.
- id: F3
  severity: low
  rule: "-"
  path: .agents/skills/frontend-forms/SKILL.md:123
  evidence: Checklist baru menggabungkan instruksi reset saat dialog dibuka dan instruksi penutupan. Keduanya berlaku pada waktu berbeda menurut `references/server-errors-and-dialogs.md:64`.
  fix: Tulis reset dan rujukan penutupan sebagai dua kalimat.

Coverage: Delta c7a putaran 4 pada `06bfcea923eccd8c351bbd83d38de6b89dfe56c8` dan ketiga disposisi putaran 3. Saya memeriksa tiga file `frontend-forms` yang berubah dan memverifikasi status `frontend-auth/SKILL.md` serta `form-hook.md`. Pemeriksaan silang mencakup plan mini bagian Brief, Design, Decisions, dan Ledger, audit §B C1–C30, Writing standard, flow §2.0 dan §7, serta sumber FF06, FS12, DS-M07, dan kedua anti-pattern idempotensi.

Limitations: `team:whoami` gagal membaca `origin/main`. Bukti lokal cukup untuk review delta. Pemeriksaan bersifat statis tanpa menjalankan tes atau gate.

## Dispositions

F1: accepted — `frontend-forms/SKILL.md` checklist names `references/server-errors-and-dialogs.md` → Forms in dialogs for the close rules (not SKILL §6, which is Destructive actions).
F2: accepted — `server-errors-and-dialogs.md` § 5: an S11 write first goes through `client.md` → Mutation outcome states; the catch example and fallback table apply to other writes. The 4xx-without-details row notes the FS12 classification for S11 writes.
F3: accepted — the checklist splits "reset the form when the dialog opens" and the close pointer into two items.
