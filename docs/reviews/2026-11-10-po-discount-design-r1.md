# Review: po-discount — DESIGN r1

- Reviewed commit: `27c31c0431ff9a1a4204bdd05e98991251f59cb2`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/modules/purchase/po-discount/`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Desain menetapkan rumus diskon, tetapi belum menutup invariant pada perubahan subtotal, pembatalan sisa, dan pembulatan IDR. Catatan kompatibilitas API juga belum menyelesaikan dampak pada tab web lama.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/purchase/po-discount/data.md:43-45
  evidence: Dokumen menyebut migrasi mungkin perlu menambah event perubahan `subtotal_amount`, tetapi membiarkannya sebagai pemeriksaan nanti. Trigger saat ini hanya berjalan pada perubahan flag PO dan perubahan baris charge (`apps/api/prisma/migrations/20261028125042_wo_single_approval/migration.sql:73-81`). Perubahan subtotal langsung di database dapat membuat jumlah diskon melebihi subtotal tanpa memicu aturan BR3, meskipun AC18 mengharuskan database menolaknya.
  fix: Tetapkan trigger pada perubahan `subtotal_amount` sebagai bagian desain BR3, lalu cakup jalur itu dalam kriteria migrasi.

- id: F2
  severity: medium
  rule: D13, S12
  path: docs/modules/purchase/po-discount/README.md:90
  evidence: BR3 membatasi diskon terhadap subtotal, tetapi tidak menetapkan hasil pembatalan sisa ketika subtotal turun. Jalur itu menghitung ulang subtotal, mempertahankan nominal `FIXED`, lalu menulis ulang charge (`apps/api/src/modules/application/purchase/po/po.service.ts:1772-1803`). Contoh: subtotal 1.000.000 dengan diskon tetap 800.000; pembatalan sisa menurunkan subtotal menjadi 500.000, sehingga diskon melampaui subtotal.
  fix: Tetapkan perilaku pembatalan untuk kasus tersebut dan tambahkan kriteria penerimaan serta cakupan tesnya.

- id: F3
  severity: medium
  rule: S12
  path: docs/modules/purchase/po-discount/README.md:93-94
  evidence: BR3 membatasi jumlah diskon dalam mata uang PO, sedangkan BR6 membulatkan setiap bagian IDR secara terpisah. Dengan subtotal 0,03, tiga diskon tetap masing-masing 0,01, dan kurs 2,5, subtotal IDR menjadi 0,08 tetapi diskon IDR menjadi 0,09. Hasilnya tagihan atau total IDR negatif, bertentangan dengan aturan uang nonnegatif.
  fix: Tetapkan aturan pembulatan diskon IDR yang menjaga saldo tidak negatif, lalu tambahkan kasus batas non-IDR dengan beberapa baris diskon.

- id: F4
  severity: medium
  rule: D13
  path: docs/modules/purchase/po-discount/README.md:95
  evidence: BR8 hanya menjelaskan pemilihan `treatment`, sedangkan model menyimpan `treatment` dan `billed_by` sebagai satu snapshot (`apps/api/prisma/schema.prisma:1507-1509`). Jika kategori lama bersnapshot `THIRD_PARTY` lalu master berubah menjadi `DISCOUNT`/`SUPPLIER`, penulisan ulang dapat menghasilkan pasangan `DISCOUNT`/`THIRD_PARTY` yang melanggar BR1, atau mengubah penagih tanpa aturan bisnis yang terdokumentasi.
  fix: Definisikan pemilihan kedua nilai snapshot secara berpasangan, termasuk dampaknya pada tagihan supplier dan termin.

- id: F5
  severity: medium
  rule: H06
  path: docs/modules/purchase/po-discount/README.md:170-172
  evidence: Pertanyaan kompatibilitas masih berstatus TBD. Web saat ini mem-parsing respons detail saat runtime (`apps/web/src/features/purchase/po/po.service.ts:133-135`), dan skema `charge_breakdown` menolak kunci tambahan (`packages/shared/src/purchase/po/po.schema.ts:360-367`). Tab yang masih memakai bundle lama dapat gagal mem-parsing respons setelah API mengirim `discount`; deploy web dan API bersamaan tidak memperbarui bundle pada tab terbuka.
  fix: Putuskan strategi kompatibilitas untuk klien lama, lalu dokumentasikan perilaku rollout dan kriteria penerimaannya.

- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/po-discount/README.md:38-42
  evidence: Bagian temuan menyebut preview dan print, tetapi tidak mencatat pembaca detail yang terdampak. `PoChargeBreakdownCard` membaca `charge_breakdown` dan menampilkan scope PO (`apps/web/src/features/purchase/po/components/po-charge-breakdown-card.tsx:9-26`); `po-lines-table.tsx:42` menampilkan nominal charge.
  fix: Tambahkan kedua pembaca detail tersebut ke daftar temuan codebase.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; keempat dokumen `docs/modules/purchase/po-discount/`; katalog backend dan frontend, `docs/DESIGN.md`, kebijakan tes, dan discovery; formula PO, skema shared, model Prisma, trigger, pembatalan sisa, amend, approval, preview, detail, dan print.
Limitations: Plan tidak termasuk cakupan DESIGN. Tes dan gate tidak dijalankan sesuai instruksi.
## Dispositions

- F1: accepted. Checked `apps/api/prisma/migrations/20261028125042_wo_single_approval/migration.sql:73-76`:
  the trigger on `purchase_orders` fires only on the two flags. `data.md` now adds the two subtotal
  columns to the trigger; README AC26 covers it.
- F2: accepted. Checked `apps/api/src/modules/application/purchase/po/po.service.ts:1772-1803`. README
  BR3 names remainder cancel as a writer; new BR3a refuses the cancel; AC20 and AC21 cover it. The
  choice between "refuse" and "lower the discount" is a business rule: it goes to the user (Open
  questions, L022).
- F3: accepted. The example is correct (0.08 against 0.09). README BR6 caps each discount IDR
  amount to the subtotal IDR left; BR3 and the trigger also check IDR; AC22 uses the example.
- F4: accepted. README BR8 now moves `treatment` and `billed_by` as one pair; AC23 and AC24 cover
  both directions.
- F5: accepted. Checked `apps/web/src/features/purchase/po/po.service.ts:126-135`: the web parses with
  the strict schema. `charge_breakdown.discount` is optional and sent only for a PO with a discount
  row; README H06, AC25, Rollout step 1, and `api.md` state it.
- F6: accepted. Both readers are in README Codebase findings.
