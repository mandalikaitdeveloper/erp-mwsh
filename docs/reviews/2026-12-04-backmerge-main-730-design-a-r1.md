# DESIGN review — back-merge main #730 into staging, slice a, round 1

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 30dcc634b · Fix commit: 419e664da
Prompt: /tmp/skills-compaction/bm-prompt-a-r1.txt · Files: /tmp/skills-compaction/bm-files-a.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Kondisi pencatatan scan untuk hotfix berubah, dan review frontend bisa memakai `origin/main` saat ref staging tidak tersedia. Beberapa checklist juga bertentangan dengan aturan yang dirujuk. Pemeriksaan posisi memicu `git fetch` internal yang gagal. Review dilanjutkan dari commit dan diff lokal.

Findings:
- id: F1
  severity: medium
  rule: flow §2.0.2
  location: .agents/skills/backend-code-review/references/gate-protocol.md:87
  problem: Staging meminta baris `Security:` hanya untuk pekerjaan yang memakai `bug-fix`. Protokol gabungan mewajibkannya untuk setiap hotfix. Flow §2.0.2 butir 3 mempertahankan alur jenis pekerjaan asal, jadi hotfix fitur atau refactor bisa berjalan tanpa laporan bug.
  fix: Pulihkan kondisi `bug-fix` pada langkah 6. Simpan hasil scan semua pekerjaan di `Re-review:`.
- id: F2
  severity: medium
  rule: flow §2.0.1
  location: .agents/skills/frontend-security-review/SKILL.md:35
  problem: Perintah penentuan cakupan langsung memakai `base-branch.ts`. Jika `origin/staging` belum tersedia, `scripts/base-branch.ts:21` mengembalikan `origin/main` untuk cabang non-hotfix. Langkah fetch di protokol muncul setelah cakupan review ditetapkan.
  fix: Pastikan ref basis PR tersedia sebelum menetapkan cakupan. Untuk review baca-saja, gunakan diff berbasis staging yang disediakan penulis.
- id: F3
  severity: medium
  rule: S24
  location: .agents/skills/backend-auth/SKILL.md:25
  problem: Daftar endpoint publik hanya menyebut `/api/auth/*` dan `/health`. S24 di `security.md:380` juga mencakup provider `/api/oidc`, termasuk discovery dan JWKS yang publik.
  fix: Ganti daftar lokal dengan rujukan ke S24. Pertahankan petunjuk autentikasi klien integrasi.
- id: F4
  severity: medium
  rule: FS01
  location: .agents/skills/frontend-security-review/SKILL.md:51
  problem: Checklist meminta tiga lapisan izin pada setiap layar baru atau berubah. `frontend-auth` Checklist B baris 111–116 memakai shell guard saja untuk layar `me/` dan mengecualikan kontrol baca lookup global dari gate tersendiri. Baris 56 juga meminta `requirePerm` pada route yang dikecualikan S01.
  fix: Batasi persyaratan tiga lapisan pada layar yang memerlukan izin. Rujuk pengecualian Checklist B dan S01 langsung dari kedua butir.
- id: F5
  severity: medium
  rule: S25
  location: .agents/skills/backend-security-review/SKILL.md:165
  problem: Checklist menyatakan perubahan key mencabut refresh token akun. S25 di `security.md:407` mengaitkan pencabutan token akun dengan reset kata sandi, perubahan kata sandi, dan perubahan role akun. `integration-client.service.ts:374` mencabut key integrasi secara terpisah.
  fix: Pisahkan pemeriksaan pencabutan sesi akun dari pemeriksaan bahwa key integrasi yang dicabut menghasilkan 401.
- id: F6
  severity: low
  rule: S08
  location: .agents/skills/backend-dev-flow/references/rules/security.md:114
  problem: Rujukan `dependencies.md` mengarah ke direktori `references/rules/`, yang tidak memiliki file itu. Bagian `Audit ignores` ada di `references/dependencies.md:6`.
  fix: Ubah rujukan menjadi `../dependencies.md` → `Audit ignores`.
- id: F7
  severity: low
  rule: Writing standard §8
  location: .agents/skills/backend-dev-flow/references/rules/security.md:156
  problem: Langkah 5 menggabungkan pemeriksaan replay dan penulisan efek dalam satu kalimat, padahal penulisan bergantung pada hasil pemeriksaan.
  fix: Pisahkan pemeriksaan replay dan penulisan efek. Pertahankan urutan lock sesuai operasi.
- id: F8
  severity: low
  rule: Writing standard §8
  location: .agents/skills/backend-security-review/SKILL.md:29
  problem: Satu kalimat meminta fetch lalu scan. Scan bergantung pada ref yang diambil oleh fetch.
  fix: Gunakan dua kalimat perintah atau rujuk langkah fetch dan scan di protokol bersama.
- id: F9
  severity: low
  rule: Writing standard §8
  location: .agents/skills/backend-code-review/references/gate-protocol.md:99
  problem: Instruksi O7 menggabungkan scan dan pencatatan hasil. Baris 101 menggabungkan perubahan file dan commit. Baris 105 menggabungkan perbaikan, pemeriksaan akhir, dan penutupan worker.
  fix: Tulis satu kalimat untuk setiap tindakan. Pertahankan urutan dan pelaksana tiap langkah.

## Dispositions

Scope rule: a finding is in scope when the merge changed the cited text or lost a rule of a parent.

| Finding | Disposition |
|---|---|
| F1 | fixed: step 6 limited to a bug-fix job (gate-protocol.md) |
| F2 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F3 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F4 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F5 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F6 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F7 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F8 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F9 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |

Candidate lessons: none. The accepted findings were one-step port slips that this review caught.
