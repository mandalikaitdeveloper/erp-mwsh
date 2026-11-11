# Review: po-discount — DESIGN r3

- Reviewed commit: `2d5647941a5d88665b2e26331c20ce4c94c4d6d9`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/modules/purchase/po-discount/`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Dua temuan medium masih terbuka: keputusan H06 mengizinkan perubahan kontrak yang dilarang katalog, dan aturan pembatalan sisa bertentangan dengan AC21. Status aktor juga menyebut fitur yang belum tersedia sebagai implemented.

Findings:
- id: F1
  severity: medium
  rule: H06
  path: docs/modules/purchase/po-discount/README.md:177
  evidence: SOP mengizinkan penambahan `charge_breakdown.discount` ke schema strict, lalu menyatakan tab lama gagal membaca PO yang memiliki diskon. Katalog backend melarang penambahan key ke response schema strict yang dibaca klien ter-deploy (`.agents/skills/backend-dev-flow/references/rules.md:131`); instruksi reload pada baris 193–194 tidak mencegah tab lama menerima respons tersebut.
  fix: Tetapkan strategi kontrak yang tetap kompatibel dengan tab lama, lalu perbarui keputusan H06, kontrak API, dan rollout agar sesuai strategi itu.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/purchase/po-discount/README.md:111
  evidence: BR3a menyatakan pembatalan sisa tidak pernah mengubah nominal diskon. AC21 pada baris 147 menyatakan diskon `PERCENT` mengikuti subtotal baru dan pembatalan berhasil. Kode pembatalan menghitung ulang charge dari subtotal baru (`apps/api/src/modules/application/purchase/po/po.service.ts:1773-1783`).
  fix: Batasi BR3a pada diskon `FIXED`, atau tentukan aturan lain yang konsisten untuk diskon `PERCENT`; selaraskan keputusan pengguna dan kriteria penerimaan.

- id: F3
  severity: low
  rule: -
  path: docs/modules/purchase/po-discount/README.md:83-85
  evidence: Ketiga kemampuan terkait diskon ditandai `implemented`, tetapi enum treatment saat ini belum memuat `DISCOUNT` (`apps/api/prisma/schema.prisma:105-110`), dan label frontend hanya mencakup empat treatment lama (`apps/web/src/features/master/charge-category/charge-category.labels.ts:3-8`).
  fix: Tandai kemampuan menambahkan dan memakai treatment `DISCOUNT` sebagai `planned`.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README.md, data.md, api.md, ui.md modul; review DESIGN r1 dan r2; katalog backend/frontend, aturan D13 dan H06, docs/DESIGN.md, discovery §5, dan testing-policy. Saya memeriksa rumus total dan charge, draft create/replace, financials edit, submit, approve, preview approval, amend, remainder cancel, schema, trigger, pembaca detail, preview web, dan print. HEAD cocok dengan commit yang ditinjau.

Limitations: Plan tidak termasuk cakupan DESIGN. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1: accepted. Checked `.agents/skills/backend-dev-flow/references/rules.md:131` (H06, L034) and
  `packages/shared/src/purchase/po/po.schema.ts:506-591`: the PO response object is not strict. The
  discount sum moves to a new PO-level field `charge_discount`; `charge_breakdown` gets no key
  (README BR7, H06, AC25, AC31; `api.md`; `ui.md`). The enum value `DISCOUNT` on a charge row stays a
  break for an old browser tab on a PO with a discount row. H06 allows it when the user is told and
  the web changes in the same change; the user is told in the session report of 2026-11-11.
- F2: accepted. README BR3a now covers `FIXED` only and states the `PERCENT` behavior; it agrees
  with AC21 and with `po.service.ts:1773-1783`.
- F3: accepted. The three actor rows are `planned`; only the keys are implemented.
