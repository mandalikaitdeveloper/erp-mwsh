# DESIGN review r2 — Purchase transaction control (PU3)

- Reviewed commit: 314be4fa38
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (design draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/modules/purchase/transaction-control/` (README, ui, api, data, flow) and the module index row
- Slices: d2-s2a1, d2-s2a2, d2-s2b, d2-s3
- Result: REVISE: 1 medium accepted (d2-s2a2-F1 approve replay key not stated in flow.md), fixed in baa2cd842c; s2a1 full APPROVED; s2b and s3 delta APPROVED

## Slice d2-s2a1

Verdict: APPROVED  
Summary: [Certain] `data.md` mencocokkan constraint yang dijelaskan dengan skema dan migrasi referensi yang tersedia. Tidak ada temuan desain berseverity tinggi atau sedang.

Findings:
- -

Coverage: `docs/modules/purchase/transaction-control/data.md` dibaca lengkap. Saya memeriksa model PO, event Recommendation, dan Notification di `schema.prisma`; migrasi PU2 yang disebut; serta migrasi series guard. Cakupan meliputi constraint dokumen aktif, revisi PENDING dan nomor revisi, penomoran split, FK dan strategi delete, sumber notifikasi, urutan migrasi, pelestarian data, serta integritas race, idempotensi, dan N+1. Katalog backend dan frontend diperiksa untuk aturan yang relevan; aturan UI tidak berlaku pada file data ini.

Limitations: Saya tidak memeriksa README.md, ui.md, api.md, atau flow.md karena file yang ditetapkan untuk slice ini hanya `data.md`. Saya tidak memeriksa implementasi layanan, hasil migrasi aktual, tes, atau gate.

## Slice d2-s2a2

Verdict: REVISE  
Summary: **[Certain]** Alur menyebut replay dan hash untuk approve dengan dokumen, tetapi tidak menetapkan cakupan idempotency atau isi hash. Helper yang dirujuk saat ini hanya meng-hash versi dan revisi kebijakan, sehingga perilaku replay terhadap dokumen berbeda tidak terdefinisi.

Findings:
- id: d2-s2a2-F1
  severity: medium
  rule: S11, L232
  path: docs/modules/purchase/transaction-control/flow.md:82
  evidence: Langkah approve menyebut replay lookup, tetapi tidak menentukan scope, hash request, atau data hasil pertama yang disimpan. Helper yang ada membentuk hash approve dari `expected_version` dan opsional `expected_policy_revision` saja (`apps/api/src/modules/application/purchase/internal/purchase-request-replay.shared.ts`, `decisionRequestKey`); skenario: key dan versi sama dipakai ulang dengan berkas bertanda tangan berbeda → hash helper tetap sama dan replay berpotensi mengembalikan hasil pertama.
  fix: Tetapkan scope approve dan masukkan SHA-256 dokumen beserta input approve lain ke `request_hash`. Nyatakan bahwa replay dengan key sama dan hash berbeda menghasilkan `409 IDEMPOTENCY_CONFLICT`, termasuk sebelum dan sesudah lock.

Coverage: `flow.md` seluruhnya; aturan backend yang relevan untuk idempotency, state transition, dan lock order; helper replay PO; bagian lock order pada flow Recommendation; bagian awal `approval.service.ts` dan amend service.
Limitations: Tidak membaca sisa berkas referensi yang tidak diperlukan untuk temuan ini. Tidak memeriksa berkas modul target selain `flow.md`; tidak menjalankan tes atau gate, sesuai instruksi.

## Slice d2-s2b

Verdict: APPROVED  
Summary: **[Certain]** Perbaikan menutup temuan versi stale: baris kini membatasi `STALE_PURCHASE_ORDER_VERSION` pada operasi yang membawa versi. Bentuk request `SPLIT` yang disimpan konsisten dengan kontrak submit dan detail revisi yang dirujuk; saya tidak menemukan masalah baru pada delta.

Findings:
- None.

Coverage: `api.md` baris 290 dan kontrak submit `split_lines`/`split_charges`/`terms_b`; `data.md` baris 106; rujukan detail revisi dan pemetaan split di `api.md`; batas cakupan putaran 2 sesuai prompt review. Tidak menjalankan tes atau gate.

Limitations: Review ini hanya mencakup dua delta dan rujukan langsungnya. Saya tidak meninjau ulang seluruh slice atau memverifikasi implementasi pada commit lewat Git, sesuai batasan yang diberikan.

## Slice d2-s3

Verdict: APPROVED  
Summary: [Certain] Delta menutup d1-s3-F1: baris error kini mencakup WO return yang memakai `expected_version`. Bentuk request `SPLIT` menjelaskan pemetaan input ke referensi tersimpan tanpa menambah konflik baru.

Findings:
- None.

Coverage: `api.md:290` untuk `STALE_PURCHASE_ORDER_VERSION`; `data.md:106` untuk bentuk request `SPLIT` dan pemetaan slug; cek terkait aturan backend/frontend dan desain yang berlaku.  
Limitations: Tidak memverifikasi riwayat commit atau diff karena instruksi melarang menjalankan Git.
