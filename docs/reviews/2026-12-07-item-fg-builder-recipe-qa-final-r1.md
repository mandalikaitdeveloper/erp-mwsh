# QA final review r1 — item FG Builder recipe (F2)

Reviewed commit: 9e322810c · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium (start bundle)

Verdict: REVISE  
Summary: [Certain] Kode yang ditinjau konsisten dengan aturan izin sebelum write, satu version bump, penolakan `NEW_LAUNCHING`, urutan lock, dan line ID. Laporan QA belum memenuhi standar bukti yang diwajibkan: beberapa baris white-box tidak menyebut path lengkap atau judul tes persis, dan bukti black-box merujuk ke lokasi di luar direktori QA yang ditentukan.

Findings:
- id: F1
  severity: medium
  rule: QA README — White box testing
  path: docs/qa/2026-12-07-item-fg-builder-recipe.md:47
  evidence: WB2 menyebut `item.shared.ts:569` dan judul tes berakhiran `…`; WB5–WB7 juga memakai nama file tanpa path lengkap atau judul tes elipsis pada baris 50–52. WB8–WB9 memakai deskripsi umum seperti “Tinjau cases” dan “UI AC119”, bukan judul tes yang dapat dicocokkan. Aturan QA meminta `path:line` dan nama file serta judul tes yang membuktikan tiap BR. Berkas tes berisi judul persis, misalnya `AC119: \`recipe\` with the status NEW_LAUNCHING answers 422 and the item does not change` di `apps/api/src/test/item/fg/builder-recipe.test.ts`.
  fix: Lengkapi setiap baris white-box dengan path penuh, baris kode yang ada, path berkas tes, dan judul tes persis.
- id: F2
  severity: medium
  rule: QA README — Black box testing
  path: docs/qa/2026-12-07-item-fg-builder-recipe.md:21
  evidence: BB1–BB13 dan BB22 merujuk screenshot di `/var/folders/...`; BB5 dan BB10–BB17 merujuk `qa-bb.out` di `/tmp` sebagaimana dijelaskan bagian Environment. QA README mensyaratkan screenshot, harness, dan state disimpan di `.design-board/qa/<topic>/`, bukan `/tmp`.
  fix: Simpan bukti black-box di `.design-board/qa/item-fg-builder-recipe/` dan perbarui rujukan laporan ke lokasi tersebut.

Coverage: AGENTS.md, `docs/qa/README.md`, seluruh plan dan ledger, laporan QA, semua review terkait, bagian F2 dokumen recipe dan pointer F2 item, serta diff final yang disediakan. Saya mencocokkan coverage AC/BR, disposisi temuan, dan spot-check izin, version bump, `NEW_LAUNCHING`, urutan lock, serta line ID.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak memverifikasi keberadaan file screenshot atau output `qa-bb.out` di luar workspace.
## Dispositions

- F1: accepted. Every WB row names full paths, existing lines, the test file path, and exact test titles; BB evidence rows name exact titles too.
- F2: accepted. Screenshots, the black-box script, its output, and the data script are copied to `.design-board/qa/item-fg-builder-recipe/`; the report points there.

# QA final review r2

Reviewed commit: 1a08b54b8 (delta 9e322810c..1a08b54b8) · same reviewer

Verdict: APPROVED  
Summary: [Certain] Temuan F1 dan F2 dari r1 sudah diperbaiki. Semua baris WB mencantumkan path kode yang ada dan judul tes yang cocok persis; bukti BB yang dirujuk berada di folder yang diminta. Tidak ada temuan baru berkeparahan tinggi di luar delta.

Findings:
- None

Coverage: Memeriksa diff yang disediakan, disposisi F1/F2, setiap baris WB beserta path dan judul tes, serta isi `.design-board/qa/item-fg-builder-recipe/` dengan `ls`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi.
QA final review closed: APPROVED in round 2.
