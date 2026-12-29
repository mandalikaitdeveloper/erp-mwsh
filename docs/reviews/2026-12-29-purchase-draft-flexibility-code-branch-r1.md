# CODE review: purchase draft flexibility, whole branch

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (task T73, CODE review of the whole branch)
- Branch: `feature/purchase-draft-flexibility`, base `a26f39deb5` (staging)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `9668c8a4e0` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `c707380279` | br1-s1 contract, migrations, basis | APPROVED | – |
| 1 | `c707380279` | br1-s2 the three actions side by side | REVISE | br1-s2-F1 medium: the merge scope check ran before the replay lookup (BR18, S11) |
| 1 | `c707380279` | br1-s3 reads and marks | APPROVED | – |
| 1 | `c707380279` | br1-s4 FE action pages and footer | REVISE | br1-s4-F1 low: the merge selection was not an unsaved change for Batal (DS-M03) |
| 1 | `c707380279` | br1-s5 FE marks, docs vs code | REVISE | br1-s5-F1 medium: the supplier change history formatted both prices in the current PO currency (BR21, AC31) |
| 2 | `9668c8a4e0` | br2 (delta `c707380279..9668c8a4e0`) | APPROVED | – |

Fixes: br1-s2-F1 in `ec655a331e` (`runPoAction` option `before`, after the stored lookup), br1-s5-F1 in `e8aa16ab8d` (additive
`currency_before` and `currency_after` on `supplier_changes[]`, derived per row), br1-s4-F1 in `9668c8a4e0`. Each fix has a test that
failed before it. Gates after the fixes: shared gate, api purchase tests, api gate, web gate, web `test:ui`, and `check-parity --strict` exit 0.

## Reviewer output (verbatim)

### br1-s1

```text
Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan cacat pada contract, migrasi, lock order, idempotency, guard jumlah WO, recompute/version, `writeLineJoins`, atau bentuk history dan unit event yang diperiksa.

Findings:  
- None.

Coverage: Membaca `api.md`, `data.md`, `flow.md`, kedua migration SQL, migration test, serta berkas inti `draft-action` untuk locking, request, line writes, recompute, history, dan unit event. Memeriksa pemakaian `bumpVersion`, `writeLineJoins`, dan guard jumlah WO pada tiga action service.

Limitations: Tidak membaca seluruh `../branch.diff` di luar slice ini. Tidak menjalankan test atau perintah `git`, sesuai batasan review.
```

### br1-s2

```text
Verdict: REVISE  
Summary: **[Certain]** Merge checks current draft permissions before looking up the idempotency key. That breaks the documented replay behavior when permissions change after a successful merge.

Findings:
- id: br1-s2-F1
  severity: medium
  rule: BR18, S11
  path: apps/api/src/modules/application/purchase/po/merge/merge.service.ts:394
  evidence: `mergeDrafts` calls `assertDraftsInWriteScope` before `runPoAction`; the documented idempotency flow says replay lookup happens before state checks, and the API says a replay after drafts change returns the stored result. A buyer whose category permission was revoked after a successful merge gets 404 on retry instead of the stored response.
  fix: Move the scope check after the initial idempotency lookup and before action execution. Preserve AB4’s 404 check for new requests, and add a test that revokes scope after success and retries the same key.

Coverage: Read the three action services, their routes and controllers, the shared action/idempotency code, relevant tests, the cross-track test, the draft-flexibility docs and plan, and the matching diff sections.  
Limitations: Did not run tests or inspect unrelated parts of the branch diff.
```

### br1-s3

```text
Verdict: APPROVED
Summary: Tidak ditemukan defect pada slice br1-s3. Pembacaan detail dan inbox, aturan WO belum dibelikan, timeline, dan fixture lintas track sesuai kontrak yang diperiksa.

Findings:
- None.

Coverage: Membaca sumber `readSupplierChanges`, flag `supplier_changed` pada inbox approval, query `fetchItemWorkOrderUnboughtMap` dan `fetchItemWorkOrderPoGapMap`, mapper timeline, tes supplier changes, tes lintas track, serta aturan BR21 dan BR25–BR26 di dokumen sumber. Konfirmasi pembacaan supplier changes mencakup urutan lama-ke-baru, baris tanpa harga awal, dan harga tersimpan rusak. Flag inbox memakai satu `groupBy` per halaman; query WO memakai satu statement, filter General WO, status PO yang dihitung, dan batas 24 entri.
Limitations: Tidak menjalankan tes atau gate karena instruksi membatasi pemeriksaan ke pembacaan file. Tidak meninjau bagian diff di luar slice br1-s3.
```

### br1-s4

```text
Verdict: REVISE  
Summary: [Certain] The merge page does not treat draft selection or the main-draft choice as unsaved changes. Batal can leave the page without the confirmation required by the shared-footer contract.

Findings:
- id: br1-s4-F1
  severity: low
  rule: DS-M03, ui.md Shared footer of the action pages
  path: apps/web/src/features/purchase/po/merge/components/merge-page.tsx:186
  evidence: `cancel.dirty` only checks `reason !== ""`. Adding or removing drafts and changing the main draft update the page’s selection, but Batal skips “Buang perubahan?” when the reason is blank.
  fix: Track the initial draft selection and main draft, and set `dirty` when either differs or the reason has changed. Add a page test that changes the selection, clicks Batal, and expects the confirmation dialog.

Coverage: Read the draft-flexibility UI contract, relevant shared-footer and blocker-row code, merge page, selection toolbar, form schemas, and focused portions of `../branch.diff`.  
Limitations: Did not run tests or inspect unrelated portions of the whole-branch diff.
```

### br1-s5

```text
Verdict: REVISE  
Summary: [Certain] Perubahan supplier dapat mengganti currency draft, tetapi bagian riwayat memformat kedua harga dengan currency draft saat ini. Nilai sebelum perubahan dapat tampil dengan simbol currency yang salah.

Findings:
- id: br1-s5-F1
  severity: medium
  rule: BR21, AC31
  path: apps/web/src/features/purchase/po/components/po-supplier-changes-section.tsx:41
  evidence: `unit_price_before` dan `unit_price_after` sama-sama diformat memakai prop `currency`, yaitu currency PO saat ini. Supplier change dapat mengubah currency draft, sementara `supplier_changes[]` tidak menyertakan currency historis. Akibatnya, harga sebelum perubahan salah dilabeli setelah currency berubah.
  fix: Sertakan currency sebelum dan sesudah perubahan dalam data `supplier_changes[]`, lalu format setiap harga dengan currency yang sesuai.

Coverage: Membaca `api.md`, `README.md`, dan `ui.md` draft flexibility; komponen detail PO, bagian perubahan supplier, header periode, badge approval, chip RM dan teks history; `api.md` serta README/data recommendation approval; Postman request path untuk keenam endpoint PU2.  
Limitations: Tidak menjalankan tes atau aplikasi. Tidak memeriksa seluruh diff 23.000 baris; pemeriksaan dibatasi pada berkas dan klaim slice yang diminta.
```

### br2

```text
Verdict: APPROVED  
Summary: [Certain] Delta memperbaiki ketiga temuan round 1 pada penyebabnya. Pemeriksaan sumber tidak menemukan cacat baru; tes tidak dijalankan karena dapat menulis ke repositori.

Findings:
- Tidak ada.

Coverage: Delta `../br2.diff`; implementasi merge dan idempotensi; pembaca riwayat perubahan supplier dan schema shared; komponen merge serta tes terkait; docs `README.md`, `api.md`, `data.md`, `flow.md`, dan `ui.md`; katalog aturan backend dan frontend; `AGENTS.md`.

Limitations: Tidak menjalankan tes atau pemeriksaan yang dapat menulis.
```
