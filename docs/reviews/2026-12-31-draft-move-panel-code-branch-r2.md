# CODE review r2: draft move panel, whole branch

scope: fix-only

Date: 2026-12-31 · Plan: `docs/plans/2026-12-31-draft-move-panel.md` · Reviewed commit: `190366022` · Range: the fix of F1 and the QA report, delta from `250ade5f7`
Builder: claude:claude-opus-5-6 · Reviewer: codex:gpt-6-luna high (`codex exec -s read-only`)
Result: APPROVED, one low finding (F2). The whole-branch CODE review is closed.

## Dispositions

- F2 (low): accepted. Q4 of the QA report is now `open`; the user decides at the end stop.

## Reply

Verdict: APPROVED  
Summary: [Certain] F1 sudah diperbaiki: indeks modul kini menyebut fitur implemented dengan QA pending, sesuai README fitur. Laporan QA mencantumkan kasus untuk AC1–AC19 dan AB1–AB7, serta baris tes untuk BR1–BR15. Ada satu temuan low pada status Q4.

Findings:
- id: F2
  severity: low
  rule: -
  path: docs/qa/2026-12-31-purchase-draft-move-panel.md:94
  evidence: Q4 berstatus `accepted`, tetapi [docs/qa/README.md](docs/qa/README.md:64) mensyaratkan status `accepted by the user`. Laporan tidak mencatat penerimaan pengguna.
  fix: Ubah status menjadi `accepted by the user` setelah penerimaan tercatat, atau biarkan statusnya terbuka.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, plan lengkap, module README/UI/API/flow, QA report dan panduan QA, indeks modul, aturan OWASP. Pemetaan QA: AC1–AC19 → BB1–BB20 dan BB30–BB36; AB1–AB7 → BB21–BB27; BR1–BR15 → WB1–WB15. F1 cocok dengan README fitur dan status QA pending. OWASP coverage block:
- Idempotency: not found — catatan melaporkan replay, parallel save, dan pemakaian ulang key/body.
- Race conditions: not found — catatan melaporkan parallel move dan stale-version handling.
- N+1: not found — catatan melaporkan write batch dan pembacaan merge; tidak diverifikasi terhadap kode.
- A01 Access control / API1 / API5 / API7: not found — catatan melaporkan permission, kategori, scope tujuan, dan tidak ada URL dari pengguna.
- A02 Misconfiguration / API8: n/a — catatan menyatakan tidak ada perubahan konfigurasi, header, atau environment.
- A03 Supply chain: n/a — catatan menyatakan tidak ada perubahan dependency.
- A04 Cryptography: n/a — catatan menyatakan tidak ada perubahan secret, token, atau password.
- A05 Injection: not found — catatan menyatakan query tagged, teks dirender sebagai teks, dan tidak ada perubahan HTML builder.
- A06 Insecure design / API6: not found — catatan mengacu pada AB1–AB7.
- A07 Authentication / API2: n/a — catatan menyatakan tidak ada perubahan session atau authentication.
- A08 Data integrity: not found — catatan melaporkan batas `DRAFT`, history append-only, dan sum guard.
- A09 Logging and alerting: not found — catatan melaporkan activity log; alerting tidak memiliki aturan.
- A10 Exceptional conditions: not found — catatan menyebut typed errors, rollback, dan cakupan error QA.
- API3 Object properties: not found — catatan menyebut strict schema dan penolakan forged fields.
- API4 Resource consumption: not found — catatan menyebut batas 1–100 baris dan debounce preview.
- API9 Inventory: not found — catatan menyebut tidak ada route baru dan Postman diperbarui.
- API10 Third-party APIs: n/a — catatan menyatakan tidak ada perubahan API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Cakupan delta adalah catatan dan bukti yang disertakan; saya tidak memvalidasi klaim QA dengan menjalankan tes atau memeriksa implementasi di luar delta.
