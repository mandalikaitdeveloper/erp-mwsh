# Design review r6 — wo-single-approval

Reviewed commit: 2347010f · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: Tiga celah medium masih terbuka: replay idempotensi, amend biaya, dan constraint alasan kuantitas.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: docs/modules/purchase/wo-single-approval/data.md:12; flow.md:51-58; README.md:88,108
  evidence: `PurchaseOrderDecisionRequest` menyimpan scope, key, hash, PO, dan waktu; tidak menyimpan hasil. Setelah submit atau approve diikuti perubahan PO, replay tidak dapat mengembalikan detail hasil awal seperti diwajibkan S11. AC16 hanya menguji replay flag-off sebelum perubahan berikutnya.
  fix: Simpan hasil awal yang perlu direplay, atau tetapkan kontrak replay immutable yang dapat direkonstruksi; tambah AC setelah amend/status berubah.

- id: F2
  severity: medium
  rule: H01, D13
  path: docs/modules/purchase/wo-single-approval/README.md:87; api.md:12-13; data.md:13; docs/App/purchase/business-flow.md:270-281
  evidence: Legacy amend mengizinkan perubahan biaya. BR11 dan trigger melarang charge bersamaan dengan flag pilihan, tetapi kontrak amend tidak menyediakan field untuk mengubah flag. Amend yang menambah charge dapat ditolak trigger tanpa jalan untuk mengubah pilihan secara atomik.
  fix: Tetapkan perilaku amend untuk flag dan charge bersama; perbarui kontrak, trigger, serta acceptance criteria.

- id: F3
  severity: medium
  rule: D13
  path: docs/modules/purchase/wo-single-approval/README.md:85; flow.md:64-70,82-98; data.md:5-16
  evidence: BR6 memerlukan `manual_reason` hanya di completeness gate saat submit/approve. Desain tidak menetapkan constraint database untuk invariant publikasi ini, padahal D13 mewajibkan constraint selain pemeriksaan service.
  fix: Tetapkan constraint atau trigger yang memeriksa BR6 saat transisi publikasi; pertahankan pemeriksaan service dan uji jalur database.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target pada commit `2347010f`; keputusan README; `docs/modules/purchase/README.md`; legacy `business-flow.md` §§2, 4, 5, 6; aturan backend/frontend; klaim Codebase findings pada schema Prisma, helper WO, candidate route/service, approval/PO/amend services, shared PO schema, permission registry; review r1–r5 dan disposisi. Integrity: idempotensi F1; race lock order dan AC15 diperiksa; N+1 tidak ditemukan pada bulk set-based. OWASP: A01/API1/API5 tidak menemukan celah tambahan; A02–A05, A07/API2, API7–8, API10 tidak relevan; A06 tercakup F2–F3; A08 tercakup F3; A09 logging disebut, alerting tidak berubah; A10 dan API3–4 diperiksa tanpa temuan tambahan; API9 tidak relevan.
Limitations: CodeGraph tidak tersedia. Tidak menjalankan tes atau gate sesuai instruksi; implementasi perubahan belum ditinjau. Langsung memeriksa bukti kode pada commit target.

## Dispositions

- F1 accepted: `PurchaseOrderDecisionRequest.response` stores the first PO detail; replay returns it after later changes, with a fresh category-key check (receipt replay pattern, `docs/modules/purchase/simplify/README.md` AB2). AC16 extended.
- F2 accepted: BR14 lets amend change both flags with the charges in one transaction; AC17.
- F3 rejected with evidence. BR6 is a precondition of the publish transition, not an invariant of stored rows. The open WO quantity is an aggregate over other POs (`fetchReservedByWorkOrder`, `po/po.service.ts:831-851`); a later cancel or receipt on another PO changes it. A constraint on the stored line would then refuse those later legitimate writes, or would need the reservation SQL copied into plpgsql, where it can drift from the service. D13 covers business invariants; the transition precondition is held by the service under the WO locks of BR12 and tested by AC7, AC12, and AC15.
