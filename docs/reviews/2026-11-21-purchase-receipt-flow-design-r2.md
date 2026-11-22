# Purchase Receipt Flow — DESIGN review r2

- Reviewed commit: `60b07fd8f`; last reviewed `0593aac6e`; delta only
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Delta memperbaiki temuan putaran pertama yang diterima dan mencatat alasan berbasis keputusan desain untuk mempertahankan key follow-up. Penambahan status `VOIDED` belum selaras dengan kontrak respons PO dan constraint datanya.

Round 1 findings: D1-F1 fixed — `api.md` dan `ui.md` menyatakan QC dapat mengganti tujuan lot lama, sementara handover yang sudah dibuat mempertahankan tujuannya; D1-F2 fixed — `flow.md` menambahkan `VOIDED`, koreksi pembalik untuk `REPLACE`, dan larangan menghapus follow-up; D1-F3 fixed — BR16 dan AC21 melarang pembuat keputusan QC memilih tindak lanjut, sedangkan README D3 mencatat key `purchase:po:<category>:order` sebagai keputusan desain; D1-F4 fixed — aturan pasangan FG berada di primitive domain QC dan `src/lib/` tetap generik; D1-F5 fixed — `data.md` menambahkan `source_kind`, `reject_followup_id`, dan indeks unik parsial; D1-F6 fixed — ringkasan API memisahkan perubahan route, kontrak, semantik, dan respons; D1-F7 fixed — endpoint create dinyatakan dihentikan tanpa konsumen setelah rilis; D1-F8 fixed — `data.md` menambahkan bagian Normalization dan Reference check.

Findings:
- id: D2-F1
  severity: medium
  rule: H01
  path: docs/modules/purchase/receipt-flow/api.md:37
  evidence: Delta menambahkan status `VOIDED` pada follow-up di `data.md:23` dan alur `flow.md:31`, tetapi respons detail PO hanya mengizinkan `PENDING` atau `DONE`.
  fix: Tambahkan `VOIDED` ke status respons `reject_followups[]` dan dokumentasikan data pembatalannya jika dikirim ke UI.

- id: D2-F2
  severity: medium
  rule: D13
  path: docs/modules/purchase/receipt-flow/data.md:57
  evidence: `flow.md:31` mewajibkan koreksi QC mengubah follow-up menjadi `VOIDED` dengan referensi koreksi. Constraint status hanya mewajibkan `voided_by` dan `voided_at`; tidak mewajibkan `voided_by_correction_id` atau menyebut FK untuk referensi itu.
  fix: Wajibkan referensi koreksi pada status `VOIDED` dalam CHECK, lalu nyatakan FK ke baris koreksi.

Coverage: Memeriksa delta serta bagian yang berubah pada README, api, data, flow, dan ui; memeriksa bukti keputusan D3; mencocokkan aturan backend, frontend, dan checklist module-documentation yang relevan.  
Limitations: Tidak membaca ulang target penuh, sesuai batas review delta. Tidak memeriksa implementasi atau menjalankan tes karena review ini hanya membaca dokumen.
```

## Dispositions

- D2-F1: Accepted. api.md `reject_followups[].status` adds `VOIDED` with `voided_by`, `voided_at`, `voided_reason`; the UI shows it as history.
- D2-F2: Accepted. data.md requires `voided_by_correction_id` for `VOIDED` in the status CHECK and names its FK to `qc_incoming_corrections`.
