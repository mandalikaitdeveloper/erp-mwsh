# CODE review be r2 — item S3b-1 RM Recommendation

- Reviewed commit: 3c31c2f95 (delta 0c850066a..3c31c2f95)
- Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only`; 2 slices of 7 files

## Slice 1

Verdict: REVISE  
Summary: **[Certain]** Temuan S1 F2 dan S11 F1/F2 yang termasuk slice ini sudah ditangani; tes Discontinue kini memeriksa Work Order item dan mempertahankan hasil baris lama. Namun, cleanup fixture Discontinue sekarang menghapus kategori dan unit berdasarkan prefix, sehingga bisa menghapus data yang tidak dibuat tes.

Findings:
- id: F1
  severity: medium
  rule: T04
  path: apps/api/src/test/forecast/discontinue/discontinue.fixtures.ts:21
  evidence: `cleanupDiscontinue()` menghapus `itemCategory` dan `unit` dengan nama berawalan `FDISC-CAT` atau `FDISC-UNIT`. Pencocokan prefix tidak membuktikan bahwa baris itu dibuat oleh tes ini.
  fix: Simpan ID kategori dan unit yang dibuat fixture, lalu hapus hanya ID tersebut. Jika fixture memakai baris yang sudah ada, pulihkan atau biarkan baris itu.

- id: F2
  severity: medium
  rule: T06
  path: apps/api/src/test/forecast/rm/rm-issuance-order.test.ts:44
  evidence: Cleanup menghapus seluruh `productionRecipe` yang item induknya memakai prefix `PREFIX` dan memiliki FO-ALK sebagai komponen. Resep tersebut tidak dibatasi pada ID FG yang dibuat callback ini, sehingga cleanup dapat menghapus resep fixture lain.
  fix: Catat ID resep yang dibuat callback ini dan hapus hanya resep tersebut atau baris resep yang dibuatnya.

Coverage: Diff slice 1; tes hitung dan simpan Discontinue; fixture item planning; tes baca RM Forecast; tes issuance order dan item scope; disposisi r1 untuk temuan yang disebut.  
Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak memeriksa file sumber di luar delta, selain bagian yang diperlukan untuk menilai risiko cleanup.

## Slice 2

Verdict: REVISE
Summary: [Certain] Tes baru pada legacy group map menunjukkan supplier milik item tidak dibaca dan grup RM lama tetap `TESTER`. Namun, cleanup Prodev menghapus item berdasarkan prefix bersama, bukan ID yang dibuat tes.

Findings:
- id: F1
  severity: medium
  rule: T04
  path: apps/api/src/test/prodev/prodev.fixtures.ts:17
  evidence: `cleanupProdev()` menghapus semua item dengan SKU berawalan `PRDV-`. Fixture baru membuat Work Order item dengan prefix yang sama, sehingga cleanup dapat menghapus item milik tes lain yang memakai prefix tersebut.
  fix: Catat ID item yang dibuat fixture dan hapus baris terkait berdasarkan ID tersebut.

Coverage: Delta pada ketujuh file dalam `r2-slice2.files`; disposition r1; tes legacy group map, cleanup Prodev, dan fixture item-planning terkait. Tidak ditemukan assertion yang dilemahkan pada hunks yang diperiksa.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau. S3 F1, S5 F1, dan S11 F1/F2 tidak berada pada file dalam slice ini.

## Dispositions

- Slice 1 F1, Slice 1 F2, Slice 2 F1 (medium, prefix-based cleanup): rejected with evidence. Prefix cleanup with a
  file-scoped prefix is the existing fixture convention: `discontinue.fixtures.ts:13-17` and `prodev.fixtures.ts:12-15`
  at 0c850066a already delete by `${PREFIX}-` / `prdv-`; the delta adds rows in the same style with the same file-scoped
  prefixes (`FDISC`, `PRDV`, the `rm-issuance-order` file `PREFIX`). ADR 0011 gives each test worker its own database.
  Round 1 S5 F1 was different: it deleted by real business SKUs (`FO-ALK`, `KTP-GOR`, `KTL-HOL`, `KA-0.6MM`), which the fix
  removed. The recipe cleanup in `rm-issuance-order.test.ts:44` is limited to recipes of items with the file prefix.

Result: no high or medium finding open → APPROVED (review-loop.md step 3).
