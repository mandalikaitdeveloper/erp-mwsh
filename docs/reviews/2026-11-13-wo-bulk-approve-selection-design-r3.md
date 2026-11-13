# DESIGN review r3 — wo-bulk-approve-selection

Reviewed commit: 9c591b36
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session, r1 and r2 records attached)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Disposisi r2 sudah tercermin dalam desain, termasuk batas 100 WO dan print host tanpa fallback untuk Purchase. Satu aturan seleksi tabel belum tercakup, dan dua label aksi baru masih berbahasa Inggris.

Findings:
- id: F1
  severity: medium
  rule: FU10
  path: docs/modules/purchase/wo-single-approval/ui.md:52-53
  evidence: Desain hanya menyebut seleksi direset saat periode atau kategori berubah. Panel juga memiliki pencarian dan filter status (`candidates-list.tsx:75-87`); aturan tabel meminta seleksi dihapus saat pencarian atau filter berubah (`frontend-design/references/list-and-table.md:14`). Contoh: pengguna memilih baris, mengubah filter status, lalu menjalankan cetak atau approve atas pilihan tersembunyi.
  fix: Nyatakan bahwa seleksi direset saat pencarian atau filter status berubah, selain saat periode atau kategori berubah.
- id: F2
  severity: low
  rule: FU08
  path: docs/modules/purchase/wo-single-approval/ui.md:14-16
  evidence: Label aksi baru “Approve n WO” dan “Review approval WO” ditetapkan sebagai teks UI, padahal FU08 mengharuskan teks yang terlihat pengguna berbahasa Indonesia.
  fix: Ganti dengan label aksi berbahasa Indonesia dan gunakan secara konsisten di Recommendation serta Purchase Draft.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README.md, ui.md, bagian Bulk WO approval di flow.md, jalur bulk di api.md, Codebase findings, AC24–AC25, AC46–AC47, dan tabel SOP decisions; aturan frontend, docs/DESIGN.md, frontend-design dan referensi tabel/aksi; L057, print-report/SKILL.md dan references/frontend.md; kode seleksi dan DataTable, alur Recommendation pada commit 74ee3a29, serta seluruh jalur print Purchase yang diminta. Disposisi r2 F1–F3 diverifikasi; skenario 101 baris didukung oleh seleksi lintas halaman dan permintaan dibatasi 100 baris.

Limitations: CodeGraph tidak tersedia karena checkout tidak memiliki indeks; kode diperiksa langsung. Plan belum ada sesuai konteks dan tidak dianggap blocker. Tes dan gate tidak dijalankan sesuai instruksi.
## Dispositions

- F1 accepted. The Purchase Draft selection clears on a period, category, search, status filter, or sort change (ui.md, AC24), per `frontend-design/references/list-and-table.md:14`. Paging keeps it.
- F2 accepted. The labels are Indonesian in both files: "Setujui n WO", "Tinjau persetujuan WO", "Konfirmasi persetujuan Work Order" (FU08, `docs/DESIGN.md:635`).
