# DESIGN review s2, round 2 (delta)

Reviewed commit: d3037ba247839c78b5e010c8337750a818744605 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Langkah parity masih bisa menjalankan mode yang salah di worktree FE. Syarat bukti keamanan dan penutupan temuan juga belum selaras dengan pemindai dan aturan workflow.

Findings:

- id: F1
  severity: medium
  rule: G2
  path: .agents/skills/frontend-verify/SKILL.md:34
  evidence: Instruksi di baris 27 meminta agen menjalankan setiap perintah. Blok tetap menjalankan `--strict`, sedangkan pilihan untuk worktree FE Full hanya muncul sebagai komentar setelahnya. `scripts/check-parity.ts:33–43` mengembalikan exit 1 jika rute BE belum tersedia dan strict parity menemukan modul FE tanpa pasangan.
  fix: Letakkan pilihan perintah sebelum blok. Gunakan `bun run check:parity` di worktree FE Full sebelum rute BE tersedia. Jalankan mode strict setelah merge.
- id: F2
  severity: medium
  rule: G3
  path: .agents/skills/frontend-code-review/SKILL.md:42
  evidence: Teks menyebut `Scope:`, nama skill, dan `Status: PASS`. `scripts/check-security-quality.ts:239–277` juga mewajibkan lokasi `docs/reviews/` serta label `Findings:`, `Remediation:`, dan `Re-review:`. Rekaman tanpa `Re-review:` dapat lolos checklist baru tetapi gagal di CI. Frasa “any change to `apps/web/src/`” juga mencakup tes, yang dikecualikan pemindai pada baris 37–40.
  fix: Rujuk format lengkap di `feature-execute` §4 dan batasi syarat CI pada source produksi. Nyatakan nama `-fe-security.md` sebagai aturan satu rekaman per gate di `frontend-code-review` dan `frontend-verify` langkah 7.
- id: F3
  severity: medium
  rule: G4
  path: .agents/skills/backend-security-review/SKILL.md:261
  evidence: Frasa “fixed, or accepted with a reason” memungkinkan temuan valid yang belum diperbaiki dianggap selesai. `docs/ai-development-flow.md:267–276,430` menetapkan bahwa temuan yang diterima harus diperbaiki, penolakan perlu bukti, dan temuan keamanan tinggi yang belum bisa ditutup menghentikan pekerjaan. Rujukan §2.1 hanya mengatur Fast.
  fix: Gunakan disposisi §7 untuk aturan `Status: PASS`. Nyatakan aturan kelanjutan Fast dari §2.1 dalam kalimat tersendiri. Selaraskan alasan G4 di ledger.
- id: F4
  severity: medium
  rule: S03
  path: .agents/skills/backend-security-review/SKILL.md:95
  evidence: Checklist menjadikan kecocokan nama field sebagai satu-satunya pemeriksaan. Katalog S03 di `.agents/skills/backend-dev-flow/references/rules.md:144` juga mengizinkan `OMIT_BODY`, yang dipakai di `apps/api/src/app.ts:77–84`. Selain itu, `serializeLogValue` mengembalikan nilai tanpa pemeriksaan key pada kedalaman lebih dari lima. Field rahasia yang memenuhi aturan nama masih dapat tercatat. `apps/api/src/lib/logger.ts:20–29`.
  fix: Periksa bahwa penyamaran benar-benar berlaku pada kedalaman field, atau bahwa `OMIT_BODY` mengecualikan body rute tersebut.
- id: F5
  severity: low
  rule: G15
  path: .agents/skills/frontend-security-review/SKILL.md:16
  evidence: Urutan gate sudah benar, tetapi “each with its tests” menyiratkan setiap task membutuhkan tes. Task presentasi dapat memenuhi `Verification` dengan bukti visual sesuai `docs/conventions/testing-policy.md:22,36–39`. Ledger memakai frasa “after the task tests” untuk aturan yang sama.
  fix: Gunakan “after each task passes its `Verification`” di posisi gate dan ledger.
- id: F6
  severity: low
  rule: ASD-STE100
  path: .agents/skills/backend-code-review/SKILL.md:44
  evidence: Kalimat yang memuat rujukan baru ke item 6 memiliki 31 kata. `AGENTS.md` bagian Writing standard membatasi kalimat deskriptif hingga 25 kata. Rujukan ke item 6 sendiri sudah benar.
  fix: Pisahkan aturan untuk reviewer dari instruksi bagi penulis untuk menjalankan pemeriksaan dan menyertakan hasilnya.

Coverage: Saya memeriksa 10 file dalam delta S2, perubahan G4 dan G15 di ledger, plan mini, audit §A, serta disposisi putaran 1. Saya mencocokkan rujukan dengan aturan workflow dan kode queue, scheduler, logger, OIDC, runner tes, migrasi, parity, pemindai keamanan, dan helper browser. Penolakan terkait frontmatter `backend-verify` tercatat sebagai tindak lanjut di luar cakupan.

Limitations: Pemeriksaan statis pada commit `d3037ba247839c78b5e010c8337750a818744605`. Saya tidak menjalankan tes atau gate sesuai instruksi. `origin/main` tidak tersedia untuk verifikasi posisi tim.
## Dispositions

F1: accepted — `frontend-verify` states the parity choice before the code block (Full `fe` worktree before the `be` merge: `bun run check:parity`; enum mismatches still fail; strict after the merge) and the block keeps only the strict line.
F2: accepted — `frontend-code-review` step 2 requires the `-fe-security.md` record for production source under `apps/web/src/` (one record per gate, flow §7) and points to `feature-execute` §4 step 1 for the format and labels (`Scope:`, `Findings:`, `Remediation:`, `Re-review:`, `Status: PASS`). The partial label list was removed. `frontend-verify` step 7 already names the `-fe-security.md` file for production source.
F3: accepted — `backend-security-review`: PASS only when every finding has a flow §7 disposition (accepted and fixed, or rejected with evidence). The Fast continuation rule of flow §2.1 is its own sentence.
F4: accepted — `backend-security-review` checklist: a secret field name has one `SENSITIVE_WORDS` word at nesting depth 5 or less, otherwise the route is in `OMIT_BODY` (S03).
F5: accepted — `frontend-security-review` position line: "after each task passes its `Verification`" (testing policy allows visual evidence for presentation tasks).
F6: accepted — `backend-code-review` step 4 sentence split into short sentences.
LEDGER: replace the G15 reason with "G15 (fixed in round 1: the FE gate runs after each task passes its `Verification`, as flow §3 and `feature-execute` §4)". Replace the G4 reason with "G4: `Status: PASS` when every finding has a flow §7 disposition (accepted and fixed, or rejected with evidence); the Fast continuation rule of flow §2.1 stays a separate sentence."
