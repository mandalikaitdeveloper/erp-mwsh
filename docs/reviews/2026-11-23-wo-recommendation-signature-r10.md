# Review r10 — wo-signature (approver flow and QA)

- Reviewed SHA: f1aef72482c3f084bab667666481b9a61b7f2668 (delta from 041c9e2dfab9c77131814453428ee1891eab9ba2)
- Reviewer: codex:gpt-6-luna, effort high, read-only
- Date: 2026-11-24

## Reply

Verdict: REVISE  
Summary: [Certain] Alur utama cocok dengan kode, termasuk bulk approve dari RM Recommendation, tampilan pembaca, dan print. Ada satu langkah diagram yang tidak akurat dan QA menggabungkan dua kasus dalam satu baris.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/wo-signature/flow.md:138
  evidence: Diagram menggambarkan API mengirim permintaan ke S3 untuk membuat presigned URL. Kode `presignUrl` memanggil `client.file(key).presign(...)` secara lokal; pembaca lalu memuat gambar dari URL tersebut.
  fix: Tampilkan pembuatan URL di API, lalu tambahkan pemuatan gambar oleh browser dari URL ke S3.
- id: F2
  severity: medium
  rule: -
  path: docs/qa/2026-11-23-wo-recommendation-signature.md:115
  evidence: Baris AS2 menggabungkan kasus “Approve without a signature” dan “Several approvers in one unit”, padahal keduanya adalah baris kasus terpisah di tabel flow. Kolom Actual hanya menyebut “as expected”.
  fix: Buat satu baris QA untuk tiap kasus flow, dengan hasil aktual yang menjelaskan snapshot dan approver yang tampil.
- id: F3
  severity: low
  rule: Writing standard
  path: docs/qa/2026-11-23-wo-recommendation-signature.md:109
  evidence: Kalimat yang dimulai “One row per case…” melebihi batas 25 kata untuk kalimat deskriptif.
  fix: Pecah kalimat tersebut menjadi beberapa kalimat pendek.

Coverage: Memeriksa delta r9→r10, bagian flow dan QA yang berubah, kode upload dan delete signature, approval tunggal dan bulk, demotion DRAFT, pemuatan approver, tampilan reader, helper latest-approver, dan `printSignatureBoxes`. Mermaid tidak memakai titik koma dalam teks.  
Limitations: Tidak menjalankan tes sesuai instruksi. Bukti sesi Orca dan MinIO dirujuk dari laporan QA, tidak diverifikasi ulang secara langsung.

## Dispositions

- F1 (medium): accepted. The diagram shows the presign inside the API (no S3 call) and the browser loading the image from S3.
- F2 (medium): accepted. AS2 split into AS2 (approve without a signature) and AS2b (several approvers, latest shown), each with its actual result.
- F3 (low): accepted. The long sentence is split.
