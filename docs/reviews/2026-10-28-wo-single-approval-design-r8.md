# Design review r8 — wo-single-approval

Reviewed commit: 7c3182c9 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: Dua temuan medium masih terbuka: API lama dapat melewati completeness gate selama rollout, dan desain idempotensi tidak mencakup actor. Ada dua ketidaksesuaian dokumentasi berprioritas rendah.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/purchase/wo-single-approval/data.md:29-33
  evidence: Rollout mengizinkan instance API lama submit dan approve tanpa gate saat flag tetap `true`. BR5 mewajibkan gate pada submit dan approve. Jalur approve saat ini memeriksa commitment lalu langsung menghitung snapshot dan nilai (`apps/api/src/modules/application/purchase/po/approval/approval.service.ts:192-205`); kelengkapan belum diperiksa. Approver wajib tidak menjamin PO lengkap. Ini mempertahankan risiko r7 F3 dengan bukti langsung terhadap BR5.
  fix: Cegah submit dan approve lewat instance lama selama rollout, atau tunggu sampai semua instance menjalankan gate sebelum membuka trafik.

- id: F2
  severity: medium
  rule: T08
  path: docs/modules/purchase/wo-single-approval/data.md:12
  evidence: Kunci unik memakai `idempotency_scope` PO+aksi dan `idempotency_key`; scope tidak menyertakan actor. T08 mewajibkan key per actor. AC16 menguji replay dan parallel call satu key, tetapi tidak menguji pemakaian key lintas actor.
  fix: Tambahkan actor ke scope idempotensi dan constraint unik. Tambahkan pengujian lintas actor.

- id: F3
  severity: low
  rule: H06
  path: docs/modules/purchase/wo-single-approval/README.md:135
  evidence: Alasan H06 menyatakan “Old clients keep working”, tetapi `api.md:36-42` menyatakan build lama menerima 400 saat submit dan approve karena tidak mengirim `idempotency_key`.
  fix: Batasi klaim kompatibilitas: klien lama dapat menyimpan draft, tetapi tidak dapat submit atau approve.

- id: F4
  severity: low
  rule: D14
  path: docs/modules/purchase/wo-single-approval/README.md:130-142
  evidence: BR12 memilih urutan lock untuk writer alokasi, dan `flow.md` menetapkan urutan lock bulk. Tabel SOP decisions tidak mencatat keputusan D14 atau alasan urutan tersebut.
  fix: Tambahkan keputusan D14 dan alasan lock order ke tabel SOP decisions.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima module docs; `docs/modules/purchase/README.md`; legacy `business-flow.md` §§2, 4, 5, 6; backend/frontend rule catalogs; laporan review r1–r7 dan disposisinya; path Codebase findings yang diminta, termasuk Prisma schema, WO helper, candidate route/service, approval/PO service, amend route, shared PO schema, permissions, dan `errors.ts`.

Limitations: CodeGraph tidak tersedia; path bukti diperiksa langsung. Tidak menjalankan tes atau gate sesuai instruksi. Review terbatas pada desain dan klaim kode, bukan implementasi perubahan.

## Dispositions

- F1 accepted: deploy 1 is a stop-start release, so no old instance serves while the gate exists (BR15, data.md). The topology is not in the repo; the plan gets a release task where the deployer confirms it.
- F2 accepted (T08): the scope includes the actor id; AC16 covers a cross-actor key. The receipt FU2 decision stays for receipts only (new table, no migration cost here).
- F3 accepted: the H06 row names the two breaking request changes and their effect on an old web build.
- F4 accepted: D14 lock order row added to SOP decisions.
