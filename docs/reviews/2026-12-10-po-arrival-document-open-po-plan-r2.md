# PLAN review r2 — po-arrival-document-open-po

- Reviewed commit: 6a64b8d75 (delta 261f1a49d..6a64b8d75)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** F2–F5 sudah diperbaiki. Penolakan F1 berlaku: flow §6.2 mengizinkan error pada caller yang diserahkan, dan ownership menempatkan `apps/api/prisma/**` pada ARC. AC28 belum menyebut kondisi Prodev, padahal kondisi itu dapat mengubah nilai yang diuji.

Findings:
- id: F6
  severity: medium
  rule: -
  path: docs/modules/qc/arrival-document/README.md:189
  evidence: AC28 menghitung 100 pcs tanpa menyatakan tidak ada penyesuaian Prodev. `rm-planning.source.shared.ts:288-297` menambahkan `prodev.adjustment` ke `available`; nilainya dapat nonzero (`rm-open-po.shared.ts:141-148`).
  fix: Nyatakan tidak ada penyesuaian Prodev dalam kondisi AC28, atau masukkan penyesuaian itu ke hasil yang diharapkan.

Coverage: Delta plan dan dokumen modul; temuan F2–F5 beserta disposisinya; flow §6.2 langkah 4; tabel Path ownership; AC28 dan kode forecast pada baris 240–330; rantai dependensi T8→T9→T26→T10 dan T15→T27→T16.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions

- F1 rejection: confirmed by the reviewer.
- F6 (medium): **accepted.** AC28 now states "no Prodev Work Order, so the Prodev adjustment is 0" (`rm-planning.source.shared.ts:288-297`).
