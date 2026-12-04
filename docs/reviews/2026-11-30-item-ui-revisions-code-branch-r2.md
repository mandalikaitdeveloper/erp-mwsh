# CODE branch review r2 — item UI revisions (Standard, delta, last round)

Reviewed commit: 28633996b (delta b9b50c386..28633996b) · Reviewer: codex gpt-6-luna, effort medium, `codex exec -s read-only` · Previous: [r1](2026-11-30-item-ui-revisions-code-branch-r1.md)

Verdict: REVISE
Summary: [Certain] Semua temuan putaran pertama yang diterima sudah diperbaiki pada delta. Namun, perubahan Catat menambahkan jalur yang dapat membuang perubahan belum disimpan saat target URL berubah.

Findings:
- id: F1
  severity: medium
  rule: DS-O05
  path: apps/web/src/features/item/issuance/catat/catat-panel.tsx:66
  evidence: `key` berubah saat `item_id`, `year`, atau `month` berubah, sehingga React melepas panel dan seluruh state-nya. Jika pengguna mengedit kuantitas lalu navigasi browser mengubah target URL, panel terpasang ulang tanpa memanggil guard `requestChange` atau `requestClose`; perubahan hilang tanpa dialog “Buang perubahan?”. Tes target URL di `apps/web/src/test/item/issuance/catat/catat-page.test.tsx:321` hanya memeriksa perpindahan item, bukan perubahan saat formulir kotor.
  fix: Proses perubahan target melalui guard perubahan belum disimpan sebelum mereset selection atau memasang ulang panel.

Coverage: Delta yang diberikan; disposition putaran pertama; `import.schema.ts` dan tesnya; service template dan tesnya; combobox dan tesnya; komponen Sales Analytics `report-actions.tsx` dan `index.tsx`; panel Catat dan tes URL target.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau.

## Disposition

- F1 (medium): rejected with evidence. The guard `useItemPanelGuard` (`apps/web/src/features/item/issuance/catat/catat-panel.tsx:94`) lives inside the keyed `CatatPanelBody`. Its `useBlocker` blocks every navigation while the form is dirty (`apps/web/src/features/item/use-item-panel-guard.ts:22-26`, `shouldBlockFn` without an action filter; `@tanstack/history` runs blockers on popstate too). A URL target change from a router navigation or browser Back therefore stops at "Buang perubahan?" before the key changes; the remount happens only after "Buang". The QA black box adds the case "change a quantity, press browser Back → the dialog shows" (T22).

Result: every accepted r1 finding is fixed (reviewer: [Certain]); no open high or medium finding. The loop closes at the cap (Standard, 2 rounds).
