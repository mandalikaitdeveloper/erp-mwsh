# Review DESIGN+PLAN r2 — item master data guards

Reviewed commit: `f9bdccba2` (delta `82751169a..f859d2307`) · Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high · Author: Claude Code claude-opus-5-5

```text
Verdict: REVISE
Summary: [Certain] F1–F4 putaran pertama sudah ditangani sebagian, tetapi DS-M07 belum lengkap, penolakan resend belum memenuhi syarat FS12, dan beberapa hasil AC10–AC11 tidak punya verifikasi yang cocok. Query rollout juga melewatkan sebagian benturan nama menurut BR5.

Findings:
- id: F1
  severity: medium
  rule: DS-M07
  path: docs/modules/master/unit/ui.md:25
  evidence: Desain hanya mencantumkan judul Alert dan tombol “Kirim Ulang”. DS-M07 juga mewajibkan isi peringatan dan tombol “Periksa Data”; keduanya tidak tercakup di desain atau AC10.
  fix: Cantumkan isi Alert dan aksi “Periksa Data” di desain serta acceptance criteria dan verifikasinya.

- id: F2
  severity: medium
  rule: FS12
  path: docs/modules/master/unit/README.md:100
  evidence: BR9 menyatakan resend create yang mendapat 409 `UNIT_NAME_TAKEN` membuktikan hasilnya. Namun, kunci T19/N5 hanya lokal dan tidak dikirim ke server, sehingga 409 tidak berasal dari replay check. Skenario: create pertama tidak tersimpan, lalu klien lain membuat nama yang sama sebelum resend.
  fix: Jangan perlakukan kode ini sebagai bukti replay. Verifikasi keadaan data secara eksplisit sebelum menyatakan outcome pasti, atau gunakan mekanisme yang memenuhi syarat replay FS12.

- id: F3
  severity: medium
  rule: AC10–AC11
  path: docs/plans/2026-12-07-item-master-data-guards.md:41-42
  evidence: T10 menguji tampilan uncertain dan konfirmasi tutup, tetapi tidak menyebut AC10 resend 201 menutup dialog dan menyegarkan daftar. T19 hanya menyebut resolusi 409 pada level logic; tidak memverifikasi bagian AC11 tentang dialog, refresh, dan toast.
  fix: Tambahkan verifikasi UI untuk hasil resend AC10 dan AC11, termasuk penutupan dialog, refresh daftar, dan pesan yang ditampilkan.

- id: F4
  severity: low
  rule: BR5, BR7
  path: docs/modules/master/unit/README.md:178
  evidence: Query mengelompokkan dengan `lower(trim(name))`, tetapi BR5 juga menganggap simbol yang dihapus tidak membedakan nama. Contoh seperti `K.G` dan `KG` dapat menjadi slug sama tanpa masuk satu kelompok query.
  fix: Jalankan pemeriksaan rollout dengan normalisasi yang sama seperti `normalizeSlug`, lalu simpan hasilnya bersama rilis.

Coverage: Memeriksa delta putaran kedua, disposisi F1–F4 putaran pertama, sumber DS-M07, FS10/FS12/FQ08, hook outcome, API client, modul unit, flow §6.1, dan pemetaan AC9–AC11 ke verifikasi T19/T10. Delta tidak mengubah `api.md`.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; saya tidak membaca ulang seluruh target di luar delta.```

## Dispositions

- F1 (medium, DS-M07): accepted. ui.md names the full body text, "Periksa Data", and the close question; reuse `MutationOutcomeNotice` and the wording of `features/item/item-messages.ts:196-197`. AC10 lists each element.
- F2 (medium, FS12): accepted. A create resend 409 no longer resolves the outcome: it stays uncertain with a name-taken message, as the FG builder `SKU_TAKEN_UNCERTAIN_MESSAGE` (`features/item/item-messages.ts:12`). A rename resend 409 is a confirmed failure, because a saved rename answers 200 on a resend (BR6). BR9, AC11 (a)–(d), N5.
- F3 (medium, AC10–AC11): accepted. T10 Verification clauses (d)–(g) cover the dialog close, success toast, name-taken message, "Periksa Data" list search, and rename failure; T19 clauses map AC11 (a), (c), (d).
- F4 (low, BR5/BR7): accepted. The Rollout query groups by the SQL form of `normalizeSlug`; checked on the development database (`'  K.G  Box²'` → `kg-box`, exit 0, no rows).

Review cap 2 reached (roster). The user decides on a scope-limited round 3 (`.agents/prompt-review.md` rule 5).
