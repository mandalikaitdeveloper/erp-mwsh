# CODE review r1 — purchase transaction control, be-approval-doc track

- Reviewed commit: `3908c2027c` (diff `8bed03f2a6..3908c2027c`, T25–T28)
- Reviewer: codex `gpt-6-luna`, effort high, read-only cli; slices of 514 and 947 diff lines; the read audit shows every range read
- Verdict: REVISE (a1-s2); open high: 0; medium: 1, fixed (r2)

## a1-s1

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Akses dokumen, pemetaan field detail, dan batas query sesuai kontrak serta aturan yang diperiksa.

Findings:
- Tidak ada.

Coverage: Diff dibaca penuh: baris 1–200, 201–400, 401–514. Dibaca penuh baris plan T25 dan T26. Diperiksa file yang berubah pada mapper, route, controller, service, schema, serta kedua tes detail dan tes dokumen. Diperiksa `po.service.ts`, `purchase-order-revision.shared.ts`, kontrak signed-document di `packages/shared`, bagian relevan README, ui, dan api module docs, `.agents/prompt-review.md`, katalog backend, serta checklist backend code, security, dan auth. OWASP: Idempotency—n/a, hanya read; Race conditions—n/a, tidak ada transisi; N+1—tidak ditemukan, query uploader dibatch dan detail memakai jumlah baca tetap; A01/API1/API5/API7—tidak ditemukan, izin kategori dan kepemilikan PO diperiksa sebelum lookup dokumen; A02/API8—tidak ditemukan pada rute baru; A03—n/a, tidak ada dependensi; A04—n/a, tidak ada perubahan kriptografi; A05—tidak ditemukan, tidak ada SQL dinamis atau keluaran HTML; A06/API6—tidak ditemukan pada read flow; A07/API2—n/a, autentikasi tidak berubah; A08—n/a, tidak ada mutasi; A09—n/a, tidak ada perubahan logging; A10—tidak ditemukan, kasus tidak ditemukan menghasilkan error terkontrol; API3—tidak ditemukan, DTO tidak mengirim `file_key` atau hash; API4—tidak ditemukan, list terikat batas revisi terdokumentasi; API9—n/a, bukan perubahan inventaris endpoint publik; API10—n/a, tidak ada konsumsi API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Bukti runtime bergantung pada laporan worker.

## a1-s2

Verdict: REVISE  
Summary: [Certain] Worklist melakukan pembacaan dan pengurutan seluruh kandidat sebelum menerapkan batas halaman. Jumlah baris yang diproses tidak dibatasi oleh `take`.

Findings:
- id: a1-s2-F1
  severity: medium
  rule: S22, D10
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1250
  evidence: `findMany({ where, select: ... })` memuat semua PO yang cocok. Kode baru memanggil `.slice(skip, skip + limit)` setelah seluruh hasil diurutkan di memori. Saat jumlah PO menunggu bertambah, satu permintaan dapat membaca dan mengurutkan seluruh himpunan meskipun halaman meminta paling banyak `limit` baris.
  fix: Terapkan batas kandidat di database dengan pengurutan dan pagination yang tetap menghasilkan urutan waiting-since gabungan yang benar, atau gunakan pendekatan paginasi bertahap dengan batas eksplisit.

Coverage: Membaca AGENTS.md; `.agents/prompt-review.md`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-code-review/SKILL.md`; `.agents/skills/backend-security-review/SKILL.md`; diff lengkap `/tmp/purchase-revision/PU3/review/a1-s2.diff`, rentang 1–200, 201–400, 401–600, 601–800, dan 801–947; task plan T26, T27, T28; `docs/modules/purchase/transaction-control/api.md`; bagian approval progress dan worklist di `flow.md`; baris sumber `po.service.ts` 1190–1275; seluruh `approval-progress.shared.ts`; pencarian kontrak dan penggunaan terkait pada `packages/shared/src/` serta modul PO terkait.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Pemeriksaan manual ini tidak memastikan hasil kompilasi atau perilaku runtime.

## Dispositions

- a1-s2-F1 (medium): accepted. The T29 security cap (`778c238307`) bounded memory but not the sort; fixed in `d64dd45dd0`: one tagged-template union ordered by waiting-since then id, LIMIT/OFFSET, and COUNT over the same set; the cap is removed.
