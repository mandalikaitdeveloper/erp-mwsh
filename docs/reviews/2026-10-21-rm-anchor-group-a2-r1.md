# DESIGN+PLAN review A2 r1

- Reviewed commit: `506bbeba`
- Reviewer: codex-cli 0.163.0, `gpt-6.1-sol`, effort low, read-only

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Rumus contoh AC13 benar. Backfill belum menjamin konversi tersimpan tetap sama; batas hasil derivasi dan urutan compatibility contract juga belum lengkap.

Findings:
- id: A1
  severity: high
  rule: BR16, S12, D13
  path: docs/plans/2026-10-21-rm-anchor-group.md:161
  evidence: Backfill memakai `reference_packs = 1` dan menyimpan hasil perkalian dalam `Decimal(18,4)`. Konversi lama `0.357142857`, isi pack `100`, menghasilkan `35.7143`; saat disimpan ulang, konversi menjadi `0.357143`. Nilai lama yang legal juga bisa melampaui batas baru: `1,000,000 × 100,000 = 100,000,000,000`, sedangkan batas reference quantity hanya `1,000,000,000`.
  fix: Tentukan representasi backfill yang mempertahankan seluruh konversi lama secara tepat dan memenuhi bounds. Tambahkan verification migrasi serta edit-save tanpa perubahan, termasuk nilai presisi sembilan desimal dan batas maksimum.

- id: A2
  severity: medium
  rule: BR3, BR16, S12
  path: docs/modules/forecast/anchor-group/data.md:62
  evidence: Bounds input tidak menjamin hasil derivasi memenuhi `stock_per_anchor_unit > 0, ≤ 1,000,000`. Input legal `reference_stock_quantity = 0.0001`, `reference_packs = 100000`, `units_per_pack = 100000` menghasilkan `0.00000000000001`, menjadi nol pada skala sembilan desimal. Input `1,000,000,000 / (1 × 1)` melampaui batas maksimum.
  fix: Tetapkan rounding hasil derivasi, validasi setelah rounding, status/error field, dan rollback tanpa perubahan. Petakan kedua kasus ke verification shared/service.

- id: A3
  severity: medium
  rule: H06
  path: docs/plans/2026-10-21-rm-anchor-group.md:162
  evidence: A2.2 menghapus request field sebelum A2.3/A2.4 memperbarui konsumen. Form saat ini mengakses `RequestRmAnchorGroupSchema.shape.stock_per_anchor_unit`; service membaca `body.stock_per_anchor_unit`. Ownership contract hanya mengizinkan compatibility files T4a/T4b, bukan konsumen A2. Tidak ada compatibility task atau contract-lock SHA A2.
  fix: Tambahkan compatibility task dan ownership eksplisit sebelum contract lock/fork. Perbarui konsumen BE/FE terdampak, jalankan kedua typecheck, lalu catat SHA A2 sebelum pekerjaan paralel.

- id: A4
  severity: medium
  rule: BR17
  path: docs/plans/2026-10-21-rm-anchor-group.md:163
  evidence: Verification hanya menyebut AC13, yang memeriksa angka tampilan. Belum ada pemeriksaan bahwa perubahan `minimum_order_packs` tidak mengubah recommendation atau purchasing MOQ. Semantik menghapus nilai tersimpan juga belum ditentukan: request “optional”, DB nullable.
  fix: Tentukan kontrak kosong/null untuk menghapus minimum order. Tambahkan verification create, edit, clear, serta perbandingan recommendation dan supplier `min_buy` sebelum/sesudah perubahan.

- id: A5
  severity: low
  rule: H06
  path: docs/modules/forecast/anchor-group/README.md:129
  evidence: SOP menyatakan “Additive only”, tetapi A2 menghapus request field. `data.md:86` menyatakan “No derived value is stored”, tetapi BR16 mewajibkan penyimpanan hasil derivasi. BR16/BR17 juga berstatus implemented pada tahap DESIGN + PLAN.
  fix: Selaraskan SOP compatibility, penjelasan penyimpanan, dan status A2 dengan desain serta tahap aktual.

Coverage: Diff A2, README, data, API, UI, flow, seluruh plan, ownership, dependencies, serta konsumen schema/service/form terkait. BR16 dan AC13 terpetakan; verification BR17 belum lengkap. Rumus contoh: `5000 / 14000 = 0.357142857…`; minimum 20 pack = `714.29 KG`. Batas scope FG KA-0.4MM, forecast, dan supplier MOQ konsisten.

Limitations: Tanpa tes, gates, migrasi, atau perubahan file sesuai instruksi. Review terikat commit `506bbeba4bf923afc87aecf10b669a9ac6601167`; bukan approval implementasi atau audit keamanan runtime.


## Dispositions

A1–A5 accepted. A1: `reference_stock_quantity` Decimal(24,9), max 1e11, exact backfill, AC14. A2: round half-up to 9, validate after rounding, 422. A3: compat task A2.2b before the A2 contract SHA. A4: null clears; recommendation and supplier min_buy unchanged (AC13). A5: SOP H06, data.md storage, status planned.

## Round 2

Reviewed `a15ba219`: REVISE A3 (medium), A5 (low). Both accepted: A2.2b now owns every typed test fixture; ui.md form status split.

## Round 3

Reviewed `0ffff03b`: APPROVED.
