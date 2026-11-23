# CODE review r6 — bugfix/po-list-infinite-autoload (plan mini 4, review round 3 of that plan)

- Reviewed commit: f59dc9338; delta `git diff 0b51d3a91..f59dc9338 -- apps/web`
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort medium, read-only
- Note: r1–r3 reviewed plans 1–3 (closed APPROVED at r3). r4 onward is the review of plan mini 4; this is its
  round 3, inside the cap of 5.

Verdict: REVISE (r5-F1 and r4-F1 confirmed fixed)

## Findings and dispositions

- r6-F1 (low): `use-revalidate-field-errors.ts:45` reads the internal `form.control._formState.errors`.
  **Accepted:** react-hook-form 7.85.0 exposes `form.subscribe({ formState: { errors: true }, callback })`; keep the
  latest errors in a ref from that subscription and read the ref in the `watch` callback.

## Raw reply

Verdict: REVISE  
Summary: [Certain] r5-F1 diperbaiki: error manual pada field lain dipertahankan, sementara field yang berubah tetap divalidasi. [Certain] Tes duplikat RM juga memastikan error pada baris lain hilang setelah RM pertama berubah. Ada pemakaian API internal react-hook-form yang punya alternatif publik.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/features/purchase/po/components/form/use-revalidate-field-errors.ts:45
  evidence: Hook membaca `form.control._formState.errors`, properti internal berawalan underscore. Tipe publik `UseFormReturn` menyediakan `subscribe`, dengan `formState.errors` pada callback; tipe tersebut tersedia di versi terpasang, react-hook-form 7.85.0. `getFieldState` juga publik, tetapi hanya membaca satu path dan tidak menyediakan daftar path error.
  fix: Simpan error terbaru dalam ref melalui `form.subscribe({ formState: { errors: true }, callback })`, lalu baca ref itu di callback `watch`. `form.formState.errors` bukan pengganti langsung di callback karena nilainya berasal dari snapshot render; `useFormState` juga memperbarui state melalui render.

Coverage: Memeriksa delta r6, hook revalidasi, tes baru, perubahan tes editor, disposisi r5-F1, aturan frontend dan forms, kebijakan testing, serta tipe dan implementasi react-hook-form terpasang. r5-F1 lolos untuk `server`, `validation`, dan `supplier-rm-query`; path yang berubah tetap masuk ke `trigger`. r4-F1 lolos: tes memastikan error `custom` duplikat pada baris 2 hilang setelah baris 1 berubah.  
Limitations: Tidak menjalankan tes atau Git sesuai instruksi. Berkas integrasi wizard yang disebut tidak memiliki bagian dalam delta; perubahan tes editor ada di `po-editor.test.tsx`, dan bagian itu yang diperiksa.