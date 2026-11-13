# PLAN review r1 — wo-bulk-approve-selection

Reviewed commit: 3d8f464e
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Ada empat temuan medium pada urutan pembersihan komponen, pembagian layer, dan verifikasi acceptance. Dokumen dan kode yang diperlukan tersedia; saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Task rules §1
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:30
  evidence: T5 menggabungkan `hooks + ui` dalam satu tugas dan mencakup hook, state, komponen, serta toolbar. Aturan plan menetapkan satu tugas untuk satu layer dan satu track.
  fix: Pisahkan pekerjaan hook dan UI Recommendation menjadi tugas berbeda dengan dependensi yang sesuai.

- id: F2
  severity: medium
  rule: feature-plan Ownership rules; L103
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:29
  evidence: T4 menghapus ekspor `bulk-approve.tsx`, tetapi pemanggil Recommendation di `recommendation-columns.tsx:17-18` baru diubah pada T5, yang bergantung pada T4. Pemanggil Purchase di `table/columns.tsx:6-7` baru diubah pada T7, yang juga bergantung pada T4. Verifikasi T4 hanya menjalankan tes dialog baru.
  fix: T4 hanya tambahkan dialog bersama. Pindahkan penghapusan ekspor ke tugas setelah T5 dan T7, atau tambahkan tugas pembersihan setelah kedua pemanggil diperbarui.

- id: F3
  severity: medium
  rule: feature-plan Task rules; docs/conventions/testing-policy.md
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:33
  evidence: Verifikasi T8 berisi “links resolve; status `implemented`” dan “Postman N/A”, tetapi tidak mencantumkan perintah. Aturan plan meminta Verification berupa perintah atau `visual: <screen>`.
  fix: Cantumkan pemeriksaan dokumentasi yang dapat dijalankan, termasuk link check dan `git diff --check`.

- id: F4
  severity: medium
  rule: feature-plan Checklist; AC46
  path: docs/plans/2026-11-13-wo-bulk-approve-selection.md:32
  evidence: AC46 mensyaratkan tiga baris terpilih beserta totalnya. Verifikasi T7 menyebut tes “Cetak terpilih prints 3 rows”, tanpa memeriksa bahwa total cetak hanya menjumlahkan tiga baris pilihan.
  fix: Tambahkan pemeriksaan pada tes cetak terpilih untuk total baris yang dipilih.

Coverage: AGENTS.md, CLAUDE.md, product context, alur pengembangan §6.3, skill feature-plan, prompt-review, README dan ui.md pada desain yang disetujui, plan penuh, catatan DESIGN r1–r4, frontend rules, testing policy, print-report dan referensi frontend; kode Purchase candidates, PO print/detail, Forecast RM, DataTable, print host, table-report, host HTML, serta konfigurasi Vitest. Saya memeriksa keberadaan jalur tes yang disebut: jalur baru ditandai `new`, jalur pindahan memiliki sumber saat ini, dan jalur lainnya tersedia.

Limitations: Tes, gate, browser check, dan perintah verifikasi tidak dijalankan sesuai instruksi.
## Dispositions

- F1 accepted. T5 keeps the Recommendation hooks (`test:logic`); the new T9 holds the Recommendation UI (`test:ui`, visual) and depends on T4 and T5.
- F2 accepted. T4 only adds the shared dialog. The new T10 removes the old bulk exports after T7 and T9 drop their callers, with an `rg` check and the web typecheck.
- F3 accepted. T8 runs a scratch link checker in `/tmp/wo-bulk-approve-selection/` (flow §8.1), `git diff --check`, and an `rg` for leftover `planned (` placeholders. The repo has no docs link script.
- F4 accepted. The T7 test asserts that the print gets exactly the 3 selected rows and that the printed totals equal the totals of those rows.
