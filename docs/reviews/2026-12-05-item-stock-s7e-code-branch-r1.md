# Item stock S7e — CODE review branch r1

Reviewed commit: `fc7460706` (branch `feature/item-stock-reject-return`, PR base `staging`), diff base `8fbfa9104`.
Reviewer: Codex CLI via Orca, model gpt-6-luna, effort high, slices W1 (contract and migrations), W2 (BE and FE integration), W3 (docs and records).

```text
Verdict: APPROVED
Summary: [Certain] Schema, migrasi, dan kontrak W1 cocok dengan S7e. Saya tidak menemukan temuan terbuka tingkat medium atau high.

Findings:
- None

Coverage: Membaca diff slice, membandingkan schema/migrasi dengan data.md dan api.md S7e, memeriksa batas nilai RETURN pada tabel legacy, kolom kontrak serta call site producer/consumer, RBAC, dan penghapusan skema reject lama.
Limitations: Tidak menjalankan tes sesuai instruksi; tidak meninjau implementasi di luar slice selain mencari producer dan consumer kontrak.

=====

Verdict: REVISE
Summary: [Certain] Dokumen S7e ditandai implemented dan rute Postman yang diperiksa sesuai dengan family endpoint. Ada satu ketidakkonsistenan status ADR pada plan; tidak ada temuan medium atau high yang saya buktikan.

Findings:
- id: W3-F1
  severity: low
  rule: -
  path: docs/plans/2026-12-05-item-stock-s7e.md:4
  evidence: Baris ADR di plan menyebut ADR 0027 berstatus '(Proposed)', sedangkan docs/architecture/0027-item-stock-return-condition-and-documents.md:3 menyebut 'Status: Accepted (user start bundle, 2026-12-05; implemented on feature/item-stock-reject-return)'. Status plan jadi stale dan membingungkan otoritas desain.
  fix: Ubah label ADR 0027 pada baris plan menjadi Accepted.

Coverage: Memeriksa slice docs yang ditugaskan untuk status S7e, pemetaan BR65–BR75 dan AC124–AC143, ledger/verifikasi plan, security evidence, catatan review, dan endpoint Postman terhadap family route backend. Security evidence BE dan FE berakhir dengan Status: PASS; folder Postman Dokumen Kondisi, Retur Outlet, dan Pemusnahan memuat rute yang sesuai.
Limitations: Pemeriksaan statis; tidak menjalankan test sesuai instruksi. Tidak melakukan diff mendalam setiap bukti tes terhadap isi test, dan tidak memverifikasi respons endpoint secara runtime.

=====

Verdict: APPROVED
Summary: [Certain] Saya memeriksa join layanan, route, permission, error, dan reserved quantity pada commit fc7460706. Tidak ada temuan medium atau high yang terbuka.

Findings:

Coverage: apps/api item-stock condition, outlet-return, disposal, shared route/controller; warehouse transfer service; web layanan dan hooks yang ditugaskan; seluruh halaman FG yang diminta; error mappings yang disebut; disposal Sisa formula terhadap reject_reserved_qty.
Limitations: Tidak menjalankan tes sesuai instruksi; tidak memeriksa perilaku runtime.
```

Result: APPROVED at `fc7460706` (W1 and W2 APPROVED; W3 REVISE with one low finding only, which counts as APPROVED, review-loop step 6).

## Accepted risks (low)

- W3-F1: the plan header still labels ADR 0027 "(Proposed)"; the ADR itself and the ADR index say Accepted. Left as is so that only metadata commits follow the approved commit (POLICY.md → Manual merge rule, item 3).
