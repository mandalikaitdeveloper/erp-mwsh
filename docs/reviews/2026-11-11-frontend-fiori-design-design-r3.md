# Frontend design skill (Fiori conventions) — DESIGN review r3 (fix diff)

Date: 2026-11-11
Stage: DESIGN (workflow-docs review, flow §2.0)
Reviewed commit: c64d39c5 (branch `docs/frontend-fiori-design`, base `94d93237`)
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI 0.167.0, `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-11-11)
Target: the fix diff `git diff 17b4ddd6..c64d39c5` and the round 1 and round 2 records.

## Reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Empat temuan ronde 2 tertutup. F13 masih terbuka karena wireframe mengajarkan “Simpan” untuk create. Tidak ditemukan kontradiksi baru lainnya dalam cakupan pemeriksaan.

Round 2 findings: F11 closed | F12 closed | F13 open: label create pada wireframe belum selaras | F20 closed | F21 closed

Findings:

- id: F13
  severity: medium
  rule: DS-W01
  path: .agents/skills/frontend-design/references/floorplans.md:80
  evidence: Wireframe masih menyatakan “Footer bar with Simpan / Batal (edit and create only)”. Sebaliknya, baris 110–111 menetapkan create verb untuk objek baru. docs/DESIGN.md:657–659 dan docs/design.rules.json:532 juga mewajibkan “Tambah” atau “Buat” untuk create. Implementasi yang menyalin wireframe masih akan melanggar DS-W01.
  fix: Selaraskan wireframe: edit memakai “Simpan”; create memakai “Tambah” atau “Buat”; keduanya menyediakan “Batal”.

Coverage: Seluruh fix diff dan catatan R1/R2 diperiksa. Seluruh frontend-design/SKILL.md dan tujuh referensinya diperiksa. DS-B01, DS-M02, DS-W01, DS-W02, DS-W04, dan DS-O05 dibandingkan dengan DESIGN.md serta JSON. Pemeriksaan silang mencakup frontend-ui beserta components/data-table, frontend-forms beserta seluruh referensinya, frontend-route beserta template formulir, dan seluruh frontend-dev-flow/references/rules.md. Bagian terkait pada frontend-code-review, token, dan referensi rute turut diperiksa.

Limitations: Tinjauan statis berdasarkan diff tersimpan dan berkas tersedia. Git, tes, gate, dan browser tidak dijalankan. Tidak ada berkas yang diubah, dibuat, atau dihapus.
```

## Dispositions

- F13 (medium, DS-W01 in the object page wireframe): **accepted and fixed**. The wireframe in
  `floorplans.md` now reads "finishing action + Batal", with "Simpan" for edit and "Tambah" or
  "Buat" for create. Two lines in `object-and-form.md` that said "the save action" for both modes
  now say "the finishing action", or "Simpan" where only the edit of a section is meant. A grep
  for "Simpan" in the skill, `docs/DESIGN.md`, and `docs/design.rules.json` shows no other line
  that gives "Simpan" to a create form.

Verdict of the round: REVISE (0 high, 1 medium, 0 low). Round 4 reads the fix diff of this round.
