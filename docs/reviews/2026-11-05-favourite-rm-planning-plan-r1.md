# Plan review r1: favourite-rm-planning

Reviewed commit: `c37dff15ba258da335edb7280a3c5adaad678fde`
Reviewer: Codex CLI 0.163.0, model `gpt-6-luna`, effort `medium`, `codex exec -s read-only` (user choice, 2026-11-05)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Arah perubahan dan urutan T1→T2→T3 sesuai kebutuhan, dan tiga gate ACTIVE yang disebut di RM planning ditemukan. Namun T1/T2 belum memasukkan kasus `NEW_LAUNCHING` ke semua verifikasi yang dijanjikan, dan pencarian T3 tidak cukup kuat untuk membuktikan aturan lama sudah hilang.

Findings:
- id: F1
  severity: medium
  rule: T03
  path: docs/plans/2026-11-05-favourite-rm-planning.md:35
  evidence: T1 menyebut `NEW_LAUNCHING, DISCONTINUE, PENDING stay excluded`, tetapi skenario RED yang dirinci hanya menyebut FAVOURITE harus masuk. T2 hanya menyebut “A NEW_LAUNCHING-only RM stays out”; tidak ada skenario untuk PENDING atau DISCONTINUE pada tiga gate RM planning.
  fix: Tambahkan skenario RED→GREEN eksplisit untuk memastikan PENDING, DISCONTINUE, dan NEW_LAUNCHING tetap dikecualikan pada projection, default order, history/BOM, dan anchor eligibility yang diubah.
- id: F2
  severity: medium
  rule: T03
  path: docs/plans/2026-11-05-favourite-rm-planning.md:37
  evidence: Verifikasi T3 mencari beberapa frasa tetap dengan `rg`, tetapi tidak memeriksa variasi aturan lama seperti “only ACTIVE” atau syarat ACTIVE pada kalimat lain. Karena itu hasil tanpa kecocokan tidak membuktikan semua dokumen terkait sudah bebas dari aturan stale.
  fix: Tentukan pernyataan dan bagian dokumen yang harus diperiksa secara langsung, lalu verifikasi bahwa bagian tersebut menyebut ACTIVE atau FAVOURITE dan mempertahankan pengecualian NEW_LAUNCHING.

Coverage: Membaca AGENTS.md, CLAUDE.md, docs/product-context.md, rencana penuh, rules.md, testing-policy.md, serta implementasi `recipe-bom.shared.ts`, `rm-planning.scope.shared.ts`, `rm-forecast.bom.shared.ts`, dan `anchor-group.read.shared.ts`. Mencari predicate status di `apps/api/src/modules/application/forecast` dan RM/purchase PO candidates; menemukan gate ACTIVE di baris rencana 133, `rm-forecast.bom.shared.ts:22`, dan `anchor-group.read.shared.ts:251`, serta gate scope yang sudah memakai konstanta di `rm-planning.scope.shared.ts:250`.

Limitations: Saya belum membaca seluruh berkas tes, seluruh dokumen forecast yang akan diubah, atau seluruh kode dan tes caller yang disebut rencana. Karena itu klaim Codebase findings dan cakupan pengujian belum dapat diverifikasi menyeluruh; tidak ada tes atau gate yang dijalankan.```

## Dispositions

- F1 (medium): accepted. T1 and T2 Verification now name a guard per gate for PENDING, DISCONTINUE, and NEW_LAUNCHING. N3 says why these guards cannot fail first.
- F2 (medium): accepted. T3 Verification now reads each location of the new N4 table with its expected text, then checks every remaining `ACTIVE` hit.
