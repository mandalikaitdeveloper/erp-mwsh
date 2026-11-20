# DESIGN review r2 — arrival-sj-document

Reviewed commit: d9674816e11ccd14dabdff07ea7b1dc988e39873
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: claude:fable
Target: delta `90f4a19f0..d9674816e` of `docs/modules/qc/arrival-sj-document/`; previous round `2026-11-20-arrival-sj-document-design-r1.md`

## Reply

Verdict: REVISE  
Summary: F1–F5 ronde pertama sudah diperbaiki. Delta menambahkan dua temuan medium: BR9 salah berstatus `implemented`, dan kunci idempotensi tidak berubah saat payload dialog berubah.

Findings:
- id: F1
  severity: medium
  rule: module-documentation rule 3
  path: docs/modules/qc/arrival-sj-document/README.md:116
  evidence: BR9 menambahkan batas baru 5 file dan 100 MB per simpan, tetapi status tetap `implemented`; API menyebut batas ini `planned`.
  fix: Tandai BR9 `planned` sampai batas baru diterapkan.
- id: F2
  severity: medium
  rule: FS10
  path: docs/modules/qc/arrival-sj-document/ui.md:65
  evidence: Dialog memakai satu `idempotency_key` untuk semua retry selama dialog terbuka. Jika create berhasil tetapi respons hilang, lalu pengguna mengubah payload sebelum retry, kunci sama dipakai dengan payload berbeda dan memicu `IDEMPOTENCY_CONFLICT`.
  fix: Buat kunci baru saat payload berubah; pertahankan kunci untuk retry payload yang sama.

Coverage: Dokumen target, delta, ronde pertama, sumber terpilih, rule catalogs, dan checklist terkait diperiksa. Business rules serta asumsi pengguna diperlakukan sebagai keputusan tetap. OWASP coverage:

- Idempotency: found — F2; `api.md` menyatakan hash mencakup payload dan file.
- Race conditions: not found — alur merencanakan lock baris dan constraint deferred.
- N+1: not found — desain tidak memperkenalkan query atau panggilan API per baris.
- A01 Access control / API1 / API5 / API7: not found — permission Purchase dan QC diselaraskan; tidak ada URL dari input pengguna.
- A02 Misconfiguration / API8: not found — batas total body dan respons 413 ditentukan.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: not found — tidak ada perubahan token, secret, atau credential.
- A05 Injection: not found — tidak ada SQL interpolasi atau render HTML baru yang direncanakan.
- A06 Insecure design / API6: not found — aturan status dan invariant SJ dijelaskan.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: not found — constraint DB dan transaksi direncanakan.
- A09 Logging and alerting: not found — audit event direncanakan; alerting tidak berubah.
- A10 Exceptional conditions: not found — error validasi, batas ukuran, dan kegagalan transaksi dijelaskan.
- API3 Object properties: not found — DTO memakai kontrak `@erp/shared`; tidak ada otoritas baru dari client.
- API4 Resource consumption: found — batas unggahan ditentukan; F1 mencatat status implementasi yang keliru.
- API9 Inventory: not found — setiap endpoint punya consumer.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga baru.

Limitations: `RTK.md` tidak tersedia. Review mengikuti delta saja dan sumber yang ditentukan. Tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Dispositions

- F1: accepted. BR9 is `planned`; its source names D2 and ASSUMPTION A5.
- F2: accepted. `ui.md` now follows FS10 in full: a new key when the payload or the chosen
  files change (`qc-mutation.ts:5`).

Business rules touched: none changed. BR9 changed its status and source cells only.

## Candidate lessons

- F1 repeats L203 (status cell). No new lesson; L203 covers it.
- L205: a design that cites a rule ID copies every clause of the rule (F2).
