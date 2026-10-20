# Review — rust-turbo-flow, DESIGN (workflow docs), round 8 (extra round, user approved)

- Reviewed commit: 050bf272 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Task plan ekspor backend-only masih mencantumkan dependensi FE dan dokumen UI yang instruksi sebelumnya menyuruh hapus. Saya juga menemukan perbedaan kecil pada aturan URL unduhan untuk lingkungan lokal.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/export-csv/references/plan-rows.md:14
  evidence: Baris 4–5 menyatakan T6 backend-only hanya bergantung pada T3 dan menghapus dokumen FE UIT. Namun baris T6 masih mencantumkan `docs/testing/table-export-print-fe-uit.md` dan dependensi `T3, T5`; T5 adalah task FE.
  fix: Buat varian T6 backend-only yang menghapus dokumen FE UIT dan mengganti dependensi menjadi T3 saja.
- id: F2
  severity: low
  rule: -
  path: .agents/skills/file-upload/SKILL.md:81
  evidence: Ringkasan dan checklist hanya menyebut pemeriksaan `https:`. Detail di `references/frontend.md:58–60` dan implementasi `apps/web/src/features/qc/attachment/use.attachment.ts:44–46` juga mengizinkan `http:` saat halaman memakai `http:` untuk pengembangan lokal.
  fix: Samakan ringkasan dan checklist dengan aturan lengkap, termasuk pengecualian lokal tersebut.

Coverage: AGENTS.md, CLAUDE.md, product context, flow, prompt-review, delta round 8, lima skill lintas-track beserta referensinya, discovery, aturan OWASP dan S20–S26, konfigurasi izin, skrip workflow, kode ERP terkait, serta beberapa skill lama untuk memeriksa pengetahuan ERP yang dipindahkan.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan retrospektif terhadap skill lama yang dihapus terbatas pada bagian yang relevan dengan alur ERP dan skill pengganti.```

## Author dispositions

- F1 (medium) — accepted, fixed. The r7 fix changed only the intro text. `export-csv/references/plan-rows.md` now has a separate row T6b for a backend-only export (depends on T3, no FE UIT document); the intro points to it. The other drop/keep instructions in the cross-track plan rows were checked: only import T1 exists, fixed in r6.
- F2 (low) — accepted, fixed. `file-upload` summary row and checklist state the full protocol check: `https:`, or `http:` only when the page is `http:` (local dev), as in `references/frontend.md` and `use.attachment.ts`.
