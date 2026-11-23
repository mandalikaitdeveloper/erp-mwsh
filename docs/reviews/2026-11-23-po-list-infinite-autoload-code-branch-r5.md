# CODE review r5 — bugfix/po-list-infinite-autoload (plan mini 4, r4-F1 fix)

- Reviewed commit: 0b51d3a91; delta `git diff 42b67d426..0b51d3a91 -- apps/web`
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort medium, `codex exec -s read-only`

Verdict: REVISE (r4-F1 confirmed fixed; one new medium finding)

## Findings and dispositions

- r5-F1 (medium, FF05): `use-revalidate-field-errors.ts:47` triggers every shown path, so the manual
  `supplier-rm-query` error (not produced by the schema) is cleared and only comes back when the line effect
  (`po-line-editor.tsx:161`) sets it again. **Accepted, widened by the coordinator:** the same path also clears a
  `server` error that `handleApiFormError` put on another field, although no client rule can confirm it. Fix:
  re-validate other shown paths only when their error comes from the schema; keep manual types (`server`,
  `supplier-rm-query`) on paths the user did not change; the changed path is still re-validated. Tests: the manual
  RM error never disappears while the list is pending (assert right after the change and after it settles), and a
  server error on another field survives an unrelated change.

## Candidate lessons

- A re-validation that triggers paths the user did not touch must skip errors that a schema cannot reproduce
  (`setError` with a manual or server type).

## Raw reply

Verdict: REVISE
Summary: [Certain] Tes regresi menunjukkan error duplikat RM pada baris 2 terhapus setelah RM baris 1 berubah. [Likely] Revalidasi juga dapat menghapus error khusus `supplier-rm-query` selama daftar RM masih memuat; tes baru tidak membuktikan error itu tetap ada setelah validasi asinkron selesai.

Findings:
- id: F1
  severity: medium
  rule: FF05
  path: apps/web/src/features/purchase/po/components/form/use-revalidate-field-errors.ts:47
  evidence: Saat error khusus `supplier-rm-query` tampil, perubahan field lain menjalankan `form.trigger(paths)` untuk semua jalur error. Schema tidak menghasilkan error khusus ini, sehingga validasi dapat menghapusnya. Pada `po-line-editor.tsx:161-165`, efek hanya memanggil `setError` saat daftar RM belum selesai dimuat dan supplier sedang bertransisi. Tes di `po-editor.test.tsx` hanya memeriksa pesan setelah jeda 50 ms, tanpa menguji kasus validasi yang menghapus error setelah perubahan field.
  fix: Pertahankan error bertipe `supplier-rm-query` selama query RM belum selesai, atau kecualikan tipe error tersebut dari revalidasi schema. Tambahkan regresi yang menunggu validasi selesai dan memastikan pesan tetap tampil sampai daftar RM siap.

Coverage: Membaca seluruh delta tersimpan; hook revalidasi, tes integrasi wizard, efek `supplier-rm-query` pada baris yang ditentukan; aturan frontend, skill forms, kebijakan testing, dan catatan ronde 4. Tes duplikat RM memeriksa perubahan RM baris 1 tanpa “Lanjut”; tidak melihat indikasi loop atau error sebelum “Lanjut”.
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak menjalankan Git atau memeriksa bagian lain dari repo.