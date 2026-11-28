# CODE review r3 — warehouse ux-flow slice 2, track be, slice be-1 (cli)

- Reviewed commit: dae531642 (saved diff `/tmp/warehouse-ux-flow-slice-2/review-be-dae531642.diff`)
- Reviewer: codex:gpt-6-luna, effort medium, cli row `codex exec -s read-only` in the review worktree (L333: two Orca rounds
  stopped without a full read); exit 0; review worktree `git status --short` empty after
- Round: 3 of cap 5 (Full), slice be-1 transfer; previous: `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-be-r1.md`
  (r2 Orca reply unusable, recorded in the plan ledger)

## Reply (verbatim)

Verdict: REVISE  
Summary: [Certain] SHA cocok dan langkah T1–T9 sesuai dengan filter `my_tasks`, termasuk cakupan retur. Satu query tanpa batas untuk aktor cakupan penuh masih melanggar S22.

Findings:
- id: F1
  severity: medium
  rule: S22, D10
  path: apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts:157
  evidence: Saat `scope.all`, query memakai `Prisma.empty` untuk filter gudang dan tidak memiliki batas hasil. `myTasksWhere` memasukkan semua ID ke `id: { in: [...] }`. Skenario: system actor dengan puluhan ribu transfer `IN_TRANSIT` membuat query dan daftar ID terus membesar, berisiko menghabiskan sumber daya atau membuat hitungan gagal.
  fix: Hilangkan materialisasi ID tanpa batas, misalnya dengan kondisi database yang tetap memakai perhitungan selisih; atau tetapkan batas eksplisit dan perilaku gagal yang aman.
- id: F2
  severity: low
  rule: BR17, AC22
  path: docs/modules/warehouse/ux-flow/README.md:196
  evidence: AC22 menyatakan badge hilang setelah Budi menyetujui T1. Setelah persetujuan, langkah `SEND` tetap terbuka dan Budi memegang kunci kirim; tes baru dan koreksi AC22 pada plan mencerminkan badge tetap 1.
  fix: Selaraskan AC22 di README dengan koreksi plan: badge tetap 1 setelah persetujuan, lalu hilang setelah Ani mengirim T1.

Coverage: SHA; seluruh diff tersimpan; empat file slice yang disebut, termasuk tes; `transfer.shared.ts`, `next-step.schema.ts`, dan `warehouse-access.ts`; README, flow, api, plan T7–T9/N3/N4, bukti security SEC-1–SEC-4, AGENTS.md, katalog backend, serta checklist code dan security review. Saya memeriksa AB2/AB3, kesetaraan filter-langkah, 401/403, N+1, dan menemukan tidak ada perubahan alur tulis, idempotensi, atau kondisi balapan. Klaim scope `CONFIRM_RETURN` dan filter `APPROVE_RECEIPT` yang ditarik sebelumnya memang tidak terbukti.

Limitations: Tidak menjalankan tes, gate, atau perintah Git selain `git rev-parse --short HEAD`, sesuai instruksi. Tes dan hasil gate hanya ditinjau dari catatan bukti yang tersedia.
## Dispositions

- F1 (medium, S22): **accepted**. Fix dispatch to the be owner: a named bound on the free-difference ids with a logged warning and
  a 200 answer above the bound (the reviewer's "explicit bound and safe failure behavior"). No migration on the urgent path
  (§2.0.2 item 8), so a stored free-difference column or a view is out.
- F2 (low): **rejected**, already fixed: AC22 was corrected on the plan branch in `899f61ef0`; the be worktree holds the fork
  state of the README.

The reviewer confirmed that the retracted claims of r1 (CONFIRM_RETURN side scope) and r2 (APPROVE_RECEIPT filter) are not defects.
