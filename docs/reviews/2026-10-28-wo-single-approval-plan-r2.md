# Plan review r2 — wo-single-approval

Reviewed commit: e4510e0c · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Dua finding medium dan satu low masih terbuka. Revisi menutup sebagian besar temuan r1, tetapi ownership sidebar dan cakupan kontrak final belum lengkap. Desain serta keputusan pengguna tidak dibuka kembali.

Findings:

- id: F1
  severity: medium
  rule: "-"
  path: docs/plans/2026-10-28-wo-single-approval.md:93
  evidence: T15 mencantumkan `apps/web/src/components/layout/sidebar-nav.tsx` pada baris 37. Namun, May write FE hanya mencantumkan `sidebar.config.ts`, tanpa folder layout atau `sidebar-nav.tsx`. Tidak ada track lain yang memilikinya. Disposisi r1 F5 baru menutup bagian tugas dan verifikasi.
  fix: Tambahkan `sidebar-nav.tsx` ke May write FE. Pertahankan tes perubahan flag dan jumlah pending pada T15.

- id: F2
  severity: medium
  rule: H01, H06
  path: docs/plans/2026-10-28-wo-single-approval.md:38
  evidence: T2 membuat field response optional; T18 menjanjikan field tersebut menjadi required. Namun, Files T18 hanya mencantumkan `purchase/approval/approval.schema.ts` dan tesnya. `ResponsePurchaseOrderSchema` berada di `packages/shared/src/purchase/po/po.schema.ts:478`. May write BE pada baris 92 juga hanya menerima folder `purchase/approval/` setelah merge. Verifikasi T18 menyebut missing key, tanpa pengujian field response wajib.
  fix: Tambahkan `po/po.schema.ts` dan tesnya ke T18. Tetapkan perpindahan ownership file tersebut dari contract ke BE setelah merge. Tambahkan failing-first tests untuk field response wajib, termasuk pembedaan absent dan null.

- id: F3
  severity: low
  rule: "-"
  path: docs/plans/2026-10-28-wo-single-approval.md:78
  evidence: BR1 hanya dipetakan ke T10, yaitu bulk approval. BR1 juga mewajibkan allocation memakai WO APPROVED dan tidak melampaui quantity (`README.md:88`). T6 memecah guard tersebut, tetapi mapping dan Verification T6 tidak menyebut regresi BR1. Tes relevan sudah ada di `apps/api/src/test/purchase/po/po.service.test.ts:2392` dan `:2484`.
  fix: Petakan bagian allocation BR1 ke T5/T6. Sebutkan regresi unapproved WO dan allocation overflow dalam Verification T6, termasuk jalur publish flag-off.

Coverage: Lima module docs dan seluruh plan dibaca. Semua BR1–BR18, AC1–AC45, AB1–AB7, serta T1–T18 diperiksa. Tidak ada ID persyaratan yang hilang; pemetaan salah ditemukan pada F3. REQUIRED SKILL, Rules, Verification, Depends, ownership, dan ketentuan §6.3 diperiksa. Semua tugas FE bergantung transitif pada T2. N6 menetapkan urutan BE; tidak ditemukan siklus Depends atau pasted code.

Disposisi r1 F1–F4 dan F6–F13 tertutup pada level rencana. F5 masih parsial, dicatat sebagai F1 di atas. Pengetatan kontrak baru pada T18 menghasilkan F2.

Dokumen acuan: `AGENTS.md`, `CLAUDE.md`, product context, flow §2/§6/§7, `feature-plan`, katalog BE/FE, kebijakan tes, dan checklist review/auth/security. Sumber terkait transaksi approval, detail/mapper, allocation, inventory writers/import workers, shared schemas, sidebar, form converters, dan partisi Vitest diperiksa.

- Idempotency: not found — replay, conflict, actor scope, concurrency, dan lifecycle key dijadwalkan.
- Race conditions: not found — WO locks, advisory lock, trigger, serta held-lock scenarios dijadwalkan.
- N+1: not found — bulk set-based, reserved query batched, dan exact API calls dijadwalkan.
- A01 Access control / API1 / API5 / API7: found — F1; ownership pekerjaan UI gating belum lengkap. Scope dan permission backend dijadwalkan.
- A02 Misconfiguration / API8: not found — env server dan rollout diperiksa.
- A03 Supply chain: n/a — tanpa perubahan dependency.
- A04 Cryptography: n/a — tanpa perubahan kriptografi.
- A05 Injection: not found — tes escaping print ditambahkan pada T15.
- A06 Insecure design / API6: not found — AB1–AB7 dipetakan; risiko AB6 tetap diterima pengguna.
- A07 Authentication / API2: not found — cakupan 401/403 pada 13 path dijadwalkan.
- A08 Data integrity: not found — transaksi, response tersimpan, history, dan trigger dijadwalkan.
- A09 Logging and alerting: not found — activity log, amend audit, dan replay tanpa log dijadwalkan; alerting tidak berubah.
- A10 Exceptional conditions: not found — error order dan planned error rows dipetakan.
- API3 Object properties: found — F2; kontrak response final belum memiliki cakupan file dan tes lengkap.
- API4 Resource consumption: not found — batas 100, duplicate rejection, dan operasi batched dijadwalkan.
- API9 Inventory: not found — pembaruan Postman dijadwalkan T16.
- API10 Third-party APIs: n/a — tanpa perubahan konsumsi API pihak ketiga.

Limitations: Review statis pada `e4510e0ca070ae09a5bd3260ec67c11f245a9896`; worktree tetap bersih. Tidak ada file diubah, dibuat, atau dihapus. Tes dan gates tidak dijalankan. Runtime, database, browser, CI, dan deployment tidak diverifikasi. `RTK.md` tidak ditemukan.


## Dispositions

All 3 accepted.
- F1: `sidebar-nav.tsx` added to fe May write.
- F2: T18 adds `po/po.schema.ts` and its test, with tests for an omitted field (fails) and a null nullable field (passes); be May write names both files after the `fe` merge, and the ownership move at the contract SHA.
- F3: T6 verifies BR1 allocation regressions on submit, approve, and flag-off publish (`po.service.test.ts:2392`, `:2484`); the map splits BR1 between T6 and T10.
