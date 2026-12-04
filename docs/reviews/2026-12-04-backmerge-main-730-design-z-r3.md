# DESIGN review — back-merge main #730 into staging, slice z (all round-2 fixes), round 3

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 295352082 (delta 419e664da..295352082) · Fix commit: b1ce389eb
Prompt: /tmp/skills-compaction/bm-prompt-z-r3.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Enam dari tujuh perbaikan ronde 2 memenuhi aturan masing-masing pada `295352082`. Panduan L392 masih mengizinkan batching dan mewajibkan tipe array yang terlalu sempit. Kalimat Fast path melampaui batas 25 kata.

Findings:

- id: F1  
  severity: medium  
  rule: L392  
  location: .agents/skills/export-csv/references/table-report-core.md:138  
  problem: Baris baru melarang loop batch, tetapi baris 119 masih menghitung per 1.000 ID. Baris 122 membaca per batch, dan baris 136 masih mengizinkan batch ID. Jumlah statement tetap bertambah seiring jumlah ID.  
  fix: Ubah contoh agar count dan pembacaan memakai statement set-based dengan jumlah tetap. Hapus opsi batch ID dari panduan D09 untuk `reportRows`.

- id: F2  
  severity: medium  
  rule: L392  
  location: .agents/skills/export-csv/references/table-report-core.md:138  
  problem: Instruksi baru mewajibkan `ANY(...::text[])` untuk semua permintaan `SELECTED`. Kontrak bersama juga mendukung ID numerik, sesuai `packages/shared/src/report/report.schema.ts:9`.  
  fix: Wajibkan satu operasi set-based atas seluruh ID per statement. Jadikan `ANY` contoh dan sesuaikan tipe array dengan tipe kolom.

- id: F3  
  severity: low  
  rule: Writing standard §§7, 18  
  location: AGENTS.md:194  
  problem: Definisi Fast path dan daftar pemicunya membentuk satu kalimat deskriptif sepanjang 52 kata. Batasnya 25 kata.  
  fix: Tulis definisi Fast dalam satu kalimat pendek. Pindahkan semua pemicu ke daftar ringkas berjudul `Fast exclusions`. Pertahankan ukuran file maksimal 32.768 byte.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | rejected: out of scope. The conflict between L392 and the batch template (C05, batches of 1,000 ids) exists on staging before the merge: `export-csv/SKILL.md` lines 77 and 121 at origin/staging use batches, and §2 cites L392. It needs a design decision. Listed for a follow-up |
| F2 | fixed: the round-2 sentence with `ANY(...::text[])` is removed; the L392 bullet holds the lesson text only |
| F3 | rejected: out of scope. The Fast path sentence has the same shape at origin/staging; a list form does not fit the AGENTS.md budget (32764 of 32768 bytes). Listed for a follow-up |

Candidate lessons: none. The round-2 fix went past the lesson text; reverted here.
