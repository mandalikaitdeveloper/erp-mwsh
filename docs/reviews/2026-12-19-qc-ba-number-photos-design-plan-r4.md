# DESIGN+PLAN review r4 — qc BA number and defect photos

- Reviewed commit: `a4f72cb97` (delta `d2f3d8d41..a4f72cb97`)
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:opus-5.5)

## Reply

Verdict: REVISE

Summary: [Certain] Dua dari lima temuan putaran 3 sudah selesai. Urutan penguncian masih memungkinkan penolakan sebelum permintaan lama selesai. Dokumentasi pemulihan halaman lama dan jalur kesalahan foto juga belum lengkap.

Findings:
- id: R4-F1
  severity: high
  rule: S11, FS12, T08
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:102-104
  evidence: `incoming.decision.service.ts:168-173` menyimpan foto sebelum transaksi. `incoming-lock.shared.ts:75-82` baru mengunci PO dan Incoming dalam transaksi. Permintaan lama dengan enam foto dapat tertahan saat mengunggah foto. Pengiriman ulang melalui server baru dapat memperoleh kunci lebih dahulu, membaca replay kosong, lalu mengembalikan 422. Permintaan lama kemudian berhasil. T9 hanya menguji urutan ketika permintaan lama memperoleh kunci lebih dahulu. Pemeriksaan replay kedua juga terjadi sebelum penguncian lot.
  fix: Tetapkan prosedur deployment yang menyelesaikan seluruh permintaan versi lama sebelum mengaktifkan aturan baru. Alternatifnya, koordinasikan kedua versi sebelum penyimpanan foto. Tambahkan pengujian ketika pengiriman ulang memperoleh kunci PO lebih dahulu.

- id: R4-F2
  severity: medium
  rule: FS10, FS12, FQ08
  path: docs/modules/qc/final-decision/README.md:439
  evidence: SOP menyatakan halaman lama menampilkan kedua kode baru sebagai hasil tidak pasti hingga reload. `apps/web/src/lib/mutation-outcome.ts:15-17` menggolongkan 422 dengan body sebagai kegagalan pasti pada pengiriman pertama. `use-command-outcome.ts:191-198,246-256` membedakan pengiriman pertama dari pengiriman ulang. `use.qc-command.ts:65-69` melepaskan percobaan saat halaman ditutup. Setelah reload, kunci lama tidak lagi melindungi pengiriman baru. T14 belum menetapkan pengujian pemulihan dengan daftar kode lama secara eksplisit.
  fix: Bedakan pengiriman pertama dan pengiriman ulang pada SOP. Jelaskan bahwa reload melepaskan kunci dan payload lama. Tambahkan pengujian daftar kode lama untuk replay berhasil, kedua penolakan baru, penolakan struktural, konflik payload, dan pemulihan setelah reload.

- id: R4-F3
  severity: low
  rule: H06, BR53
  path: docs/modules/qc/lot-inspection/api.md:169
  evidence: Tabel sudah membedakan kedua kode, tetapi hanya menyebut “at that position”. `incoming-decision-photos.shared.ts:43` menetapkan `decision_items.0.defects` untuk lebih dari 30 referensi. `incoming-decision.schema.ts:35` dan `incoming-multipart.shared.ts:79-81` menghasilkan jalur field `file_position` untuk posisi di atas 30. Kedua jalur belum tercantum sebagaimana diminta R3-F5.
  fix: Cantumkan `decision_items.0.defects` untuk `QC_DEFECT_PHOTO_INVALID` akibat jumlah referensi. Cantumkan `decision_items.0.defects.<i>.photos.<j>.file_position` untuk `VALIDATION_ERROR` akibat posisi file.

Round 3 check:
R3-F1: not fixed
R3-F2: fixed
R3-F3: not fixed
R3-F4: fixed
R3-F5: not fixed

Limitations: [Certain] Tinjauan statis terbatas pada delta `d2f3d8d41..a4f72cb97`, disposisi sebelumnya, dan referensi terkait. HEAD sesuai commit target. Posisi tim belum terverifikasi karena `origin/main` tidak terjangkau. Tes dan gate tidak dijalankan. Tidak ada berkas yang diubah, dibuat, atau dihapus.

## Dispositions

- R4-F1: accepted with the reviewer option "deployment procedure". The cross-version case where an old request is still storing photos is not ordered by the locks. README SOP "Deploy of the change" requires a drain of the old process and names the residual risk; plan N3 points to it. A test cannot run two API versions at once.
- R4-F2: accepted in part. The SOP now separates the first send (sure failure) from a resend (uncertain until reload) and explains why a new key after the reload repeats no save. A new test of an old code list is not added: the old bundle is not in this branch, and the generic resend paths are tested in `use.command-outcome.test.tsx:282`.
- R4-F3: accepted. lot-inspection api.md names both paths.
