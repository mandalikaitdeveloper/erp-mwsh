# DESIGN review c3b, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/frontend-code-review/SKILL.md
- .agents/skills/frontend-security-review/SKILL.md
- .agents/skills/frontend-testing/SKILL.md
- .agents/skills/frontend-testing/references/patterns.md
- .agents/skills/frontend-verify/SKILL.md
- docs/testing/browser-ui.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Slice c3b mengarahkan pengecualian S01 ke aturan pengujian dan memperluas batas jumlah temuan ke review frontend. Prosedur verifikasi juga kehilangan kondisi berhenti saat bukti keamanan sudah cocok dan kewajiban memeriksa tiga state data-fetching.

Findings:
- id: F1
  severity: medium
  rule: S01
  path: .agents/skills/frontend-security-review/SKILL.md:16
  evidence: `testing.md` → T02 menjelaskan pengujian untuk dua pengecualian. Definisi route yang memenuhi syarat ada di `rules/security.md:32–44`.
  fix: Arahkan pointer pengecualian ke `rules/security.md` → S01. Gunakan T02 untuk merujuk pengujiannya.

- id: F2
  severity: medium
  rule: L012
  path: .agents/skills/frontend-code-review/SKILL.md:132
  evidence: Pointer baru menerapkan batas 10 temuan per bagian dari `gate-protocol.md:43`. `.agents/prompt-review.md:180–184` mewajibkan reviewer melaporkan setiap temuan dalam satu balasan.
  fix: Gunakan aturan semua temuan untuk review independen. Batasi aturan `10+` pada format ringkasan yang memang menggunakannya.

- id: F3
  severity: medium
  rule: C11
  path: .agents/skills/frontend-verify/SKILL.md:66
  evidence: Diff baris 196 menghapus kondisi berhenti jika `Re-review:` sudah cocok dengan hasil scan pertama. `gate-protocol.md:76–81` masih memerintahkan pembaruan dan commit sebelum pemeriksaan hasil ulang.
  fix: Tambahkan kondisi berhenti pada scan pertama yang PASS dan cocok dengan `Re-review:`. Pertahankan pemeriksaan hasil pada scan ulang.

- id: F4
  severity: medium
  rule: C20, FQ06
  path: docs/testing/browser-ui.md:7
  evidence: C20 menunjuk dokumen ini sebagai pemilik browser gate. Baris 7 tetap menunjuk balik ke skill, sementara baris 12 memberi perintah startup tersendiri. Perintah itu memakai port 3001 dari `apps/web/package.json:9`. `frontend-testing/SKILL.md:128–152` mewajibkan persetujuan dan port worktree dengan `--strictPort`.
  fix: Tempatkan persetujuan dan prosedur setup di satu bagian kanonis. Pertahankan batas worktree serta perintah yang berlaku untuk setiap konteks.

- id: F5
  severity: medium
  rule: C20
  path: docs/testing/browser-ui.md:32
  evidence: Diff baris 290–291 mewajibkan pemeriksaan error, loading, dan empty untuk UI data-fetching. Kalimat baru hanya menyatakan bahwa UI memiliki ketiga state tersebut. `docs/conventions/testing-policy.md:69–71` membatasi pemeriksaan pada state yang disentuh perubahan.
  fix: Nyatakan bahwa verifikasi UI data-fetching selalu mencakup error, loading, dan empty.

- id: F6
  severity: low
  rule: C25
  path: .agents/skills/frontend-verify/SKILL.md:88
  evidence: Diff baris 211 menyebut hit dari `--all` sebagai `report only`. Header `scripts/verify-greps.ts:12` hanya menyebut audit dan hit lama yang diperkirakan. Runner tetap keluar dengan kode 1 saat ada hit (`:237–240`).
  fix: Simpan ketentuan `report only` di bagian kanonis yang menjelaskan `--all`.

- id: F7
  severity: low
  rule: C27
  path: .agents/skills/frontend-verify/SKILL.md:170
  evidence: Diff baris 240 meminta laporan verify mencantumkan `Fold due: N active lessons` saat `check` memperingatkan. `gate-protocol.md:45–46` hanya mengatur `Lessons:`. Warning masih diatur untuk laporan close-out di `lessons-learned/SKILL.md:62–74`.
  fix: Pertahankan aturan pelaporan warning yang tersedia saat verify. Rujuk prosedur close-out untuk pemeriksaan sekali per pekerjaan.

- id: F8
  severity: low
  rule: C25
  path: .agents/skills/frontend-verify/SKILL.md:17
  evidence: Diff baris 172–173 meminta laporan menyebut bukti mana yang dipakai ulang setelah koreksi kecil. `testing-policy.md:114–119` membahas pemisahan hasil full suite lama dari hasil inkremental baru. Pemakaian ulang hasil satu langkah gate juga tercakup dalam aturan lama.
  fix: Minta laporan menyebut setiap langkah yang memakai bukti lama di bagian bounded verification kanonis.

- id: F9
  severity: low
  rule: C11
  path: .agents/skills/frontend-security-review/SKILL.md:187
  evidence: Template lama menunjukkan path feature dan route dalam `Scope:` serta meminta daftar temuan bernomor. `gate-protocol.md:63–69` hanya meminta path `apps/web` dan daftar temuan umum.
  fix: Simpan rincian format frontend di bagian evidence kanonis.

- id: F10
  severity: low
  rule: C11
  path: .agents/skills/frontend-code-review/SKILL.md:132
  evidence: Diff baris 54 menetapkan frasa `No issues found`. `gate-protocol.md:44` mempertahankan laporan satu baris dan status gate, tetapi menghapus frasa yang ditentukan.
  fix: Pertahankan frasa laporan tersebut di aturan kanonis.

- id: F11
  severity: low
  rule: C20
  path: docs/testing/browser-ui.md:4
  evidence: Diff baris 254–255 menunda dokumen design system formal sampai keputusan visual disetujui. `docs/DESIGN.md:161–179` menjelaskan status dan otoritas versi yang ada, tanpa mencatat kondisi persetujuan tersebut.
  fix: Pertahankan kondisi persetujuan di dokumen pemilik atau catat keputusan pengguna yang menggantikannya.

- id: F12
  severity: low
  rule: ASD-STE100 6–8
  path: .agents/skills/frontend-verify/SKILL.md:17
  evidence: Kalimat tersebut berisi 26 kata. Kalimat prosedural di `browser-ui.md:46–48` berisi 21 kata. `browser-ui.md:15–16` dan `frontend-security-review/SKILL.md:187–188` menggabungkan tindakan berurutan. Kalimat gabungan di `gate-protocol.md:8–9`, `:24`, `:75`, `:79`, dan `:81` juga memuat lebih dari satu instruksi.
  fix: Pendekkan kalimat deskriptif hingga 25 kata. Pecah tindakan berurutan menjadi instruksi terpisah dengan maksimal 20 kata.

Coverage: Seluruh 317 baris diff c3b dan keenam file slice. Plan mini bagian Brief, Design, Decisions, dan Ledger, serta audit §B C1–C30. Rujukan yang diperiksa mencakup Writing standard, flow §§1, 2.1, 5, 6.2, dan 7, aturan S01 dan T02, protokol gate, kebijakan pengujian, skrip browser dan verifikasi, serta prosedur close-out.

Limitations: `team:whoami` gagal memverifikasi status tim dari `origin/main`. Bukti lokal untuk slice tersedia pada commit `9826d9023678392a87af502f8c237de577b16a38`. Tidak ada tes atau gate yang dijalankan.

## Dispositions

F1: accepted — `frontend-security-review` S01 pointer now names `rules/security.md` → S01 for the exceptions and `rules/testing.md` → T02 for their tests.
F2: accepted — same fix as c3a F3: cross-family gate reviewers report every finding; the "10+" cut is backend-only outside a gate.
F3: accepted — `gate-protocol.md` scan loop step 6: "If `Re-review:` already holds this PASS output, stop" (the base frontend-verify stop condition).
F4: accepted — `docs/testing/browser-ui.md` Setup step 1 now says: get the yes and set up the worktree ports as `frontend-testing` → Browser and E2E gate says. The stand-alone `bun run dev` step is gone.
F5: accepted — `browser-ui.md`: "Always verify the error, loading, and empty states of a data-fetching UI."
F6: accepted — `frontend-verify` Step 6 note restores "`--all` audits every line; legacy hits are expected, so report them only."
F7: accepted — `Fold due` rule restored in `gate-protocol.md` Report rules (shared with c3a F12).
F8: accepted — reused-evidence rule restored in `gate-protocol.md` Report rules (shared with c3a F13).
F9: accepted — template `Scope:` example and numbered `Findings:` list restored in `gate-protocol.md`.
F10: accepted — "No issues found" restored (shared with c3a F11).
F11: rejected — the base condition ("formal design system document deferred until the visual decision is approved") is obsolete: `docs/DESIGN.md` is that document and owns the visual rules now; `browser-ui.md` line 4 cites it.
F12: accepted — bounded-verification sentence split in both verify skills; `browser-ui.md` RTL sentence split; `frontend-security-review` evidence sentence split; `gate-protocol.md` sentences split (see c3a F16).
