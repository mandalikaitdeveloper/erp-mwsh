# CODE review r1: draft move panel, whole branch

Date: 2026-12-31 · Plan: `docs/plans/2026-12-31-draft-move-panel.md` · Reviewed commit: `250ade5f7` · Range: `origin/staging...250ade5f7`
Builder: claude:claude-opus-5-6 · Reviewer: codex:gpt-6-luna high (`codex exec -s read-only`), chosen by the user
Slices: x1 = contract, backend, and the web data layer together; x2 = records and evidence. The files of each track have their own CODE reviews.
Author check before the review: `bun scripts/check-parity.ts --strict` 0 errors.
Result: REVISE. x1 APPROVED; x2 has one medium finding (F1), accepted and fixed. Candidate lessons: none (a status word missed in one index).

Limits of x1: the prompt of this slice did not hold the plan or the OWASP list. The two track reviews and the two security evidence
files hold the OWASP report.

## Dispositions

- F1 (x2, medium): accepted. `docs/modules/README.md` now says "implemented on the branch, QA pending" for this feature.

## Reply, slice x1

Verdict: APPROVED  
Summary: [Likely] Kontrak request dan response, pemetaan blocker, serta izin route cocok dengan data layer web pada berkas yang disertakan. Tidak ada temuan high atau medium yang terbukti.

Findings:
- None.

Coverage: Berkas kontrak `po-action.schema.ts`, `po.schema.ts`, `supplier-change.schema.ts`; layanan, planner, dan route backend supplier change; layanan, query, hook, form schema, dan pemetaan blocker web. Saya mencocokkan method, payload, respons, validasi, permission, cause, action, dan `details` key.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. `AGENTS.md` tersedia dalam prompt; `CLAUDE.md`, `docs/product-context.md`, plan lengkap, katalog aturan, checklist review, dan OWASP report block tidak disertakan. Instruksi membatasi command hanya untuk pemeriksaan caller atau helper, jadi saya tidak dapat memverifikasi dokumen tersebut atau mengisi report block OWASP per baris.

## Reply, slice x2

Verdict: REVISE  
Summary: [Certain] Catatan fitur saling cocok pada perilaku utama: kontrak `lines[]`, panel, keputusan MOQ, dan contoh Postman sejalan. Namun, indeks modul masih menyebut fitur ini “planned”, sementara README fitur menyebut “Implemented” dan PRD menandainya `qa`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/README.md:32
  evidence: Baris `purchase` mencatat `purchase/draft-move-panel` sebagai “planned”. README fitur menyebut “Status: Implemented” (draft-move-panel/README.md:3), dan PRD menandai barisnya `qa` (docs/prd/README.md:149).
  fix: Ubah status fitur pada indeks modul agar sesuai dengan implementasi yang sudah selesai dan QA yang masih tertunda.

Coverage: AGENTS.md dari instruksi yang diberikan; CLAUDE.md; seluruh `docs/product-context.md`; diff catatan; module README, UI, API, dan flow; plan lengkap; kedua security evidence; schema shared; helper/caller supplier-change; Postman body. Dicek terhadap keputusan pengguna 2026-12-31, acceptance criteria dan BR, kesesuaian lintas dokumen, integritas idempotency/race/N+1 sebagaimana dicatat bukti keamanan, serta setiap baris OWASP pada kedua laporan:

### Coverage (owasp.md)
- Idempotency: not found — laporan BE/FE mencatat pengujian replay, parallel save, serta key dan body yang dipakai ulang.
- Race conditions: not found — laporan BE mencatat parallel move dan held-lock test; laporan FE mencatat versi draft dan penanganan 409.
- N+1: not found — laporan BE mencatat write batch; laporan FE mencatat pembacaan draft merge dan tidak ada call per baris.
- A01 Access control / API1 / API5 / API7: not found — laporan mencatat permission, pemeriksaan kategori, 404 untuk scope tujuan, serta tidak ada URL dari pengguna.
- A02 Misconfiguration / API8: n/a — laporan menyebut tidak ada perubahan konfigurasi, header, atau environment.
- A03 Supply chain: n/a — laporan menyebut tidak ada perubahan dependency.
- A04 Cryptography: n/a — laporan menyebut tidak ada perubahan secret, token, atau password.
- A05 Injection: not found — laporan menyebut tagged query, teks dirender sebagai teks, dan tidak ada perubahan HTML builder.
- A06 Insecure design / API6: not found — laporan mengacu pada AB1–AB7.
- A07 Authentication / API2: n/a — laporan menyebut tidak ada perubahan session atau authentication.
- A08 Data integrity: not found — laporan mencatat batas `DRAFT`, history append-only, dan sum guard.
- A09 Logging and alerting: not found — laporan mencatat activity log; tidak ada aturan alerting.
- A10 Exceptional conditions: not found — laporan menyebut typed errors, rollback, dan cakupan error pada QA.
- API3 Object properties: not found — laporan menyebut strict schema dan forged fields ditolak.
- API4 Resource consumption: not found — laporan menyebut batas 1–100 baris dan debounce preview.
- API9 Inventory: not found — laporan menyebut tidak ada route baru dan Postman diperbarui.
- API10 Third-party APIs: n/a — laporan menyebut tidak ada perubahan API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya memeriksa helper dan caller yang relevan, tetapi tidak membuka seluruh file implementasi branch; cakupan substantif review ini adalah catatan dan bukti yang diberikan.
